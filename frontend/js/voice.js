/**
 * voice.js
 * STT: MediaRecorder + OpenAI Whisper (funciona en cualquier navegador)
 * TTS: Web Speech API nativa
 * Eventos: 'audioready' (blob listo), 'start', 'end', 'error'
 */

export class VoiceIO extends EventTarget {
  constructor() {
    super();
    this.synth        = window.speechSynthesis;
    this.isListening  = false;
    this._recorder    = null;
    this._chunks      = [];
    this._stream      = null;
    this._audioCtx    = null;
    this._analyser    = null;
    this._silenceTimer = null;
    this._rafId       = null;
  }

  async startListening() {
    if (this.isListening) return;
    try {
      this._stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch (err) {
      const code = err.name === 'NotAllowedError' ? 'not-allowed' : 'mic-error';
      this.dispatchEvent(new CustomEvent('error', { detail: { error: code } }));
      return;
    }

    this._chunks  = [];
    this._recorder = new MediaRecorder(this._stream);

    this._recorder.ondataavailable = (e) => {
      if (e.data.size > 0) this._chunks.push(e.data);
    };

    this._recorder.onstop = () => {
      const blob = new Blob(this._chunks, { type: 'audio/webm' });
      this._cleanup();
      this.dispatchEvent(new CustomEvent('audioready', { detail: { blob } }));
      this.dispatchEvent(new Event('end'));
    };

    this._recorder.start();
    this.isListening = true;
    this.dispatchEvent(new Event('start'));
    this._startSilenceDetection();
  }

  stopListening() {
    if (!this.isListening || !this._recorder) return;
    this.isListening = false;
    this._clearSilence();
    try { this._recorder.stop(); } catch (_) {}
  }

  // ── Detección de silencio (auto-stop tras 2s sin voz) ──────────
  _startSilenceDetection() {
    try {
      this._audioCtx  = new AudioContext();
      this._analyser  = this._audioCtx.createAnalyser();
      this._analyser.fftSize = 512;
      const src = this._audioCtx.createMediaStreamSource(this._stream);
      src.connect(this._analyser);
      this._checkSilence();
    } catch (_) { /* no VAD si AudioContext falla */ }
  }

  _checkSilence() {
    if (!this.isListening) return;
    const data = new Uint8Array(this._analyser.frequencyBinCount);
    this._analyser.getByteFrequencyData(data);
    const avg = data.reduce((a, b) => a + b, 0) / data.length;

    if (avg < 6) {
      if (!this._silenceTimer) {
        this._silenceTimer = setTimeout(() => { if (this.isListening) this.stopListening(); }, 2200);
      }
    } else {
      this._clearSilence(false);
    }

    this._rafId = requestAnimationFrame(() => this._checkSilence());
  }

  _clearSilence(cancelRaf = true) {
    if (this._silenceTimer) { clearTimeout(this._silenceTimer); this._silenceTimer = null; }
    if (cancelRaf && this._rafId) { cancelAnimationFrame(this._rafId); this._rafId = null; }
  }

  _cleanup() {
    this._clearSilence();
    if (this._audioCtx) { this._audioCtx.close().catch(() => {}); this._audioCtx = null; }
    if (this._stream)   { this._stream.getTracks().forEach(t => t.stop()); this._stream = null; }
  }

  // ── TTS (sin cambios) ──────────────────────────────────────────
  speak(text, { rate = 1, pitch = 1.05, volume = 1 } = {}) {
    return new Promise((resolve) => {
      if (!this.synth) { resolve(); return; }
      this.synth.cancel();

      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang   = 'es-ES';
      utterance.rate   = rate;
      utterance.pitch  = pitch;
      utterance.volume = volume;

      const estimatedMs = Math.min(Math.max(text.length * 100, 1500), 20000);
      const fallback = setTimeout(() => resolve(), estimatedMs + 1000);
      const done = () => { clearTimeout(fallback); resolve(); };

      utterance.onstart = () => this.dispatchEvent(new Event('speaking-start'));
      utterance.onend   = () => { this.dispatchEvent(new Event('speaking-end')); done(); };
      utterance.onerror = () => done();

      this.synth.speak(utterance);
    });
  }

  isSpeaking() { return this.synth?.speaking ?? false; }
}

