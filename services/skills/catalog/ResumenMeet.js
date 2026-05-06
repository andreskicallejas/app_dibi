/**
 * ResumenMeet.js
 * Herramienta para grabar, transcribir y analizar reuniones.
 *
 * Características:
 *   - Sesiones identificadas por título + fecha + hora
 *   - Worker thread para procesamiento paralelo de audio
 *   - Almacenamiento en SQLite (/data/meets.db)
 *   - Transcripción vía OpenAI Whisper
 *   - Resumen y análisis con el LLM
 *
 * Acciones:
 *   start      → Inicia una sesión de grabación (título, fecha, hora)
 *   stop       → Detiene la grabación activa
 *   transcribe → Procesa un fragmento de audio (base64) y lo guarda
 *   find       → Busca una sesión por título, fecha u hora
 *   summarize  → Genera resumen de una sesión
 *   analyze    → Análisis profundo (acción items, decisiones, participantes)
 *   list       → Lista todas las sesiones
 */

const BidiSkill = require('../BidiSkill');
const { Worker }   = require('worker_threads');
const fs           = require('fs');
const path         = require('path');

const DATA_DIR     = process.env.DATA_DIR || '/data';
const DB_FILE      = path.join(DATA_DIR, 'meets.db');
const WORKER_FILE  = path.join(__dirname, '../workers/audio-worker.js');

// Map global de workers activos: session_id → Worker
const activeWorkers = new Map();

class ResumenMeet extends BidiSkill {
  static id          = 'meet_summary';
  static displayName = 'Resumen de reunión';
  static description = 'Graba, transcribe y analiza reuniones. Usa hilos paralelos para captura de audio y almacena todo en base de datos.';
  static icon        = '🎙️';

  static params = {
    action:     { description: 'Acción: start | stop | transcribe | find | summarize | analyze | list', required: true,  example: 'start'                    },
    title:      { description: 'Título o nombre de la reunión',                                          required: false, example: 'Reunión de producto'       },
    date:       { description: 'Fecha de la reunión (YYYY-MM-DD)',                                       required: false, example: '2025-06-15'                },
    time:       { description: 'Hora de la reunión (HH:MM)',                                             required: false, example: '10:00'                     },
    session_id: { description: 'ID de sesión (alternativa a título+fecha+hora)',                         required: false, example: 'meet_1717012800000'         },
    audio_data: { description: 'Audio en base64 para transcribir',                                       required: false, example: '(base64 string)'           },
    language:   { description: 'Idioma del audio para transcripción (default: es)',                      required: false, example: 'es'                        },
    query:      { description: 'Pregunta o consulta sobre el contenido de la reunión (para analyze)',    required: false, example: '¿Qué tareas quedaron pendientes?' },
  };

  static configSchema = {
    language: {
      label:    'Idioma de transcripción',
      type:     'select',
      options:  [
        { value: 'es', label: '🇪🇸 Español'  },
        { value: 'en', label: '🇬🇧 English'  },
        { value: 'fr', label: '🇫🇷 Français' },
        { value: 'de', label: '🇩🇪 Deutsch'  },
        { value: 'pt', label: '🇵🇹 Português'},
      ],
      default:  'es',
      required: false,
    },
    auto_transcribe: {
      label:    'Transcripción automática al detener',
      type:     'boolean',
      default:  true,
      required: false,
    },
  };

  // ── DB ────────────────────────────────────────────────────────────────────

  _db() {
    const Database = require('better-sqlite3');
    if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
    const db = new Database(DB_FILE);

    db.exec(`
      CREATE TABLE IF NOT EXISTS meet_sessions (
        id         TEXT PRIMARY KEY,
        title      TEXT,
        date       TEXT,
        time       TEXT,
        status     TEXT DEFAULT 'active',
        started_at TEXT,
        ended_at   TEXT
      );
      CREATE TABLE IF NOT EXISTS meet_transcripts (
        id         INTEGER PRIMARY KEY AUTOINCREMENT,
        session_id TEXT NOT NULL,
        text       TEXT NOT NULL,
        timestamp  TEXT NOT NULL,
        chunk_idx  INTEGER DEFAULT 0
      );
      CREATE INDEX IF NOT EXISTS idx_transcripts_session ON meet_transcripts(session_id);
      CREATE INDEX IF NOT EXISTS idx_sessions_title      ON meet_sessions(title);
      CREATE INDEX IF NOT EXISTS idx_sessions_date       ON meet_sessions(date);
    `);

    return db;
  }

