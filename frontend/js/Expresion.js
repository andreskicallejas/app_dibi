/**
 * Expresion.js
 * Director de animación: coordina ojoIzquierdo, ojoDerecho,
 * cejaIzquierda, cejaDerecha y boca para construir gestos completos.
 *
 * API compatible con BidiFace:
 *   setState(nombre)  getState()  enableSleepMode(ms)  lookAt(nx,ny)
 */

import { Ojo  } from './Ojo.js';
import { Ceja } from './Ceja.js';
import { Boca } from './Boca.js';

export class Expresion {
  constructor() {
    this.face = document.getElementById('bidi-face');

    const eyes     = this.face.querySelectorAll('.eye');
    const eyebrows = this.face.querySelectorAll('.eyebrow');

    this.ojoIzquierdo  = new Ojo(eyes[0]);
    this.ojoDerecho    = new Ojo(eyes[1]);
    this.cejaIzquierda = new Ceja(eyebrows[0]);
    this.cejaDerecha   = new Ceja(eyebrows[1]);
    this.boca          = new Boca(document.getElementById('bidi-mouth'));

    this._estado    = 'idle';
    this._sleepDelay = null;
    this._sleepTimer = null;

    this._initPupilTracking();
    this.setState('idle');
  }

  // ── API pública ────────────────────────────────────────────────

  // Mapeo alias → nombre CSS real (para que data-state siempre coincida con el CSS)
  static _CSS_ALIAS = { feliz: 'happy', guino: 'guiño' };

  setState(nombre, intensidad = 1.0) {
    this._estado = nombre;
    this.face.dataset.state = Expresion._CSS_ALIAS[nombre] || nombre;
    this._limpiar();
    this._set(nombre, intensidad);
    if (nombre !== 'sleeping') this._resetSleepTimer();
  }

  getState() { return this._estado; }

  enableSleepMode(ms = 60000) {
    this._sleepDelay = ms;
    this._resetSleepTimer();
  }

  /** Inicia movimiento de boca para habla */
  hablar() { this.boca.iniciarHabla(); }

  /** Detiene habla sin cambiar estado */
  callar()  { this.boca.detenerHabla(); }

  lookAt(nx, ny) {
    const max = 6;
    this.ojoIzquierdo.mirarHacia(nx, ny, max);
    this.ojoDerecho.mirarHacia(nx, ny, max);
  }

  // ── Helpers internos ───────────────────────────────────────────

  static _FORMAS_CERRADO = new Set(['cerrado', 'apretado', 'dormidoProfundo']);

  _ambosOjos(forma) {
    this.ojoIzquierdo.setForma(forma);
    this.ojoDerecho.setForma(forma);
    this.face.classList.toggle('eyes-closed', Expresion._FORMAS_CERRADO.has(forma));
  }

  _ambasCejas(forma) {
    this.cejaIzquierda.setForma(forma);
    this.cejaDerecha.setForma(forma);
  }

  /** Limpia efectos activos antes de aplicar nueva expresión */
  _limpiar() {
    this.face.classList.remove('eyes-closed');
    this.ojoIzquierdo.limpiar();
    this.ojoDerecho.limpiar();
    this.cejaIzquierda.limpiar();
    this.cejaDerecha.limpiar();
    this.boca.limpiar();
  }

  _set(nombre, intensidad = 1.0) {
    switch (nombre) {
      case 'idle':         return this._idle();
      case 'listening':    return this._listening();
      case 'thinking':     return this._thinking();
      case 'talking':      return this._talking();
      case 'sleeping':     return this._sleeping();
      case 'sleepingDeep': return this._sleepingDeep();
      case 'happy':
      case 'feliz':        return this._happy();
      case 'muyFeliz':     return this._muyFeliz();
      case 'tierno':       return this._tierno();
      case 'triste':       return this._triste();
      case 'llorando':     return this._llorando();
      case 'enojado':      return this._enojado();
      case 'sorprendido':  return this._sorprendido();
      case 'avergonzado':  return this._avergonzado();
      case 'coqueto':      return this._coqueto();
      case 'guino':
      case 'guiño':        return this._guino();
      case 'cansado':      return this._cansado();
      case 'confundido':   return this._confundido();
      case 'asustado':     return this._asustado();
      case 'riendo':       return this._riendo();
      default:             return this._idle();
    }
  }

