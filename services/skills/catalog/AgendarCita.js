/**
 * AgendarCita.js
 * Herramienta de calendario: agendar, reprogramar, eliminar y listar citas.
 *
 * Configuración en /data/calendar-config.json:
 *   provider: 'local' | 'google' | 'outlook' | 'apple'
 *   credentials: { access_token, refresh_token, calendar_id }
 *
 * Datos locales en /data/appointments.json
 */

const BidiSkill = require('../BidiSkill');
const fs   = require('fs');
const path = require('path');

const DATA_DIR       = process.env.DATA_DIR || '/data';
const DATA_FILE      = path.join(DATA_DIR, 'appointments.json');
const CONFIG_FILE    = path.join(DATA_DIR, 'calendar-config.json');

const DEFAULT_CONFIG = {
  provider:    'local',  // local | google | outlook | apple
  credentials: {},
};

class AgendarCita extends BidiSkill {
  static id          = 'calendar';
  static displayName = 'Agenda / Calendario';
  static description = 'Agenda, guarda, reprograma y elimina citas. Compatible con Google Calendar, Outlook y Apple Calendar.';
  static icon        = '🗓️';

  static params = {
    action:         { description: 'Acción: schedule | reschedule | delete | list',                  required: true,  example: 'schedule'          },
    title:          { description: 'Título o asunto de la cita',                                     required: false, example: 'Consulta médica'    },
    date:           { description: 'Fecha (YYYY-MM-DD o descripción natural)',                       required: false, example: '2025-06-15 o mañana' },
    time:           { description: 'Hora de inicio en HH:MM',                                       required: false, example: '10:30'              },
    duration:       { description: 'Duración en minutos (default 60)',                               required: false, example: '60'                 },
    location:       { description: 'Lugar o enlace de videollamada',                                 required: false, example: 'Sala de juntas'      },
    notes:          { description: 'Notas adicionales',                                              required: false, example: 'Llevar documentos'   },
    appointment_id: { description: 'ID numérico de la cita (para reprogramar o eliminar)',           required: false, example: '1717012800000'       },
    new_date:       { description: 'Nueva fecha al reprogramar',                                     required: false, example: '2025-06-20'          },
    new_time:       { description: 'Nueva hora al reprogramar',                                      required: false, example: '14:00'              },
  };

  static configSchema = {
    provider: {
      label:    'Proveedor de calendario',
      type:     'select',
      options:  [
        { value: 'local',   label: '📁 Local (sin sincronización)' },
        { value: 'google',  label: '📅 Google Calendar'            },
        { value: 'outlook', label: '📧 Microsoft Outlook'          },
        { value: 'apple',   label: '🍎 Apple Calendar'             },
      ],
      default:  'local',
      required: false,
    },
  };

  // ── helpers ──────────────────────────────────────────────────────────────

