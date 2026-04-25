/**
 * main.js
 * Entry point de BIDI. Conecta todos los módulos: cara, voz, socket.
 */

import { Expresion } from './Expresion.js';
import { VoiceIO } from './voice.js';
import { BidiSocket } from './socket.js';
import { LLMSettings } from './settings.js';

// ── Elementos DOM ──────────────────────────────────────────────
const btnListen = document.getElementById('btn-listen');
const caption   = document.getElementById('bidi-caption');
const clock     = document.getElementById('bidi-clock');

// ── Instancias ─────────────────────────────────────────────────
// Cara: usa try-catch para que un error de animación no bloquee el micrófono
let face;
try {
  face = new Expresion();
  console.log('[BIDI] Expresion cargada ✓');
} catch (err) {
  console.error('[BIDI] Error al iniciar Expresion:', err);
  // Fallback: objeto sin operación para que el resto del código no rompa
  face = {
    setState() {}, getState() { return 'idle'; }, enableSleepMode() {},
    hablar() {}, callar() {}, lookAt() {},
  };
}

const voice    = new VoiceIO();
const socket   = new BidiSocket('http://localhost:3000');
const settings = new LLMSettings();

// Sesión simple por tab
const sessionId = crypto.randomUUID();

// ── Reloj modo espera ──────────────────────────────────────────
function updateClock() {
  const now = new Date();
  clock.textContent = now.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
}
updateClock();
setInterval(updateClock, 10000);

// ── Sleep mode: 90 segundos sin actividad ─────────────────────
face.enableSleepMode(90_000);

// ── Voz → transcripción → socket ──────────────────────────────
voice.addEventListener('start', () => {
  face.setState('listening');
  btnListen.classList.add('listening');
  setCaption('…escuchando…');
});

voice.addEventListener('end', () => {
  btnListen.classList.remove('listening');
  if (face.getState() === 'listening') face.setState('thinking');
});

voice.addEventListener('transcript', async (e) => {
  const text = e.detail.text;
  setCaption(text);
  face.setState('thinking');

  if (socket.connected) {
    socket.sendMessage(text, sessionId, settings.getConfig(), settings.getToneProfile());
  } else {
    // Fallback offline: respuesta placeholder
    await delay(800);
    await respondWith('No estoy conectado al servidor ahora mismo.');
  }
});

voice.addEventListener('error', (e) => {
  console.warn('Voice error:', e.detail.error);
  face.setState('idle');
  btnListen.classList.remove('listening');
  setCaption('');
});

// ── Socket → respuesta ─────────────────────────────────────────
socket.addEventListener('reply', async (e) => {
  const { text, expression } = e.detail;
  await respondWith(text, expression);
});

socket.addEventListener('state', (e) => {
  const { state } = e.detail;
  face.setState(state);
});

socket.addEventListener('connected', () => {
  console.log('BIDI conectado al gateway ✓');
});

// ── Botón de escucha ───────────────────────────────────────────
btnListen.addEventListener('click', () => {
  if (face.getState() === 'sleeping') {
    face.setState('idle');
    return;
  }
  if (voice.isListening) {
    voice.stopListening();
  } else {
    voice.startListening();
  }
});

// ── Helpers ────────────────────────────────────────────────────
async function respondWith(text, expression = 'idle') {
  setCaption(text);
  face.setState('talking');
  await voice.speak(text);
  // Aplicar la expresión emocional elegida por el LLM, luego volver a idle
  console.log('[BIDI] Aplicando expresión:', expression);
  face.setState(expression);
  setTimeout(() => {
    face.setState('idle');
    setCaption('');
  }, 4000);
}

function setCaption(text) {
  caption.textContent = text;
}

function delay(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}