  // ── Expresiones ────────────────────────────────────────────────

  _idle() {
    // Ojos abiertos con parpadeo suave, cejas relajadas, sonrisa suave
    this._ambosOjos('abierto');
    this._ambasCejas('relajada');
    this.boca.setFormaEmocion('sonrisaSuave');
  }

  _listening() {
    // Ojos brillantes muy abiertos, cejas levemente elevadas, boca neutra atenta
    this._ambosOjos('brillante');
    this._ambasCejas('elevada');
    this.boca.setFormaEmocion('neutral');
  }

  _thinking() {
    // Ojos semicerrados (concentración), cejas fruncidas, boca neutra
    // La animación de iris wandering la maneja CSS via data-state="thinking"
    this._ambosOjos('semicerrado');
    this._ambasCejas('fruncida');
    this.boca.setFormaEmocion('neutral');
  }

  _talking() {
    // Ojos abiertos con parpadeo, cejas relajadas, boca habla activa
    this._ambosOjos('abierto');
    this._ambasCejas('relajada');
    this.boca.setFormaEmocion('sonrisaSuave');
    this.boca.iniciarHabla();
  }

  _sleeping() {
    // Ojos casi cerrados (~70%), cejas caídas, boca dormida cerrada
    this._ambosOjos('dormido');
    this._ambasCejas('relajada');
    this.boca.setFormaEmocion('dormida');
  }

  _sleepingDeep() {
    // Ojos totalmente cerrados, cejas relajadas, boca dormida
    this._ambosOjos('dormidoProfundo');
    this._ambasCejas('relajada');
    this.boca.setFormaEmocion('dormida');
  }

  _happy() {
    // Ojos felices curvados (∪), cejas elevadas, sonrisa grande, blush
    this._ambosOjos('felizCurvado');
    this._ambasCejas('elevada');
    this.boca.setFormaEmocion('sonrisaGrande');
    this.ojoIzquierdo.bounce();
    this.ojoDerecho.bounce();
  }

  _muyFeliz() {
    // Ojos muy curvados, cejas arqueadas, risa amplia con dientes, blush intenso
    this._ambosOjos('felizCurvado');
    this._ambasCejas('arqueada');
    this.boca.setFormaEmocion('risa');
    this.ojoIzquierdo.bounce();
    this.ojoDerecho.bounce();
  }

  _tierno() {
    // Ojos brillantes con parpadeo, cejas inclinadas afuera (tiernas), sonrisa suave, blush
    this._ambosOjos('abierto');
    this.cejaIzquierda.setForma('inclinadaAfuera');
    this.cejaDerecha.setForma('inclinadaAfuera');
    this.boca.setFormaEmocion('sonrisaSuave');
  }

  _triste() {
    // Ojos tristes curvados (∩), cejas tristes, boca triste
    this._ambosOjos('tristeCurvado');
    this._ambasCejas('triste');
    this.boca.setFormaEmocion('triste');
  }

  _llorando() {
    // Ojos llorando con lágrimas, cejas tristes, puchero tembloroso, blush azulado
    this._ambosOjos('lagrima');
    this._ambasCejas('triste');
    this.boca.setFormaEmocion('puchero');
    this.boca.temblar(99000);
    this.ojoIzquierdo.lagrimear();
    this.ojoDerecho.lagrimear();
  }

  _enojado() {
    // Ojos semicerrados tensos, cejas enojadas muy fruncidas, boca tensa triste
    this._ambosOjos('semicerrado');
    this._ambasCejas('enojada');
    this.boca.setFormaEmocion('triste');
  }

  _sorprendido() {
    // Ojos muy abiertos brillantes, cejas muy elevadas, boca en "O"
    this._ambosOjos('brillante');
    this._ambasCejas('sorprendida');
    this.boca.setFormaEmocion('oRedonda');
    this.ojoIzquierdo.agrandar(1.12);
    this.ojoDerecho.agrandar(1.12);
  }

