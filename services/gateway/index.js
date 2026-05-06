/**
 * gateway/index.js
 * API Gateway de BIDI — punto de entrada único para el frontend.
 * Maneja WebSocket (socket.io) y enruta a microservicios internos.
 */

const express    = require('express');
const http       = require('http');
const { Server } = require('socket.io');
const cors       = require('cors');
const rateLimit  = require('express-rate-limit');
const axios      = require('axios');

const app    = express();
const server = http.createServer(app);

const CONVERSATION_URL = process.env.CONVERSATION_URL || 'http://localhost:3001';
const MEMORY_URL       = process.env.MEMORY_URL       || 'http://localhost:3002';
const BEHAVIOR_URL     = process.env.BEHAVIOR_URL     || 'http://localhost:3003';
const SKILLS_URL       = process.env.SKILLS_URL       || 'http://localhost:3004';
const PORT             = process.env.PORT              || 3000;
const FRONTEND_ORIGIN  = process.env.FRONTEND_ORIGIN  || 'http://localhost:5500';

// ── Middlewares ────────────────────────────────────────────────
app.use(cors({ origin: FRONTEND_ORIGIN }));
app.use(express.json());
app.use(rateLimit({ windowMs: 60_000, max: 60, message: 'Demasiadas peticiones.' }));

// ── Socket.io ──────────────────────────────────────────────────
const io = new Server(server, {
  cors: { origin: '*' },
});

io.on('connection', (socket) => {
  console.log(`[gateway] Cliente conectado: ${socket.id}`);

  socket.on('user:message', async ({ text, sessionId, llmConfig, toneProfile, enabledSkills, skillConfigs }) => {
    if (!text || typeof text !== 'string') return;

    try {
      // 1. Obtener hechos de memoria para contexto
      let facts = [];
      try {
        const { data } = await axios.get(`${MEMORY_URL}/facts/${sessionId}`);
        facts = data.facts || [];
      } catch { /* memoria no crítica */ }

      // 2. Notificar al servicio de comportamiento: usuario habló
      axios.post(`${BEHAVIOR_URL}/event`, { event: 'user_spoke', sessionId }).catch(() => {});

      // 3. Llamar al servicio de conversación
      console.log(`[gateway] toneProfile enviado:`, JSON.stringify(toneProfile));
      const { data } = await axios.post(`${CONVERSATION_URL}/chat`, {
        text,
        sessionId,
        facts,
        llmConfig:     llmConfig     || null,
        toneProfile:   toneProfile   || null,
        enabledSkills: enabledSkills || [],
        skillConfigs:  skillConfigs  || {},
      });

      const reply = data.reply || '';
      const expression = data.expression || 'idle';

      // 4. Guardar hechos extraídos si el servicio los devuelve
      if (data.newFacts?.length) {
        axios.post(`${MEMORY_URL}/facts/${sessionId}`, { facts: data.newFacts }).catch(() => {});
      }

      // 5. Emitir respuesta al cliente
      socket.emit('bidi:reply', { text: reply, expression });

      // 6. Estado post-respuesta
      axios.post(`${BEHAVIOR_URL}/event`, { event: 'bidi_replied', sessionId }).catch(() => {});

    } catch (err) {
      console.error('[gateway] Error procesando mensaje:', err.message);
      // Si conversation devolvió un reply en el body del error, usarlo
      const fallbackReply = err.response?.data?.reply || 'Mmm, algo salió mal. ¿Puedes repetirlo?';
      socket.emit('bidi:reply', { text: fallbackReply, expression: 'confundido' });
    }
  });

  socket.on('disconnect', () => {
    console.log(`[gateway] Cliente desconectado: ${socket.id}`);
  });
});

// ── Health check ───────────────────────────────────────────────
app.get('/health', (_, res) => res.json({ status: 'ok', service: 'gateway' }));

app.get('/favicon.ico', (_, res) => res.status(204).end());

/** Proxy: lista todas las habilidades disponibles (para la UI del frontend) */
app.get('/habilidades', async (req, res) => {
  try {
    const { data } = await axios.get(`${SKILLS_URL}/skills`);
    res.json(data);
  } catch {
    res.json({ functions: [] });
  }
});

/** Proxy: valida la configuración de una habilidad */
app.post('/habilidades/:id/validate', async (req, res) => {
  try {
    const { data } = await axios.post(`${SKILLS_URL}/skills/${req.params.id}/validate`, req.body);
    res.json(data);
  } catch (err) {
    res.json({ ok: false, message: `No se pudo contactar el servicio de habilidades: ${err.message}` });
  }
});

server.listen(PORT, () => {
  console.log(`[gateway] Escuchando en puerto ${PORT}`);
});
