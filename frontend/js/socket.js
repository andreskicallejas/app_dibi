/**
 * socket.js
 * Conexión WebSocket con el gateway usando socket.io-client (CDN).
 * Emite eventos del servidor como CustomEvents del DOM.
 */

export class BidiSocket extends EventTarget {
  constructor(url = 'http://localhost:3000') {
    super();
    this.url = url;
    this.socket = null;
    this.connected = false;
    this._connect();
  }

  _connect() {
    // socket.io-client cargado desde CDN en index.html
    if (typeof io === 'undefined') {
      console.error('socket.io-client no cargado. Agrega el script CDN a index.html.');
      return;
    }

    this.socket = io(this.url, {
      reconnectionDelay: 1000,
      reconnectionAttempts: 10,
      transports: ['websocket', 'polling'],
    });

    this.socket.on('connect', () => {
      this.connected = true;
      this.dispatchEvent(new Event('connected'));
    });

    this.socket.on('disconnect', () => {
      this.connected = false;
      this.dispatchEvent(new Event('disconnected'));
    });

    // Respuesta del asistente (texto completo o chunk)
    this.socket.on('bidi:reply', (data) => {
      this.dispatchEvent(new CustomEvent('reply', { detail: data }));
    });

    // Cambio de estado emocional desde el servidor
    this.socket.on('bidi:state', (data) => {
      this.dispatchEvent(new CustomEvent('state', { detail: data }));
    });

    this.socket.on('connect_error', (err) => {
      console.warn('Socket error:', err.message);
    });
  }

  /** Envía el mensaje del usuario al gateway, incluyendo config del LLM, perfil de tono, habilidades habilitadas y sus configs */
  sendMessage(text, sessionId, llmConfig = null, toneProfile = null, enabledSkills = [], skillConfigs = {}, language = 'es') {
    if (!this.socket || !this.connected) {
      console.warn('Socket no conectado.');
      return;
    }
    this.socket.emit('user:message', { text, sessionId, llmConfig, toneProfile, enabledSkills, skillConfigs, language });
  }
}
