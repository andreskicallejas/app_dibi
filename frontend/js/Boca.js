/**
 * Boca.js
 * Controla la boca: forma emocional + habla dinámica.
 * Dual-layer: emoción base + overlay de habla que se combinan.
 */

export class Boca {
  constructor(element) {
    this.el           = element;
    this._formaEmocion = 'sonrisaSuave';
    this._hablando    = false;
    this.el.dataset.forma = 'sonrisaSuave';
  }

  /** Establece la forma emocional base */
  setFormaEmocion(forma) {
    this._formaEmocion = forma;
    if (!this._hablando) {
      this.el.dataset.forma = forma;
    }
    // Mientras habla, la animación CSS usa la forma como referencia visual
    // (el keyframe parte siempre de la forma actual)
  }

  getFormaEmocion() { return this._formaEmocion; }

  /** Activa animación de habla */
  iniciarHabla() {
    if (this._hablando) return;
    this._hablando = true;
    this.el.dataset.forma = this._formaEmocion;
    this.el.classList.add('hablando');
  }

  /** Detiene la animación de habla */
  detenerHabla() {
    this._hablando = false;
    this.el.classList.remove('hablando');
    this.el.dataset.forma = this._formaEmocion;
  }

  isHablando() { return this._hablando; }

  /** Vibración de llanto/miedo */
  temblar(duracion = 1000) {
    this.el.classList.add('boca-tremor');
    this._timer = setTimeout(() => this.el.classList.remove('boca-tremor'), duracion);
  }

  pararTemblar() {
    clearTimeout(this._timer);
    this.el.classList.remove('boca-tremor');
  }

  limpiar() {
    this.pararTemblar();
    this.detenerHabla();
  }
}
