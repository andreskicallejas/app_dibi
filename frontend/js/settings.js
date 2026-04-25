/**
 * settings.js
 * Gestiona la configuración del modelo de lenguaje (proveedor + token)
 * y el perfil de tono del asistente.
 * Persiste en localStorage. Inyecta UI en el DOM.
 */

const STORAGE_KEY      = 'bidi_llm_config';
const TONE_STORAGE_KEY = 'bidi_tone_profile';

const TONE_DIMS = [
  { id: 'emocion',      label: 'Emoción',      min: 'Muy frío / neutral',       max: 'Muy emocional / expresivo'  },
  { id: 'formalidad',   label: 'Formalidad',   min: 'Muy informal / coloquial',  max: 'Muy formal / profesional'   },
  { id: 'sarcasmo',     label: 'Sarcasmo',     min: 'Sin sarcasmo / directo',    max: 'Muy sarcástico / irónico'   },
  { id: 'humor',        label: 'Humor',        min: 'Sin humor',                 max: 'Muy humorístico / bromista' },
  { id: 'empatia',      label: 'Empatía',      min: 'Distante / objetivo',       max: 'Muy empático / cercano'     },
  { id: 'creatividad',  label: 'Creatividad',  min: 'Literal / directo',         max: 'Muy creativo / imaginativo' },
];

const PROVIDERS = {
  anthropic: {
    label: 'Anthropic',
    icon: '🟠',
    hint: 'sk-ant-...',
    models: [
      { id: 'claude-3-5-haiku-20241022',  label: 'Claude 3.5 Haiku (rápido)' },
      { id: 'claude-3-5-sonnet-20241022', label: 'Claude 3.5 Sonnet' },
      { id: 'claude-3-opus-20240229',     label: 'Claude 3 Opus (potente)' },
    ],
  },
  openai: {
    label: 'OpenAI',
    icon: '🟢',
    hint: 'sk-...',
    models: [
      { id: 'gpt-4o-mini', label: 'GPT-4o mini (rápido)' },
      { id: 'gpt-4o',      label: 'GPT-4o' },
      { id: 'gpt-4-turbo', label: 'GPT-4 Turbo' },
    ],
  },
  google: {
    label: 'Google',
    icon: '🔵',
    hint: 'AIza...',
    models: [
      { id: 'gemini-2.0-flash',  label: 'Gemini 2.0 Flash (rápido)' },
      { id: 'gemini-1.5-flash',  label: 'Gemini 1.5 Flash' },
      { id: 'gemini-1.5-pro',    label: 'Gemini 1.5 Pro' },
    ],
  },
};

export class LLMSettings {
  constructor() {
    this._config = this._load();
    this._listeners = [];
    this._render();
    this._bindEvents();
    this._updateBadge();
    this._toneSettings = new ToneSettings();
  }

  /** Devuelve la configuración activa para enviar al socket */
  getConfig() {
    return this._config
      ? { provider: this._config.provider, model: this._config.model, token: this._config.token }
      : null;
  }

  /** Devuelve el perfil de tono activo */
  getToneProfile() {
    return this._toneSettings.getProfile();
  }

  /** Suscribirse a cambios de configuración */
  onChange(fn) {
    this._listeners.push(fn);
  }

