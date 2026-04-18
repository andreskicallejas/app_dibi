/**
 * behavior/index.js
 * Microservicio de comportamiento y estado emocional de BIDI.
 * Define transiciones de estado basadas en eventos del sistema.
 */

const express = require('express');

const app  = express();
const PORT = process.env.PORT || 3003;

app.use(express.json());

// Estado emocional por sesión
const sessionStates = new Map();

const STATES = ['idle', 'listening', 'thinking', 'talking', 'sleeping', 'happy', 'curious'];

// Transiciones de estado según evento
const TRANSITIONS = {
  user_spoke:   { from: '*',       to: 'thinking' },
  bidi_replied: { from: 'thinking', to: 'talking'  },
  idle_timeout: { from: '*',       to: 'sleeping'  },
  user_greet:   { from: '*',       to: 'happy'     },
};

function getState(sessionId) {
  return sessionStates.get(sessionId) || 'idle';
}

function setState(sessionId, state) {
  if (!STATES.includes(state)) return;
  sessionStates.set(sessionId, state);
  return state;
}

// POST /event — registra un evento y devuelve el nuevo estado
app.post('/event', (req, res) => {
  const { event, sessionId } = req.body;
  if (!event || !sessionId) {
    return res.status(400).json({ error: 'event y sessionId son requeridos' });
  }

  const transition = TRANSITIONS[event];
  if (!transition) {
    return res.json({ state: getState(sessionId), changed: false });
  }

  const currentState = getState(sessionId);
  const fromMatches  = transition.from === '*' || transition.from === currentState;

  if (fromMatches) {
    const newState = setState(sessionId, transition.to);
    return res.json({ state: newState, changed: true });
  }

  res.json({ state: currentState, changed: false });
});

// GET /state/:sessionId
app.get('/state/:sessionId', (req, res) => {
  res.json({ state: getState(req.params.sessionId) });
});

// POST /state/:sessionId — override manual
app.post('/state/:sessionId', (req, res) => {
  const { state } = req.body;
  const newState  = setState(req.params.sessionId, state);
  if (!newState) return res.status(400).json({ error: `Estado inválido: ${state}` });
  res.json({ state: newState });
});

app.get('/health', (_, res) => res.json({ status: 'ok', service: 'behavior' }));

app.listen(PORT, () => {
  console.log(`[behavior] Escuchando en puerto ${PORT}`);
});