  // ── router ────────────────────────────────────────────────────────────────

  async execute({ action, title, date, time, session_id, audio_data, language, query } = {}) {
    switch (action) {
      case 'start':      return this._start({ title, date, time, session_id });
      case 'stop':       return this._stop({ session_id, title, date });
      case 'transcribe': return this._transcribe({ session_id, audio_data, language: language || 'es' });
      case 'find':       return this._find({ title, date, time, session_id });
      case 'summarize':  return this._summarize({ session_id, title, date });
      case 'analyze':    return this._analyze({ session_id, title, date, query });
      case 'list':       return this._list();
      default:
        return { success: false, message: `Acción desconocida: "${action}". Opciones: start, stop, transcribe, find, summarize, analyze, list.` };
    }
  }

  // ── acciones ──────────────────────────────────────────────────────────────

  async _start({ title, date, time, session_id }) {
    const id = session_id || `meet_${Date.now()}`;
    const now = new Date();

    try {
      const db = this._db();
      db.prepare(`
        INSERT OR REPLACE INTO meet_sessions (id, title, date, time, status, started_at)
        VALUES (?, ?, ?, ?, 'active', ?)
      `).run(
        id,
        title || `Reunión ${now.toLocaleDateString('es-CO')}`,
        date  || now.toISOString().split('T')[0],
        time  || now.toTimeString().slice(0, 5),
        now.toISOString()
      );
      db.close();
    } catch (err) {
      return { success: false, message: `Error al iniciar sesión: ${err.message}` };
    }

    // Lanza worker thread para procesamiento en background
    this._launchWorker(id);

    return {
      success: true,
      message: `🎙️ Grabación iniciada — "${title || 'Reunión'}" | ${date || now.toISOString().split('T')[0]} ${time || now.toTimeString().slice(0, 5)}\nID de sesión: ${id}\nEstoy escuchando y almacenando el audio en segundo plano.`,
      data: { session_id: id, title, date, time, status: 'active' },
    };
  }

  async _stop({ session_id, title, date }) {
    const id = session_id || this._resolveId(title, date);
    if (!id) return { success: false, message: 'No encontré la sesión activa. Indica el título o ID.' };

    // Detener worker si existe
    if (activeWorkers.has(id)) {
      try {
        activeWorkers.get(id).postMessage({ action: 'stop' });
        activeWorkers.delete(id);
      } catch {}
    }

    try {
      const db    = this._db();
      db.prepare(`UPDATE meet_sessions SET status = 'ended', ended_at = ? WHERE id = ?`)
        .run(new Date().toISOString(), id);
      const cnt = db.prepare(`SELECT COUNT(*) as n FROM meet_transcripts WHERE session_id = ?`).get(id);
      const ses = db.prepare(`SELECT * FROM meet_sessions WHERE id = ?`).get(id);
      db.close();

      return {
        success: true,
        message: `⏹️ Grabación detenida — "${ses?.title || id}"\nFragmentos capturados: ${cnt.n}\nUsa "resumir reunión" para obtener el análisis.`,
        data: { session_id: id, transcript_count: cnt.n },
      };
    } catch (err) {
      return { success: false, message: `Error al detener: ${err.message}` };
    }
  }

  async _transcribe({ session_id, audio_data, language }) {
    if (!audio_data) return { success: false, message: 'No se recibieron datos de audio.' };

    const OPENAI_KEY = process.env.OPENAI_API_KEY;
    if (!OPENAI_KEY) return { success: false, message: 'API key de OpenAI no configurada. Necesaria para transcribir audio.' };

    try {
      const axios    = require('axios');
      const FormData = require('form-data');

      const buffer = Buffer.from(audio_data, 'base64');
      const form   = new FormData();
      form.append('file', buffer, { filename: 'chunk.webm', contentType: 'audio/webm' });
      form.append('model', 'whisper-1');
      form.append('language', language);

      const { data } = await axios.post(
        'https://api.openai.com/v1/audio/transcriptions',
        form,
        { headers: { ...form.getHeaders(), Authorization: `Bearer ${OPENAI_KEY}` } }
      );

      const text = (data.text || '').trim();
      if (!text) return { success: true, message: '(silencio detectado)', data: { text: '' } };

      // Guarda en DB si hay sesión activa
      if (session_id) {
        try {
          const db = this._db();
          const idx = db.prepare(`SELECT COUNT(*) as n FROM meet_transcripts WHERE session_id = ?`).get(session_id).n;
          db.prepare(`INSERT INTO meet_transcripts (session_id, text, timestamp, chunk_idx) VALUES (?, ?, ?, ?)`)
            .run(session_id, text, new Date().toISOString(), idx + 1);
          db.close();
        } catch {}
      }

      return { success: true, message: `🎤 "${text}"`, data: { text, session_id } };
    } catch (err) {
      return { success: false, message: `Error en transcripción: ${err.message}` };
    }
  }