  _loadConfig() {
    try {
      if (fs.existsSync(CONFIG_FILE)) {
        return { ...DEFAULT_CONFIG, ...JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8')) };
      }
    } catch {}
    if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(CONFIG_FILE, JSON.stringify(DEFAULT_CONFIG, null, 2), 'utf8');
    return { ...DEFAULT_CONFIG };
  }

  _loadAppointments() {
    try {
      if (fs.existsSync(DATA_FILE)) return JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
    } catch {}
    return [];
  }

  _save(list) {
    if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(DATA_FILE, JSON.stringify(list, null, 2), 'utf8');
  }

  // ── router ────────────────────────────────────────────────────────────────

  async execute({ action, title, date, time, duration, location, notes, appointment_id, new_date, new_time } = {}) {
    switch (action) {
      case 'schedule':   return this._schedule({ title, date, time, duration, location, notes });
      case 'reschedule': return this._reschedule({ appointment_id, title, new_date, new_time });
      case 'delete':     return this._delete({ appointment_id, title });
      case 'list':       return this._list();
      default:
        return { success: false, message: `Acción desconocida: "${action}". Opciones: schedule, reschedule, delete, list.` };
    }
  }

  /** Valida la configuración del proveedor de calendario */
  async validate(config = {}) {
    const provider = config.provider || 'local';
    if (provider === 'local') {
      return { ok: true, message: '✅ Modo local listo. Las citas se guardarán en el dispositivo.' };
    }
    // Para proveedores externos requiere credenciales (implementación futura)
    const labels = { google: 'Google Calendar', outlook: 'Microsoft Outlook', apple: 'Apple Calendar' };
    return { ok: true, message: `✅ Proveedor ${labels[provider] || provider} seleccionado. Recuerda completar la integración OAuth cuando esté disponible.` };
  }

  // ── acciones ──────────────────────────────────────────────────────────────

  async _schedule({ title, date, time, duration, location, notes }) {
    if (!title || !date) {
      return { success: false, message: 'Necesito al menos el título y la fecha de la cita.' };
    }
    const config = this._loadConfig();
    const appts  = this._loadAppointments();

    const appt = {
      id:        Date.now(),
      title:     String(title).trim(),
      date:      String(date).trim(),
      time:      time     ? String(time).trim()     : null,
      duration:  duration ? parseInt(duration)      : 60,
      location:  location ? String(location).trim() : null,
      notes:     notes    ? String(notes).trim()    : null,
      provider:  config.provider,
      createdAt: new Date().toISOString(),
    };

    appts.push(appt);
    this._save(appts);

    const providerNote = config.provider !== 'local'
      ? ` (pendiente sincronizar con ${config.provider})`
      : '';

    return {
      success: true,
      message: `🗓️ Cita "${appt.title}" agendada para el ${appt.date}${appt.time ? ` a las ${appt.time}` : ''}${providerNote}.`,
      data: appt,
    };
  }

  async _reschedule({ appointment_id, title, new_date, new_time }) {
    if (!appointment_id && !title) {
      return { success: false, message: 'Necesito el ID o el título de la cita para reprogramarla.' };
    }
    const appts = this._loadAppointments();
    const idx   = appointment_id
      ? appts.findIndex(a => String(a.id) === String(appointment_id))
      : appts.findIndex(a => a.title.toLowerCase().includes(String(title).toLowerCase()));

    if (idx === -1) {
      return { success: false, message: `No encontré la cita${title ? ` "${title}"` : ''} para reprogramar.` };
    }

    const old = { ...appts[idx] };
    if (new_date) appts[idx].date      = String(new_date).trim();
    if (new_time) appts[idx].time      = String(new_time).trim();
    appts[idx].updatedAt = new Date().toISOString();
    this._save(appts);

    return {
      success: true,
      message: `🔄 Cita "${old.title}" reprogramada: ${old.date}${old.time ? ` ${old.time}` : ''} → ${appts[idx].date}${appts[idx].time ? ` ${appts[idx].time}` : ''}.`,
      data: appts[idx],
    };
  }

  async _delete({ appointment_id, title }) {
    const appts = this._loadAppointments();
    let idx = -1;
    if (appointment_id) idx = appts.findIndex(a => String(a.id) === String(appointment_id));
    else if (title)     idx = appts.findIndex(a => a.title.toLowerCase().includes(String(title).toLowerCase()));

    if (idx === -1) {
      return { success: false, message: 'No encontré la cita para eliminar.' };
    }
    const removed = appts.splice(idx, 1)[0];
    this._save(appts);
    return { success: true, message: `🗑️ Cita "${removed.title}" del ${removed.date} eliminada.`, data: removed };
  }

  async _list() {
    const appts = this._loadAppointments();
    if (appts.length === 0) {
      return { success: true, message: 'No tienes citas agendadas.' };
    }
    const list = appts
      .slice(-10)
      .reverse()
      .map(a => `• [${a.id}] ${a.title} — ${a.date}${a.time ? ` ${a.time}` : ''}${a.location ? ` @ ${a.location}` : ''}`)
      .join('\n');

    return { success: true, message: `Tus citas agendadas:\n${list}`, data: { appointments: appts.slice(-10).reverse() } };
  }
}

module.exports = AgendarCita;
