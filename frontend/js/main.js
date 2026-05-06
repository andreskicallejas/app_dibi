/**
 * main.js
 * Entry point de BIDI. Solo interacción por voz.
 */

import { Expresion }        from './Expresion.js';
import { VoiceIO }          from './voice.js';
import { BidiSocket }       from './socket.js';
import { LLMSettings }      from './settings.js';
import { SkillsManager }  from './skills-manager.js';

// ── Elementos DOM ──────────────────────────────────────────────
const btnListen = document.getElementById('btn-listen');
const caption   = document.getElementById('bidi-caption');
const clock     = document.getElementById('bidi-clock');

// ── Instancias ─────────────────────────────────────────────────
let face;
try {
  face = new Expresion();
  console.log('[BIDI] Expresion cargada ✓');
} catch (err) {
  console.error('[BIDI] Error al iniciar Expresion:', err);
  face = {
    setState() {}, getState() { return 'idle'; }, enableSleepMode() {},
    hablar() {}, callar() {}, lookAt() {},
  };
}

const voice    = new VoiceIO();
const socket   = new BidiSocket('http://localhost:3000');
const settings = new LLMSettings();
const skillManager = new SkillsManager();

// Exponer globalmente para que settings.js pueda acceder
window.__bidiSkillManager = skillManager;

// Cargar catálogo de habilidades en segundo plano
skillManager.fetchCatalog('http://localhost:3000');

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

// Blob de audio listo → transcribir con Whisper → enviar al socket
voice.addEventListener('audioready', async (e) => {
  const config = settings.getConfig();
  if (!config?.token) {
    respondWith('Configura tu modelo de lenguaje primero.');
    return;
  }

  setCaption('…procesando…');
  face.setState('thinking');

  try {
    const lang = settings.getLanguage();
    const text = await transcribeWithWhisper(e.detail.blob, config.token, lang);
    if (!text) { face.setState('idle'); setCaption(''); return; }

    setCaption(text);
    if (socket.connected) {
      socket.sendMessage(text, sessionId, config, settings.getToneProfile(), skillManager.getEnabledIds(), skillManager.getAllConfigs(), lang);
    } else {
      delay(800).then(() => respondWith('No estoy conectado al servidor ahora mismo.'));
    }
  } catch (err) {
    console.error('[BIDI] Whisper error:', err);
    respondWith('Mmm, algo salió mal. ¿Puedes repetirlo?');
  }
});

voice.addEventListener('error', (e) => {
  console.warn('[BIDI] Voice error:', e.detail.error);
  face.setState('idle');
  btnListen.classList.remove('listening');
  if (e.detail.error === 'not-allowed') {
    setCaption('⚠ Permiso de micrófono denegado.');
  } else {
    setCaption('');
  }
  setTimeout(() => setCaption(''), 4000);
});

// ── Socket → respuesta ─────────────────────────────────────────
socket.addEventListener('reply', async (e) => {
  const { text, expression } = e.detail;
  await respondWith(text, expression);
});

socket.addEventListener('state', (e) => {
  face.setState(e.detail.state);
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
async function transcribeWithWhisper(blob, token, lang = 'es') {
  const form = new FormData();
  form.append('file', blob, 'audio.webm');
  form.append('model', 'whisper-1');
  form.append('language', lang);

  const res = await fetch('https://api.openai.com/v1/audio/transcriptions', {
    method: 'POST',
    headers: { 'Authorization': `Bearer ${token}` },
    body: form,
  });

  if (!res.ok) throw new Error(`Whisper ${res.status}`);
  const data = await res.json();
  return data.text?.trim() || '';
}

async function respondWith(text, expression = 'idle') {
  setCaption(text);
  face.setState('talking');
  await voice.speak(text);
  console.log('[BIDI] Expresión:', expression);
  face.setState(expression);
  setTimeout(() => { face.setState('idle'); setCaption(''); }, 4000);
}

function setCaption(text) { caption.textContent = text; }
function delay(ms) { return new Promise(r => setTimeout(r, ms)); }
