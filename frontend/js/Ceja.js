/**
 * Ceja.js
 * Controla una ceja individual: postura visual y animaciones.
 * No decide la emoción — recibe instrucciones de Expresion.
 */

export class Ceja {
  constructor(element) {
    this.el     = element;
    this._forma = 'relajada';
    this.el.dataset.forma = 'relajada';
  }

  setForma(forma) {
    this._forma = forma;
    this.el.dataset.forma = forma;
  }

  getForma() { return this._forma; }

  /** Vibración de ceja (miedo, sorpresa) */
  temblar(duracion = 600) {
    this.el.classList.add('ceja-tremor');
    this._timer = setTimeout(() => this.el.classList.remove('ceja-tremor'), duracion);
  }

  pararTemblar() {
    clearTimeout(this._timer);
    this.el.classList.remove('ceja-tremor');
  }

  limpiar() { this.pararTemblar(); }
}