  // ── Persistencia ───────────────────────────────────────────────
  _load() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch { return null; }
  }

  _save(config) {
    this._config = config;
    localStorage.setItem(STORAGE_KEY, JSON.stringify(config));
    this._listeners.forEach(fn => fn(config));
    this._updateBadge();
  }

  // ── Render ─────────────────────────────────────────────────────
  _render() {
    // Botón usuario
    const btn = document.createElement('button');
    btn.id = 'user-btn';
    btn.setAttribute('aria-label', 'Configuración de usuario');
    btn.innerHTML = `
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
        <circle cx="12" cy="8" r="4"/>
        <path d="M4 20c0-4 3.6-7 8-7s8 3 8 7"/>
      </svg>`;
    document.body.appendChild(btn);

    // Menú desplegable
    const menu = document.createElement('div');
    menu.id = 'user-menu';
    menu.innerHTML = `
      <div class="menu-category">Configuración</div>
      <div class="menu-item" id="menu-llm">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <circle cx="12" cy="12" r="3"/>
          <path d="M12 1v4M12 19v4M4.22 4.22l2.83 2.83M16.95 16.95l2.83 2.83M1 12h4M19 12h4M4.22 19.78l2.83-2.83M16.95 7.05l2.83-2.83"/>
        </svg>
        Asignar modelo de lenguaje
        <span class="model-badge" id="menu-model-badge" style="display:none"></span>
      </div>
      <div class="menu-item" id="menu-tone">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <circle cx="12" cy="12" r="10"/>
          <path d="M8 14s1.5 2 4 2 4-2 4-2"/>
          <line x1="9" y1="9" x2="9.01" y2="9"/>
          <line x1="15" y1="9" x2="15.01" y2="9"/>
        </svg>
        Perfil de tono
      </div>`;
    document.body.appendChild(menu);

    // Modal
    const overlay = document.createElement('div');
    overlay.id = 'settings-overlay';
    overlay.innerHTML = `
      <div id="settings-modal">
        <div class="modal-header">
          <h2>Modelo de lenguaje</h2>
          <button class="modal-close" id="settings-close" aria-label="Cerrar">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <line x1="18" y1="6" x2="6" y2="18"/>
              <line x1="6" y1="6" x2="18" y2="18"/>
            </svg>
          </button>
        </div>

        <div class="provider-grid" id="provider-grid">
          ${Object.entries(PROVIDERS).map(([id, p]) => `
            <div class="provider-card" data-provider="${id}">
              <span class="provider-icon">${p.icon}</span>
              <span>${p.label}</span>
            </div>`).join('')}
        </div>

        <div class="field">
          <label for="model-select">Modelo</label>
          <select id="model-select"></select>
        </div>

        <div class="field">
          <label for="token-input">API Token</label>
          <div class="token-wrapper">
            <input type="password" id="token-input" placeholder="Pega tu clave API aquí" autocomplete="off" />
            <button class="toggle-visibility" id="toggle-token" type="button" aria-label="Mostrar/ocultar token">
              <svg id="eye-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/>
                <circle cx="12" cy="12" r="3"/>
              </svg>
            </button>
          </div>
        </div>

        <div id="validate-status"></div>

        <div class="modal-actions">
          <button class="btn-secondary" id="settings-cancel">Cancelar</button>
          <button class="btn-primary" id="settings-save">Conectar</button>
        </div>
      </div>`;
    document.body.appendChild(overlay);

    this._btn     = btn;
    this._menu    = menu;
    this._overlay = overlay;
  }

  _updateBadge() {
    const btn   = document.getElementById('user-btn');
    const badge = document.getElementById('menu-model-badge');
    if (!btn || !badge) return;

    if (this._config) {
      btn.classList.add('configured');
      const p = PROVIDERS[this._config.provider];
      badge.textContent = p ? `${p.icon} ${this._config.model.split('-').slice(0,2).join(' ')}` : '';
      badge.style.display = '';
    } else {
      btn.classList.remove('configured');
      badge.style.display = 'none';
    }
  }

  _populateModal(providerId) {
    const provider = PROVIDERS[providerId];
    if (!provider) return;

    // Resaltar card
    document.querySelectorAll('.provider-card').forEach(c => {
      c.classList.toggle('selected', c.dataset.provider === providerId);
    });

    // Placeholder del token
    const tokenInput = document.getElementById('token-input');
    if (tokenInput) tokenInput.placeholder = `Ej: ${provider.hint}`;

    // Modelos
    const modelSelect = document.getElementById('model-select');
    modelSelect.innerHTML = provider.models
      .map(m => `<option value="${m.id}">${m.label}</option>`)
      .join('');

    // Precargar valores guardados si corresponden
    if (this._config?.provider === providerId) {
      modelSelect.value = this._config.model || provider.models[0].id;
      if (tokenInput) tokenInput.value = this._config.token || '';
    } else {
      if (tokenInput) tokenInput.value = '';
    }
  }

  _openModal() {
    this._overlay.classList.add('open');
    const defaultProvider = this._config?.provider || 'anthropic';
    this._selectedProvider = defaultProvider;
    this._populateModal(defaultProvider);
    document.getElementById('validate-status').textContent = '';
    document.getElementById('token-input').focus();
  }

  _closeModal() {
    this._overlay.classList.remove('open');
  }

  _toggleMenu() {
    this._menu.classList.toggle('open');
  }

  _closeMenu() {
    this._menu.classList.remove('open');
  }

  // ── Eventos ────────────────────────────────────────────────────
  _bindEvents() {
    // Toggle menú
    document.getElementById('user-btn').addEventListener('click', (e) => {
      e.stopPropagation();
      this._toggleMenu();
    });

    // Cerrar menú al hacer click fuera
    document.addEventListener('click', () => this._closeMenu());

    // Abrir modal desde menú
    document.getElementById('menu-llm').addEventListener('click', () => {
      this._closeMenu();
      this._openModal();
    });

    document.getElementById('menu-tone').addEventListener('click', () => {
      this._closeMenu();
      this._toneSettings._openModal();
    });

    // Cerrar modal
    document.getElementById('settings-close').addEventListener('click', () => this._closeModal());
    document.getElementById('settings-cancel').addEventListener('click', () => this._closeModal());
    this._overlay.addEventListener('click', (e) => {
      if (e.target === this._overlay) this._closeModal();
    });

    // Selección de proveedor
    document.getElementById('provider-grid').addEventListener('click', (e) => {
      const card = e.target.closest('.provider-card');
      if (!card) return;
      this._selectedProvider = card.dataset.provider;
      this._populateModal(this._selectedProvider);
      document.getElementById('validate-status').textContent = '';
    });

    // Mostrar/ocultar token
    document.getElementById('toggle-token').addEventListener('click', () => {
      const input = document.getElementById('token-input');
      input.type = input.type === 'password' ? 'text' : 'password';
    });

    // Guardar
    document.getElementById('settings-save').addEventListener('click', () => this._handleSave());

    // Enter en token
    document.getElementById('token-input').addEventListener('keydown', (e) => {
      if (e.key === 'Enter') this._handleSave();
    });
  }

  async _handleSave() {
    const token = document.getElementById('token-input').value.trim();
    const model = document.getElementById('model-select').value;
    const provider = this._selectedProvider;
    const status = document.getElementById('validate-status');
    const saveBtn = document.getElementById('settings-save');

    if (!token) {
      status.textContent = '⚠ Ingresa tu API token.';
      status.className = 'error';
      return;
    }

    status.textContent = 'Validando conexión…';
    status.className = 'loading';
    saveBtn.disabled = true;

    const ok = await this._validate(provider, model, token);

    saveBtn.disabled = false;

    if (ok) {
      status.textContent = '✓ Conectado correctamente.';
      status.className = 'ok';
      this._save({ provider, model, token });
      setTimeout(() => this._closeModal(), 1200);
    } else {
      status.textContent = '✗ Token inválido o sin acceso al modelo.';
      status.className = 'error';
    }
  }

  /** Valida el token haciendo una llamada mínima a la API */
  async _validate(provider, model, token) {
    try {
      if (provider === 'anthropic') {
        const res = await fetch('https://api.anthropic.com/v1/messages', {
          method: 'POST',
          headers: {
            'x-api-key': token,
            'anthropic-version': '2023-06-01',
            'content-type': 'application/json',
          },
          body: JSON.stringify({
            model,
            max_tokens: 10,
            messages: [{ role: 'user', content: 'hi' }],
          }),
        });
        return res.ok;

      } else if (provider === 'openai') {
        const res = await fetch('https://api.openai.com/v1/chat/completions', {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            model,
            max_tokens: 5,
            messages: [{ role: 'user', content: 'hi' }],
          }),
        });
        return res.ok;

      } else if (provider === 'google') {
        const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${token}`;
        const res = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ parts: [{ text: 'hi' }] }],
          }),
        });
        return res.ok;
      }
    } catch (err) {
      console.warn('[settings] validate error:', err.message);
    }
    return false;
  }
}

// ══════════════════════════════════════════════════════════════════
//  ToneSettings — perfil de tono del asistente
// ══════════════════════════════════════════════════════════════════
class ToneSettings {
  constructor() {
    this._profile = this._load();
    this._render();
    this._bindEvents();
  }

  /** Devuelve el perfil para enviarlo al backend */
  getProfile() {
    return { ...this._profile };
  }

  _defaultProfile() {
    return Object.fromEntries(TONE_DIMS.map(d => [d.id, 50]));
  }

  _load() {
    try {
      const raw = localStorage.getItem(TONE_STORAGE_KEY);
      return raw ? { ...this._defaultProfile(), ...JSON.parse(raw) } : this._defaultProfile();
    } catch { return this._defaultProfile(); }
  }

  _save() {
    localStorage.setItem(TONE_STORAGE_KEY, JSON.stringify(this._profile));
  }

  _render() {
    const overlay = document.createElement('div');
    overlay.id = 'tone-overlay';
    overlay.innerHTML = `
      <div id="tone-modal">
        <div class="modal-header">
          <h2>Perfil de tono</h2>
          <button class="modal-close" id="tone-close" aria-label="Cerrar">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <line x1="18" y1="6" x2="6" y2="18"/>
              <line x1="6" y1="6" x2="18" y2="18"/>
            </svg>
          </button>
        </div>
        <p class="tone-desc">Ajusta cómo se expresa BIDI en sus respuestas.</p>
        <div class="tone-sliders">
          ${TONE_DIMS.map(d => `
            <div class="tone-row">
              <div class="tone-label-row">
                <span class="tone-name">${d.label}</span>
                <span class="tone-value" id="val-${d.id}">${this._profile[d.id]}</span>
              </div>
              <input
                type="range"
                class="tone-range"
                id="slider-${d.id}"
                min="0" max="100" step="1"
                value="${this._profile[d.id]}"
              />
              <div class="tone-extremes">
                <span>${d.min}</span>
                <span>${d.max}</span>
              </div>
            </div>`).join('')}
        </div>
        <div class="modal-actions">
          <button class="btn-secondary" id="tone-reset">Restablecer</button>
          <button class="btn-primary" id="tone-save">Guardar</button>
        </div>
      </div>`;
    document.body.appendChild(overlay);
    this._overlay = overlay;
  }

  _bindEvents() {
    document.getElementById('tone-close').addEventListener('click', () => this._closeModal());
    this._overlay.addEventListener('click', e => {
      if (e.target === this._overlay) this._closeModal();
    });

    TONE_DIMS.forEach(d => {
      const slider = document.getElementById(`slider-${d.id}`);
      const valEl  = document.getElementById(`val-${d.id}`);
      slider.addEventListener('input', () => {
        valEl.textContent = slider.value;
        this._updateThumbColor(slider);
      });
    });

    document.getElementById('tone-reset').addEventListener('click', () => {
      const defaults = this._defaultProfile();
      TONE_DIMS.forEach(d => {
        const slider = document.getElementById(`slider-${d.id}`);
        document.getElementById(`val-${d.id}`).textContent = defaults[d.id];
        slider.value = defaults[d.id];
        this._updateThumbColor(slider);
      });
    });

    document.getElementById('tone-save').addEventListener('click', () => {
      TONE_DIMS.forEach(d => {
        this._profile[d.id] = parseInt(document.getElementById(`slider-${d.id}`).value, 10);
      });
      this._save();
      this._closeModal();
    });
  }

  _updateThumbColor(slider) {
    const pct = slider.value / 100;
    slider.style.setProperty('--pct', pct);
  }

  _openModal() {
    TONE_DIMS.forEach(d => {
      const slider = document.getElementById(`slider-${d.id}`);
      slider.value = this._profile[d.id];
      document.getElementById(`val-${d.id}`).textContent = this._profile[d.id];
      this._updateThumbColor(slider);
    });
    this._overlay.classList.add('open');
  }

  _closeModal() {
    this._overlay.classList.remove('open');
  }
}