  async _find({ title, date, time, session_id }) {
    try {
      const db = this._db();
      let session = null;

      if (session_id) {
        session = db.prepare(`SELECT * FROM meet_sessions WHERE id = ?`).get(session_id);
      } else {
        // Búsqueda flexible por título, fecha u hora
        let query = `SELECT * FROM meet_sessions WHERE 1=1`;
        const args = [];
        if (title) { query += ` AND LOWER(title) LIKE ?`; args.push(`%${title.toLowerCase()}%`); }
        if (date)  { query += ` AND date = ?`;             args.push(date); }
        if (time)  { query += ` AND time = ?`;             args.push(time); }
        query += ` ORDER BY started_at DESC LIMIT 1`;
        session = db.prepare(query).get(...args);
      }

      if (!session) {
        db.close();
        return { success: false, message: `No encontré ninguna reunión${title ? ` con título "${title}"` : ''}${date ? ` del ${date}` : ''}${time ? ` a las ${time}` : ''}.` };
      }

      const cnt = db.prepare(`SELECT COUNT(*) as n FROM meet_transcripts WHERE session_id = ?`).get(session.id);
      db.close();

      return {
        success: true,
        message: `📋 Reunión encontrada:\n• Título: ${session.title}\n• Fecha: ${session.date} ${session.time || ''}\n• Estado: ${session.status}\n• Fragmentos: ${cnt.n}\n• ID: ${session.id}`,
        data: { session, transcript_count: cnt.n },
      };
    } catch (err) {
      return { success: false, message: `Error al buscar: ${err.message}` };
    }
  }

  async _summarize({ session_id, title, date }) {
    const resolvedId = session_id || this._resolveId(title, date);
    if (!resolvedId) return { success: false, message: 'No encontré la reunión. Indica el título, fecha o ID.' };

    try {
      const db      = this._db();
      const session = db.prepare(`SELECT * FROM meet_sessions WHERE id = ?`).get(resolvedId);
      const rows    = db.prepare(`SELECT text, timestamp FROM meet_transcripts WHERE session_id = ? ORDER BY chunk_idx, timestamp`).all(resolvedId);
      db.close();

      if (!rows.length) {
        return { success: true, message: `La reunión "${session?.title || resolvedId}" no tiene transcripciones grabadas aún.` };
      }

      const transcript = rows.map((r, i) => `[${i + 1}] ${r.text}`).join('\n');
      const header = session
        ? `Reunión: "${session.title}" | Fecha: ${session.date} ${session.time || ''} | Duración: ${this._duration(session)}`
        : `Sesión ID: ${resolvedId}`;

      return {
        success: true,
        message:
          `📝 ${header}\n\n` +
          `TRANSCRIPCIÓN (${rows.length} fragmentos):\n${transcript}\n\n` +
          `INSTRUCCIÓN PARA EL ASISTENTE: Con base en la transcripción anterior, genera:\n` +
          `1. Resumen ejecutivo (3-5 líneas)\n` +
          `2. Puntos clave discutidos\n` +
          `3. Decisiones tomadas\n` +
          `4. Tareas pendientes o próximos pasos identificados`,
        data: { session_id: resolvedId, session, transcript, fragment_count: rows.length },
      };
    } catch (err) {
      return { success: false, message: `Error al generar resumen: ${err.message}` };
    }
  }