  _avergonzado() {
    // Ojos semicerrados vergüenza, cejas elevadas, sonrisa tímida, blush intenso
    this._ambosOjos('semicerrado');
    this._ambasCejas('elevada');
    this.boca.setFormaEmocion('sonrisaSuave');
  }

  _coqueto() {
    // Asimétrico: ojo izquierdo semicerrado coqueto, ojo derecho brillante
    // Ceja izquierda arqueada, derecha relajada
    this.ojoIzquierdo.setForma('semicerrado');
    this.ojoDerecho.setForma('brillante');
    this.cejaIzquierda.setForma('arqueada');
    this.cejaDerecha.setForma('relajada');
    this.boca.setFormaEmocion('sonrisaSuave');
  }

  _guino() {
    // Ojo derecho guiña brevemente, ojo izquierdo abierto brillante
    this.ojoIzquierdo.setForma('brillante');
    this._ambasCejas('relajada');
    this.boca.setFormaEmocion('sonrisaSuave');
    this.ojoDerecho.guinar(() => {
      this.ojoDerecho.setForma('abierto');
    });
  }

  _cansado() {
    // Ojos semicerrados pesados con parpadeo lento, cejas ligeramente caídas, boca neutra
    this._ambosOjos('semicerrado');
    this.ojoIzquierdo.habilitarParpadeo(false);
    this.ojoDerecho.habilitarParpadeo(false);
    this._ambasCejas('relajada');
    this.boca.setFormaEmocion('neutral');
  }

  _confundido() {
    // Asimétrico: ojo izquierdo abierto, ojo derecho semicerrado
    // Ceja izquierda elevada, ceja derecha fruncida
    this.ojoIzquierdo.setForma('abierto');
    this.ojoDerecho.setForma('semicerrado');
    this.ojoIzquierdo.habilitarParpadeo(false);
    this.cejaIzquierda.setForma('elevada');
    this.cejaDerecha.setForma('fruncida');
    this.boca.setFormaEmocion('neutral');
  }

  _asustado() {
    // Ojos muy abiertos temblorosos, cejas muy elevadas, boca en "O" temblando
    this._ambosOjos('brillante');
    this.ojoIzquierdo.habilitarParpadeo(false);
    this.ojoDerecho.habilitarParpadeo(false);
    this._ambasCejas('sorprendida');
    this.boca.setFormaEmocion('oRedonda');
    this.ojoIzquierdo.temblar(99000);
    this.ojoDerecho.temblar(99000);
    this.boca.temblar(99000);
  }

  _riendo() {
    // Ojos felices curvados, cejas arqueadas, risa con boca animada
    this._ambosOjos('felizCurvado');
    this._ambasCejas('arqueada');
    this.boca.setFormaEmocion('risa');
    this.boca.iniciarHabla();
    this.ojoIzquierdo.bounce();
    this.ojoDerecho.bounce();
  }

  // ── Sleep timer ────────────────────────────────────────────────

  _resetSleepTimer() {
    clearTimeout(this._sleepTimer);
    if (!this._sleepDelay) return;
    this._sleepTimer = setTimeout(() => this.setState('sleeping'), this._sleepDelay);
  }

  // ── Pupil tracking ─────────────────────────────────────────────

  _initPupilTracking() {
    const TRACK_STATES = new Set(['idle', 'listening', 'tierno', 'happy']);

    const track = (clientX, clientY) => {
      if (!TRACK_STATES.has(this._estado)) return;
      const cx = window.innerWidth  / 2;
      const cy = window.innerHeight / 2;
      const nx = Math.max(-1, Math.min(1, (clientX - cx) / (window.innerWidth  * 0.4)));
      const ny = Math.max(-1, Math.min(1, (clientY - cy) / (window.innerHeight * 0.4)));
      this.lookAt(nx, ny);
    };

    window.addEventListener('mousemove',
      e => track(e.clientX, e.clientY), { passive: true });
    window.addEventListener('touchmove',
      e => track(e.touches[0].clientX, e.touches[0].clientY), { passive: true });
    window.addEventListener('mouseleave', () => {
      this.ojoIzquierdo.centrar();
      this.ojoDerecho.centrar();
    });
  }
}
