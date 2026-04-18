/**
 * settings.js
 * Gestiona la configuración del modelo de lenguaje (proveedor + token).
 * Persiste en localStorage. Inyecta UI en el DOM.
 */

const STORAGE_KEY = 'bidi_llm_config';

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
  }

  /** Devuelve la configuración activa para enviar al socket */
  getConfig() {
    return this._config
      ? { provider: this._config.provider, model: this._config.model, token: this._config.token }
      : null;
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
      <div class="menu-item" id="menu-llm">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <circle cx="12" cy="12" r="3"/>
          <path d="M12 1v4M12 19v4M4.22 4.22l2.83 2.83M16.95 16.95l2.83 2.83M1 12h4M19 12h4M4.22 19.78l2.83-2.83M16.95 7.05l2.83-2.83"/>
        </svg>
        Asignar modelo de lenguaje
        <span class="model-badge" id="menu-model-badge" style="display:none"></span>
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
