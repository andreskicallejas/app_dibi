/**
 * bidi-face.js
 * Control programático de los ojos y expresiones de BIDI.
 * Expone la clase BidiFace con métodos para cambiar estado y animar la pupila.
 */

export class BidiFace {
  constructor() {
    this.face = document.getElementById('bidi-face');
    this.irises = this.face.querySelectorAll('.iris');
    this.currentState = 'idle';
    this._sleepTimer = null;
    this._initPupilTracking();
  }

  /** Cambia el estado visual de BIDI */
  setState(state) {
    const valid = ['idle', 'listening', 'thinking', 'talking', 'sleeping', 'happy'];
    if (!valid.includes(state)) return;
    this.currentState = state;
    this.face.dataset.state = state;

    // Reiniciar timer de sleep si hay actividad
    if (state !== 'sleeping') this._resetSleepTimer();
  }

  getState() {
    return this.currentState;
  }

  /** Activa el modo espera después de `ms` milisegundos de inactividad */
  enableSleepMode(ms = 60000) {
    this._sleepDelay = ms;
    this._resetSleepTimer();
  }

  _resetSleepTimer() {
    clearTimeout(this._sleepTimer);
    if (!this._sleepDelay) return;
    this._sleepTimer = setTimeout(() => this.setState('sleeping'), this._sleepDelay);
  }

  /** Mueve las pupilas hacia un punto (x, y) normalizado [-1, 1] */
  lookAt(nx, ny) {
    const maxOffset = 6; // px
    const px = nx * maxOffset;
    const py = ny * maxOffset;
    this.irises.forEach(iris => {
      iris.style.setProperty('--px', `${px}px`);
      iris.style.setProperty('--py', `${py}px`);
    });
  }

  /** Resetea la mirada al centro */
  lookCenter() {
    this.irises.forEach(iris => {
      iris.style.setProperty('--px', '0px');
      iris.style.setProperty('--py', '0px');
    });
  }

  /**
   * Sigue el movimiento del ratón/toque en modo sutil.
   * Solo activo en estado idle o listening.
   */
  _initPupilTracking() {
    const track = (clientX, clientY) => {
      if (!['idle', 'listening'].includes(this.currentState)) return;
      const cx = window.innerWidth / 2;
      const cy = window.innerHeight / 2;
      const nx = Math.max(-1, Math.min(1, (clientX - cx) / (window.innerWidth * 0.4)));
      const ny = Math.max(-1, Math.min(1, (clientY - cy) / (window.innerHeight * 0.4)));
      this.lookAt(nx, ny);
    };

    window.addEventListener('mousemove', e => track(e.clientX, e.clientY), { passive: true });
    window.addEventListener('touchmove', e => {
      const t = e.touches[0];
      track(t.clientX, t.clientY);
    }, { passive: true });
  }
}