  async _analyze({ session_id, title, date, query }) {
    const resolvedId = session_id || this._resolveId(title, date);
    if (!resolvedId) return { success: false, message: 'No encontré la reunión para analizar.' };

    try {
      const db      = this._db();
      const session = db.prepare(`SELECT * FROM meet_sessions WHERE id = ?`).get(resolvedId);
      const rows    = db.prepare(`SELECT text FROM meet_transcripts WHERE session_id = ? ORDER BY chunk_idx, timestamp`).all(resolvedId);
      db.close();

      if (!rows.length) {
        return { success: true, message: `La reunión "${session?.title || resolvedId}" no tiene contenido grabado para analizar.` };
      }

      const transcript = rows.map(r => r.text).join(' ');
      const userQuery  = query || '¿Cuáles son los puntos más importantes y las tareas pendientes?';

      return {
        success: true,
        message:
          `🔍 Análisis de reunión: "${session?.title || resolvedId}" (${session?.date || ''} ${session?.time || ''})\n\n` +
          `TRANSCRIPCIÓN COMPLETA:\n${transcript}\n\n` +
          `CONSULTA DEL USUARIO: ${userQuery}\n\n` +
          `INSTRUCCIÓN PARA EL ASISTENTE: Analiza la transcripción y responde la consulta del usuario de forma detallada. ` +
          `Incluye citas textuales si son relevantes.`,
        data: { session_id: resolvedId, query: userQuery, fragment_count: rows.length },
      };
    } catch (err) {
      return { success: false, message: `Error al analizar: ${err.message}` };
    }
  }

  async _list() {
    try {
      const db = this._db();
      const sessions = db.prepare(`
        SELECT s.id, s.title, s.date, s.time, s.status, s.started_at,
               COUNT(t.id) as fragment_count
        FROM meet_sessions s
        LEFT JOIN meet_transcripts t ON s.id = t.session_id
        GROUP BY s.id
        ORDER BY s.started_at DESC
        LIMIT 15
      `).all();
      db.close();

      if (!sessions.length) return { success: true, message: 'No hay reuniones grabadas.' };

      const lines = sessions.map(s =>
        `• [${s.status === 'active' ? '🔴 ACTIVA' : '⏹️'}] "${s.title}" — ${s.date} ${s.time || ''} (${s.fragment_count} fragmentos) | ID: ${s.id}`
      );

      return {
        success: true,
        message: `Reuniones grabadas (${sessions.length}):\n${lines.join('\n')}`,
        data: { sessions },
      };
    } catch (err) {
      return { success: false, message: `Error al listar: ${err.message}` };
    }
  }

  // ── helpers internos ──────────────────────────────────────────────────────

  _resolveId(title, date) {
    try {
      const db  = this._db();
      let query = `SELECT id FROM meet_sessions WHERE 1=1`;
      const args = [];
      if (title) { query += ` AND LOWER(title) LIKE ?`; args.push(`%${title.toLowerCase()}%`); }
      if (date)  { query += ` AND date = ?`;             args.push(date); }
      query += ` ORDER BY started_at DESC LIMIT 1`;
      const row = db.prepare(query).get(...args);
      db.close();
      return row?.id || null;
    } catch { return null; }
  }

  _duration(session) {
    if (!session.started_at || !session.ended_at) return 'en curso';
    const ms  = new Date(session.ended_at) - new Date(session.started_at);
    const min = Math.round(ms / 60000);
    return `${min} min`;
  }

  _launchWorker(session_id) {
    if (!fs.existsSync(WORKER_FILE)) {
      console.warn(`[meet] Worker no encontrado: ${WORKER_FILE}`);
      return;
    }
    try {
      const worker = new Worker(WORKER_FILE, {
        workerData: { session_id, db_file: DB_FILE },
      });

      worker.on('message', msg => {
        if (msg.status !== 'heartbeat') {
          console.log(`[meet-worker:${session_id}] ${JSON.stringify(msg)}`);
        }
      });
      worker.on('error', err => console.error(`[meet-worker:${session_id}] ${err.message}`));
      worker.on('exit',  code => {
        activeWorkers.delete(session_id);
        if (code !== 0) console.warn(`[meet-worker:${session_id}] salió con código ${code}`);
      });

      activeWorkers.set(session_id, worker);
    } catch (err) {
      console.warn(`[meet] No se pudo lanzar worker: ${err.message}`);
    }
  }

  /** Valida la configuración (local SQLite, siempre disponible) */
  async validate(config = {}) {
    try {
      const db = this._db();
      db.close();
      const lang = config.language || 'es';
      return { ok: true, message: `✅ Base de datos de reuniones lista. Idioma: ${lang}.` };
    } catch (err) {
      return { ok: false, message: `❌ Error al inicializar base de datos: ${err.message}` };
    }
  }
}

module.exports = ResumenMeet;
