/**
 * voice.js
 * STT y TTS usando Web Speech API nativa del browser.
 * Emite eventos: 'transcript', 'start', 'end', 'error'
 */

export class VoiceIO extends EventTarget {
  constructor() {
    super();
    this.recognition = null;
    this.synth = window.speechSynthesis;
    this.isListening = false;
    this._initSTT();
  }

  _initSTT() {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      console.warn('Web Speech API no disponible en este navegador.');
      return;
    }

    this.recognition = new SpeechRecognition();
    this.recognition.lang = 'es-ES';
    this.recognition.interimResults = false;
    this.recognition.maxAlternatives = 1;
    this.recognition.continuous = false;
    // Dar más tiempo para detectar voz
    this.recognition.onsoundstart = () => {};  // mantiene vivo el contexto de audio

    this.recognition.onstart = () => {
      this.isListening = true;
      this.dispatchEvent(new Event('start'));
    };

    this.recognition.onresult = (event) => {
      const transcript = event.results[0][0].transcript.trim();
      this.dispatchEvent(new CustomEvent('transcript', { detail: { text: transcript } }));
    };

    this.recognition.onend = () => {
      this.isListening = false;
      this.dispatchEvent(new Event('end'));
    };

    this.recognition.onerror = (event) => {
      this.isListening = false;
      // no-speech es normal si el usuario no habló, no es un error crítico
      if (event.error !== 'no-speech') {
        console.warn('[voice] error:', event.error);
      }
      this.dispatchEvent(new CustomEvent('error', { detail: { error: event.error } }));
    };
  }

  startListening() {
    if (!this.recognition || this.isListening) return;
    try {
      this.recognition.start();
    } catch (e) {
      console.error('Error al iniciar reconocimiento:', e);
    }
  }

  stopListening() {
    if (!this.recognition || !this.isListening) return;
    this.recognition.stop();
  }

  /** Sintetiza texto como voz */
  speak(text, { rate = 1, pitch = 1.05, volume = 1 } = {}) {
    return new Promise((resolve) => {
      if (!this.synth) { resolve(); return; }

      // Cancelar habla previa
      this.synth.cancel();

      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = 'es-ES';
      utterance.rate = rate;
      utterance.pitch = pitch;
      utterance.volume = volume;

      // Chrome bug: onend a veces no se dispara — timeout de respaldo
      // Estimamos duración: ~100ms por carácter, mínimo 1500ms, máximo 20s
      const estimatedMs = Math.min(Math.max(text.length * 100, 1500), 20000);
      const fallback = setTimeout(() => resolve(), estimatedMs + 1000);

      const done = () => {
        clearTimeout(fallback);
        resolve();
      };

      utterance.onstart = () => this.dispatchEvent(new Event('speaking-start'));
      utterance.onend   = () => { this.dispatchEvent(new Event('speaking-end')); done(); };
      utterance.onerror = () => done();

      this.synth.speak(utterance);
    });
  }

  isSpeaking() {
    return this.synth?.speaking ?? false;
  }
}
