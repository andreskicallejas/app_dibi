/**
 * Ojo.js
 * Controla un ojo individual: forma visual, parpadeo, animaciones.
 * No decide qué emoción representar — recibe instrucciones de Expresion.
 */

export class Ojo {
  constructor(element) {
    this.el     = element;
    this.iris   = element.querySelector('.iris');
    this._forma = 'abierto';
    this._lagrima = null;
    this.setForma('abierto'); // default con parpadeo
  }

  /** Cambia la forma visual del ojo */
  setForma(forma) {
    this._forma = forma;
    this.el.dataset.forma = forma;
    // abierto activa parpadeo automáticamente; cualquier otra forma lo quita
    this.el.classList.toggle('blinking', forma === 'abierto');
    if (forma !== 'lagrima') this.pararLagrima();
  }

  getForma() { return this._forma; }

  /** Activa/desactiva parpadeo (sólo válido cuando forma es 'abierto') */
  habilitarParpadeo(enabled) {
    if (enabled && this._forma === 'abierto') this.el.classList.add('blinking');
    else this.el.classList.remove('blinking');
  }

  /** Mueve la pupila hacia posición normalizada [-1, 1] */
  mirarHacia(nx, ny, maxPx = 6) {
    this.iris.style.setProperty('--px', `${nx * maxPx}px`);
    this.iris.style.setProperty('--py', `${ny * maxPx}px`);
  }

  centrar() {
    this.iris.style.setProperty('--px', '0px');
    this.iris.style.setProperty('--py', '0px');
  }

  /** Escala el ojo temporalmente */
  agrandar(factor = 1.13, ms = 350) {
    this.el.style.transform = `scale(${factor})`;
    setTimeout(() => { this.el.style.transform = ''; }, ms);
  }

  encoger(factor = 0.88, ms = 350) {
    this.el.style.transform = `scale(${factor})`;
    setTimeout(() => { this.el.style.transform = ''; }, ms);
  }

  /** Vibración rápida de miedo/llanto */
  temblar(duracion = 800) {
    this.el.classList.add('ojo-tremor');
    this._tremorTimer = setTimeout(() => this.el.classList.remove('ojo-tremor'), duracion);
  }

  pararTemblar() {
    clearTimeout(this._tremorTimer);
    this.el.classList.remove('ojo-tremor');
  }

  /** Guino: cierra y reabre, llama callback al terminar */
  guinar(callback) {
    const anterior = this._forma;
    this.el.dataset.forma = 'guiñando';
    this.el.classList.remove('blinking');
    setTimeout(() => {
      this.el.dataset.forma = anterior;
      this._forma = anterior;
      if (anterior === 'abierto') this.el.classList.add('blinking');
      if (callback) callback();
    }, 220);
  }

  /** Muestra gota de lágrima cayendo */
  lagrimear() {
    if (this._lagrima) return;
    const drop = document.createElement('div');
    drop.className = 'lagrima';
    this.el.appendChild(drop);
    this._lagrima = drop;
  }

  pararLagrima() {
    if (this._lagrima) {
      this._lagrima.remove();
      this._lagrima = null;
    }
  }

  /** Rebote de alegría */
  bounce() {
    this.el.classList.remove('ojo-bounce');
    void this.el.offsetWidth; // reflow para reiniciar animación
    this.el.classList.add('ojo-bounce');
    this.el.addEventListener('animationend', () => this.el.classList.remove('ojo-bounce'), { once: true });
  }

  /** Limpia todos los efectos activos */
  limpiar() {
    this.el.classList.remove('ojo-tremor', 'ojo-bounce');
    this.pararLagrima();
    this.el.style.transform = '';
    clearTimeout(this._tremorTimer);
  }
}
