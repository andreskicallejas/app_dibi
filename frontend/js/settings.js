/**
 * settings.js
 * Gestiona configuración LLM, perfil de tono y perfiles de usuario (IndexedDB).
 */

import { BidiDB } from './db.js';

const STORAGE_KEY      = 'bidi_llm_config';
const TONE_STORAGE_KEY = 'bidi_tone_profile';
const SKIN_STORAGE_KEY = 'bidi_skin_profile';
const LANG_STORAGE_KEY = 'bidi_language';

const LANGUAGES = [
  { code: 'es', label: 'Español',    flag: '🇪🇸' },
  { code: 'en', label: 'English',    flag: '🇺🇸' },
  { code: 'fr', label: 'Français',   flag: '🇫🇷' },
  { code: 'de', label: 'Deutsch',    flag: '🇩🇪' },
  { code: 'pt', label: 'Português',  flag: '🇧🇷' },
  { code: 'it', label: 'Italiano',   flag: '🇮🇹' },
  { code: 'ja', label: '日本語',      flag: '🇯🇵' },
  { code: 'zh', label: '中文',        flag: '🇨🇳' },
  { code: 'ko', label: '한국어',      flag: '🇰🇷' },
  { code: 'ru', label: 'Русский',    flag: '🇷🇺' },
  { code: 'ar', label: 'العربية',    flag: '🇸🇦' },
  { code: 'hi', label: 'हिन्दी',      flag: '🇮🇳' },
];
const ACTIVE_USER_KEY  = 'bidi_active_user_id';

const TONE_DIMS = [
  { id: 'emocion',     label: 'Emoción',      min: 'Muy frío / neutral',        max: 'Muy emocional / expresivo' },
  { id: 'formalidad',  label: 'Formalidad',   min: 'Muy informal / coloquial',  max: 'Muy formal / profesional' },
  { id: 'sarcasmo',    label: 'Sarcasmo',     min: 'Sin ironía / sincero',      max: 'Brutalmente sarcástico' },
  { id: 'humor',       label: 'Humor',        min: 'Sin humor / serio',         max: 'Muy humorístico / bromista' },
  { id: 'empatia',     label: 'Empatía',      min: 'Distante / objetivo',       max: 'Muy empático / cercano' },
  { id: 'creatividad', label: 'Creatividad',  min: 'Literal / directo',         max: 'Muy creativo / imaginativo' },
  { id: 'enojo',       label: 'Enojo',        min: 'Tranquilo / paciente',      max: 'Furioso / explosivo' },
];

const SKIN_OPTIONS = {
  ojo: [
    { id: 'kawaii', label: 'Kawaii',  emoji: '👀' },
    { id: 'anime',  label: 'Anime',   emoji: '🌸' },
    { id: 'pixel',  label: 'Pixel',   emoji: '🟦' },
    { id: 'gatito', label: 'Gatito',  emoji: '🐱' },
  ],
  ceja: [
    { id: 'arco',   label: 'Arco',    emoji: '〰️' },
    { id: 'recta',  label: 'Recta',   emoji: '➖' },
    { id: 'gruesa', label: 'Gruesa',  emoji: '🔳' },
    { id: 'mini',   label: 'Mini',    emoji: '·' },
  ],
  boca: [
    { id: 'curva',   label: 'Curva',  emoji: '😊' },
    { id: 'gatito',  label: 'Gatito', emoji: '🐱' },
    { id: 'gordita', label: 'Gordita',emoji: '😄' },
    { id: 'micro',   label: 'Micro',  emoji: '🔹' },
  ],
};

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
    this._config       = this._load();
    this._toneProfile  = this._loadTone();
    this._skinProfile  = this._loadSkin();
    this._language     = this._loadLang();
    this._tempSkin     = null;
    this._listeners    = [];
    this._activeUserId = parseInt(localStorage.getItem(ACTIVE_USER_KEY) || '0') || null;
    this._render();
    this._bindEvents();
    this._updateBadge();
    this._refreshUserLabel();
    this._applySkinToDOM(this._skinProfile);
    // Inicializar DB y auto-cargar perfil activo
    this._initAsync();
  }

  async _initAsync() {
    // Crear perfil "General" por defecto si la DB está vacía
    const defaultProfile = await BidiDB.initDB();
    if (defaultProfile) {
      // Primera vez: seleccionar el perfil General automáticamente
      await this._selectProfile(defaultProfile.id);
      return;
    }

    // Si ya hay un perfil activo guardado, cargarlo
    if (this._activeUserId) {
      const profile = await BidiDB.get(this._activeUserId).catch(() => null);
      if (profile) {
        await this._applyProfile(profile);
        this._refreshUserLabel(profile.name);
        return;
      }
      // El perfil ya no existe (DB borrada) — limpiar
      this._activeUserId = null;
      localStorage.removeItem(ACTIVE_USER_KEY);
    }

    // Sin usuario activo pero hay perfiles en DB → cargar el más reciente
    const all = await BidiDB.getAll().catch(() => []);
    if (all.length > 0) {
      // getAll() ordena por lastUsed desc
      await this._selectProfile(all[0].id);
    }
  }

  /** Aplica config y tono de un perfil a memoria + localStorage (sin tocar DB) */
  _applyProfile(profile) {
    if (profile.llmConfig) {
      this._config = profile.llmConfig;
      localStorage.setItem(STORAGE_KEY, JSON.stringify(profile.llmConfig));
      this._listeners.forEach(fn => fn(profile.llmConfig));
      this._updateBadge();
    }
    const tone = profile.toneProfile || Object.fromEntries(TONE_DIMS.map(d => [d.id, 50]));
    this._toneProfile = tone;
    localStorage.setItem(TONE_STORAGE_KEY, JSON.stringify(tone));

    const DEFAULT_SKIN = { ojo: 'kawaii', ceja: 'arco', boca: 'curva' };
    const skin = profile.skinProfile || { ...DEFAULT_SKIN };
    this._skinProfile = skin;
    localStorage.setItem(SKIN_STORAGE_KEY, JSON.stringify(skin));
    this._applySkinToDOM(skin);
  }

  /** Devuelve la configuración activa para enviar al socket */
  getConfig() {
    return this._config
      ? { provider: this._config.provider, model: this._config.model, token: this._config.token }
      : null;
  }

  /** Devuelve el perfil de tono activo para enviar al socket */
  getToneProfile() {
    return { ...this._toneProfile };
  }

  getSkin() {
    return { ...this._skinProfile };
  }

  /** Devuelve el código de idioma activo (ej: 'es', 'en') */
  getLanguage() {
    return this._language;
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

  _loadTone() {
    try {
      const raw = localStorage.getItem(TONE_STORAGE_KEY);
      if (raw) return JSON.parse(raw);
    } catch { /* noop */ }
    // Valores por defecto: todos al centro
    return Object.fromEntries(TONE_DIMS.map(d => [d.id, 50]));
  }

  _loadSkin() {
    try {
      const raw = localStorage.getItem(SKIN_STORAGE_KEY);
      if (raw) return JSON.parse(raw);
    } catch { /* noop */ }
    return { ojo: 'kawaii', ceja: 'arco', boca: 'curva' };
  }

  _loadLang() {
    return localStorage.getItem(LANG_STORAGE_KEY) || 'es';
  }

  _saveLang(code) {
    this._language = code;
    localStorage.setItem(LANG_STORAGE_KEY, code);
  }

  _applySkinToDOM(skin) {
    const face = document.getElementById('bidi-face');
    if (!face) return;
    face.setAttribute('data-ojo-tipo',  skin.ojo  || 'kawaii');
    face.setAttribute('data-ceja-tipo', skin.ceja || 'arco');
    face.setAttribute('data-boca-tipo', skin.boca || 'curva');
  }

  _saveSkin(skin) {
    this._skinProfile = skin;
    localStorage.setItem(SKIN_STORAGE_KEY, JSON.stringify(skin));
    if (this._activeUserId) {
      BidiDB.update(this._activeUserId, { skinProfile: skin }).catch(() => {});
    } else {
      BidiDB.getAll().then(all => {
        if (all.length > 0) {
          this._activeUserId = all[0].id;
          localStorage.setItem(ACTIVE_USER_KEY, String(all[0].id));
          BidiDB.update(all[0].id, { skinProfile: skin }).catch(() => {});
        }
      }).catch(() => {});
    }
    this._applySkinToDOM(skin);
  }

  _saveTone(profile) {
    this._toneProfile = profile;
    localStorage.setItem(TONE_STORAGE_KEY, JSON.stringify(profile));
    if (this._activeUserId) {
      BidiDB.update(this._activeUserId, { toneProfile: profile }).catch(() => {});
    } else {
      // Sin perfil activo: intentar asociar al más reciente de la DB
      BidiDB.getAll().then(all => {
        if (all.length > 0) {
          this._activeUserId = all[0].id;
          localStorage.setItem(ACTIVE_USER_KEY, String(all[0].id));
          BidiDB.update(all[0].id, { toneProfile: profile }).catch(() => {});
        }
      }).catch(() => {});
    }
  }

  _save(config) {
    this._config = config;
    localStorage.setItem(STORAGE_KEY, JSON.stringify(config));
    if (this._activeUserId) {
      BidiDB.update(this._activeUserId, { llmConfig: config }).catch(() => {});
    }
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
      <div class="menu-category">Perfiles</div>
      <div class="menu-item" id="menu-profiles">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <circle cx="9" cy="7" r="4"/>
          <path d="M3 20c0-3.3 2.7-6 6-6"/>
          <circle cx="17" cy="11" r="3"/>
          <path d="M14 20c0-2.2 1.3-4 3-4s3 1.8 3 4"/>
        </svg>
        <span id="menu-profile-label">Gestionar perfiles</span>
      </div>
      <div class="menu-category" style="margin-top:6px">Configuración</div>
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
          <path d="M9 18V5l12-2v13"/>
          <circle cx="6" cy="18" r="3"/>
          <circle cx="18" cy="16" r="3"/>
        </svg>
        Perfil de tono
      </div>
      <div class="menu-item" id="menu-skin">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <circle cx="12" cy="12" r="10"/>
          <path d="M8 14s1.5 2 4 2 4-2 4-2"/>
          <line x1="9" y1="9" x2="9.01" y2="9"/>
          <line x1="15" y1="9" x2="15.01" y2="9"/>
        </svg>
        Apariencia
      </div>
      <div class="menu-item" id="menu-functions">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <polyline points="16 18 22 12 16 6"/>
          <polyline points="8 6 2 12 8 18"/>
        </svg>
        Habilidades
        <span class="fn-count-badge" id="menu-fn-badge"></span>
      </div>
      <div class="menu-item" id="menu-language">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <circle cx="12" cy="12" r="10"/>
          <line x1="2" y1="12" x2="22" y2="12"/>
          <path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/>
        </svg>
        Idioma
        <span class="lang-badge" id="menu-lang-badge">${this._language.toUpperCase()}</span>
      </div>`;
    document.body.appendChild(menu);

    // Modal
    const overlay = document.createElement('div');
    overlay.id = 'settings-overlay';
    overlay.innerHTML = `
      <div id="settings-modal" role="dialog" aria-modal="true" aria-labelledby="settings-modal-title">
        <div class="modal-header">
          <h2 id="settings-modal-title">Modelo de lenguaje</h2>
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

    // Modal de tono
    const toneOverlay = document.createElement('div');
    toneOverlay.id = 'tone-overlay';
    toneOverlay.innerHTML = `
      <div id="tone-modal" role="dialog" aria-modal="true" aria-labelledby="tone-modal-title">
        <div class="modal-header">
          <h2 id="tone-modal-title">Perfil de tono</h2>
          <button class="modal-close" id="tone-close" aria-label="Cerrar">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <line x1="18" y1="6" x2="6" y2="18"/>
              <line x1="6" y1="6" x2="18" y2="18"/>
            </svg>
          </button>
        </div>
        <p class="tone-desc">Configura cómo responde BIDI en cada conversación. Los cambios se aplican de inmediato.</p>
        <div class="tone-sliders" id="tone-sliders">
          ${TONE_DIMS.map(d => `
            <div class="tone-row">
              <div class="tone-label-row">
                <span class="tone-name">${d.label}</span>
                <span class="tone-value" id="tone-val-${d.id}">50</span>
              </div>
              <input type="range" class="tone-range" id="tone-${d.id}"
                min="0" max="100" value="50" step="1"
                style="--pct:0.5" />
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
    document.body.appendChild(toneOverlay);

    this._btn          = btn;
    this._menu         = menu;
    this._overlay      = overlay;
    this._toneOverlay  = toneOverlay;

    // Modal de apariencia (skin)
    const skinOverlay = document.createElement('div');
    skinOverlay.id = 'skin-overlay';
    skinOverlay.innerHTML = `
      <div id="skin-modal" role="dialog" aria-modal="true" aria-labelledby="skin-modal-title">
        <div class="modal-header">
          <h2 id="skin-modal-title">Apariencia</h2>
          <button class="modal-close" id="skin-close" aria-label="Cerrar">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <line x1="18" y1="6" x2="6" y2="18"/>
              <line x1="6" y1="6" x2="18" y2="18"/>
            </svg>
          </button>
        </div>
        <p class="tone-desc">Personaliza el aspecto de BIDI. Los cambios se previsual­izan al instante.</p>

        <div class="skin-section">
          <div class="skin-section-title">Ojos</div>
          <div class="skin-options" id="skin-ojo-options">
            ${SKIN_OPTIONS.ojo.map(o => `
              <div class="skin-option" data-category="ojo" data-value="${o.id}">
                <div class="skin-prev skin-prev-ojo-${o.id}"></div>
                <span>${o.label}</span>
              </div>`).join('')}
          </div>
        </div>

        <div class="skin-section">
          <div class="skin-section-title">Cejas</div>
          <div class="skin-options" id="skin-ceja-options">
            ${SKIN_OPTIONS.ceja.map(o => `
              <div class="skin-option" data-category="ceja" data-value="${o.id}">
                <div class="skin-prev skin-prev-ceja-${o.id}"></div>
                <span>${o.label}</span>
              </div>`).join('')}
          </div>
        </div>

        <div class="skin-section">
          <div class="skin-section-title">Boca</div>
          <div class="skin-options" id="skin-boca-options">
            ${SKIN_OPTIONS.boca.map(o => `
              <div class="skin-option" data-category="boca" data-value="${o.id}">
                <div class="skin-prev skin-prev-boca-${o.id}"></div>
                <span>${o.label}</span>
              </div>`).join('')}
          </div>
        </div>

        <div class="modal-actions">
          <button class="btn-secondary" id="skin-cancel">Cancelar</button>
          <button class="btn-primary" id="skin-save">Guardar</button>
        </div>
      </div>`;
    document.body.appendChild(skinOverlay);
    this._skinOverlay = skinOverlay;

    // Modal de perfiles de usuario
    const profilesOverlay = document.createElement('div');
    profilesOverlay.id = 'profiles-overlay';
    profilesOverlay.innerHTML = `
      <div id="profiles-modal" role="dialog" aria-modal="true" aria-labelledby="profiles-modal-title">
        <div class="modal-header">
          <h2 id="profiles-modal-title">Perfiles de usuario</h2>
          <button class="modal-close" id="profiles-close" aria-label="Cerrar">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <line x1="18" y1="6" x2="6" y2="18"/>
              <line x1="6" y1="6" x2="18" y2="18"/>
            </svg>
          </button>
        </div>
        <p class="tone-desc">Cada perfil guarda su propio modelo de lenguaje y perfil de tono.</p>
        <div id="profiles-list"></div>
        <div class="profile-new-row">
          <input type="text" id="profile-name-input" placeholder="Nombre del nuevo perfil…" maxlength="32" />
          <button class="btn-primary" id="profile-create-btn">Crear</button>
        </div>
      </div>`;
    document.body.appendChild(profilesOverlay);
    this._profilesOverlay = profilesOverlay;

    // Modal de habilidades
    const fnOverlay = document.createElement('div');
    fnOverlay.id = 'sk-overlay';
    fnOverlay.innerHTML = `
      <div id="fn-modal" role="dialog" aria-modal="true" aria-labelledby="fn-modal-title">
        <div class="modal-header">
          <h2 id="fn-modal-title">Habilidades</h2>
          <button class="modal-close" id="fn-close" aria-label="Cerrar">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <line x1="18" y1="6" x2="6" y2="18"/>
              <line x1="6" y1="6" x2="18" y2="18"/>
            </svg>
          </button>
        </div>
        <p class="tone-desc">Activa o desactiva las habilidades que BIDI puede usar. Las habilitadas se inyectan en la conversación automáticamente.</p>
        <div id="fn-list"><div class="fn-loading">Cargando habilidades…</div></div>
      </div>`;
    document.body.appendChild(fnOverlay);
    this._fnOverlay = fnOverlay;

    // Modal de idioma
    const langOverlay = document.createElement('div');
    langOverlay.id = 'lang-overlay';
    langOverlay.innerHTML = `
      <div id="lang-modal" role="dialog" aria-modal="true" aria-labelledby="lang-modal-title">
        <div class="modal-header">
          <h2 id="lang-modal-title">Idioma del asistente</h2>
          <button class="modal-close" id="lang-close" aria-label="Cerrar">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <line x1="18" y1="6" x2="6" y2="18"/>
              <line x1="6" y1="6" x2="18" y2="18"/>
            </svg>
          </button>
        </div>
        <p class="tone-desc">Selecciona el idioma en que BIDI te hablará y transcribirá tu voz.</p>
        <div class="lang-grid" id="lang-grid">
          ${LANGUAGES.map(l => `
            <div class="lang-option ${l.code === this._language ? 'active' : ''}" data-code="${l.code}">
              <span class="lang-flag">${l.flag}</span>
              <span class="lang-label">${l.label}</span>
            </div>`).join('')}
        </div>
      </div>`;
    document.body.appendChild(langOverlay);
    this._langOverlay = langOverlay;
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

  // ── Perfiles de usuario ────────────────────────────────────────
  async _openProfilesModal() {
    this._profilesOverlay.classList.add('open');
    document.getElementById('profile-name-input').value = '';
    await this._renderProfilesList();
    this._trapFocus(document.getElementById('profiles-modal'));
  }

  _closeProfilesModal() {
    this._releaseFocusTrap(document.getElementById('profiles-modal'));
    this._profilesOverlay.classList.remove('open');
  }

  async _renderProfilesList() {
    const list     = document.getElementById('profiles-list');
    const profiles = await BidiDB.getAll();
    if (!profiles.length) {
      list.innerHTML = '<p class="profiles-empty">No hay perfiles guardados aún.</p>';
      return;
    }
    list.innerHTML = profiles.map(p => `
      <div class="profile-row ${p.id === this._activeUserId ? 'profile-active' : ''}" data-id="${p.id}">
        <div class="profile-info">
          <span class="profile-name">${p.name}</span>
          ${p.id === this._activeUserId ? '<span class="profile-badge">activo</span>' : ''}
        </div>
        <div class="profile-actions">
          <button class="profile-select-btn" data-id="${p.id}" title="Seleccionar">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="15" height="15">
              <polyline points="20 6 9 17 4 12"/>
            </svg>
          </button>
          <button class="profile-delete-btn" data-id="${p.id}" title="Eliminar">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="15" height="15">
              <polyline points="3 6 5 6 21 6"/>
              <path d="M19 6l-1 14H6L5 6"/>
              <path d="M10 11v6M14 11v6"/>
            </svg>
          </button>
        </div>
      </div>`).join('');
  }

  async _selectProfile(id) {
    const profile = await BidiDB.get(id);
    if (!profile) return;

    this._activeUserId = id;
    localStorage.setItem(ACTIVE_USER_KEY, String(id));
    this._applyProfile(profile);
    await BidiDB.update(id, {});  // actualiza lastUsed
    this._refreshUserLabel(profile.name);
    await this._renderProfilesList();
  }

  async _refreshUserLabel(name) {
    const el = document.getElementById('menu-profile-label');
    if (!el) return;
    if (name) { el.textContent = name; return; }
    if (this._activeUserId) {
      const p = await BidiDB.get(this._activeUserId).catch(() => null);
      if (p) el.textContent = p.name;
    }
  }

  _openModal() {
    this._overlay.classList.add('open');
    const defaultProvider = this._config?.provider || 'anthropic';
    this._selectedProvider = defaultProvider;
    this._populateModal(defaultProvider);
    document.getElementById('validate-status').textContent = '';
    this._trapFocus(document.getElementById('settings-modal'));
  }

  _closeModal() {
    this._releaseFocusTrap(document.getElementById('settings-modal'));
    this._overlay.classList.remove('open');
  }

  _openToneModal() {
    this._toneOverlay.classList.add('open');
    // Cargar valores actuales en los sliders
    TONE_DIMS.forEach(d => {
      const slider = document.getElementById(`tone-${d.id}`);
      const valEl  = document.getElementById(`tone-val-${d.id}`);
      if (!slider) return;
      const v = this._toneProfile[d.id] ?? 50;
      slider.value = v;
      slider.style.setProperty('--pct', v / 100);
      if (valEl) valEl.textContent = v;
    });
    this._trapFocus(document.getElementById('tone-modal'));
  }

  _closeToneModal() {
    this._releaseFocusTrap(document.getElementById('tone-modal'));
    this._toneOverlay.classList.remove('open');
  }

  _openSkinModal() {
    this._tempSkin = { ...this._skinProfile };
    this._skinOverlay.classList.add('open');
    this._updateSkinSelection();
    this._trapFocus(document.getElementById('skin-modal'));
  }

  _closeSkinModal(save) {
    this._releaseFocusTrap(document.getElementById('skin-modal'));
    if (save) {
      this._saveSkin({ ...this._tempSkin });
    } else {
      // Revert preview to saved skin
      this._applySkinToDOM(this._skinProfile);
    }
    this._tempSkin = null;
    this._skinOverlay.classList.remove('open');
  }

  _updateSkinSelection() {
    if (!this._tempSkin) return;
    ['ojo', 'ceja', 'boca'].forEach(cat => {
      document.querySelectorAll(`[data-category="${cat}"]`).forEach(el => {
        el.classList.toggle('selected', el.dataset.value === this._tempSkin[cat]);
      });
    });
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

    // Abrir modal de perfiles desde menú
    document.getElementById('menu-profiles').addEventListener('click', () => {
      this._closeMenu();
      this._openProfilesModal();
    });

    // Cerrar modal de perfiles
    document.getElementById('profiles-close').addEventListener('click', () => this._closeProfilesModal());
    this._profilesOverlay.addEventListener('click', (e) => {
      if (e.target === this._profilesOverlay) this._closeProfilesModal();
    });

    // Crear perfil
    document.getElementById('profile-create-btn').addEventListener('click', async () => {
      const input = document.getElementById('profile-name-input');
      const name  = input.value.trim();
      if (!name) { input.focus(); return; }
      const id = await BidiDB.create(name);
      await this._selectProfile(id);
      input.value = '';
      await this._renderProfilesList();
    });
    document.getElementById('profile-name-input').addEventListener('keydown', async (e) => {
      if (e.key === 'Enter') document.getElementById('profile-create-btn').click();
    });

    // Seleccionar / eliminar perfil (delegación)
    document.getElementById('profiles-list').addEventListener('click', async (e) => {
      const selBtn = e.target.closest('.profile-select-btn');
      const delBtn = e.target.closest('.profile-delete-btn');
      if (selBtn) {
        await this._selectProfile(parseInt(selBtn.dataset.id));
      } else if (delBtn) {
        const id = parseInt(delBtn.dataset.id);
        if (id === this._activeUserId) {
          this._activeUserId = null;
          localStorage.removeItem(ACTIVE_USER_KEY);
          document.getElementById('menu-profile-label').textContent = 'Gestionar perfiles';
        }
        await BidiDB.delete(id);
        await this._renderProfilesList();
      }
    });

    // Abrir modal tono desde menú
    document.getElementById('menu-tone').addEventListener('click', () => {
      this._closeMenu();
      this._openToneModal();
    });

    // Cerrar modal de tono
    document.getElementById('tone-close').addEventListener('click', () => this._closeToneModal());
    this._toneOverlay.addEventListener('click', (e) => {
      if (e.target === this._toneOverlay) this._closeToneModal();
    });

    // Sliders de tono: actualizar valor en tiempo real
    TONE_DIMS.forEach(d => {
      const slider = document.getElementById(`tone-${d.id}`);
      const valEl  = document.getElementById(`tone-val-${d.id}`);
      if (!slider) return;
      slider.addEventListener('input', () => {
        const v = Number(slider.value);
        slider.style.setProperty('--pct', v / 100);
        if (valEl) valEl.textContent = v;
      });
    });

    // Guardar perfil de tono
    document.getElementById('tone-save').addEventListener('click', () => {
      const profile = {};
      TONE_DIMS.forEach(d => {
        const slider = document.getElementById(`tone-${d.id}`);
        profile[d.id] = slider ? Number(slider.value) : 50;
      });
      this._saveTone(profile);
      this._closeToneModal();
    });

    // Restablecer sliders al centro
    document.getElementById('tone-reset').addEventListener('click', () => {
      TONE_DIMS.forEach(d => {
        const slider = document.getElementById(`tone-${d.id}`);
        const valEl  = document.getElementById(`tone-val-${d.id}`);
        if (!slider) return;
        slider.value = 50;
        slider.style.setProperty('--pct', 0.5);
        if (valEl) valEl.textContent = 50;
      });
    });

    // ── Skin (Apariencia) ───────────────────────────────────────────
    document.getElementById('menu-skin').addEventListener('click', () => {
      this._closeMenu();
      this._openSkinModal();
    });

    document.getElementById('skin-close').addEventListener('click', () => this._closeSkinModal(false));
    this._skinOverlay.addEventListener('click', (e) => {
      if (e.target === this._skinOverlay) this._closeSkinModal(false);
    });

    // Clic en una opción de skin → previsualizar
    this._skinOverlay.addEventListener('click', (e) => {
      const opt = e.target.closest('.skin-option');
      if (!opt) return;
      const cat = opt.dataset.category;
      const val = opt.dataset.value;
      this._tempSkin = { ...this._tempSkin, [cat]: val };
      this._applySkinToDOM(this._tempSkin);
      this._updateSkinSelection();
    });

    document.getElementById('skin-save').addEventListener('click', () => this._closeSkinModal(true));
    document.getElementById('skin-cancel').addEventListener('click', () => this._closeSkinModal(false));

    // ── Habilidades ─────────────────────────────────────────────
    document.getElementById('menu-functions').addEventListener('click', () => {
      this._closeMenu();
      this._openFnModal();
    });

    document.getElementById('fn-close').addEventListener('click', () => this._closeFnModal());
    this._fnOverlay.addEventListener('click', (e) => {
      if (e.target === this._fnOverlay) this._closeFnModal();
    });

    // ── Idioma ───────────────────────────────────────────────────
    document.getElementById('menu-language').addEventListener('click', () => {
      this._closeMenu();
      this._openLangModal();
    });
    document.getElementById('lang-close').addEventListener('click', () => this._closeLangModal());
    this._langOverlay.addEventListener('click', (e) => {
      if (e.target === this._langOverlay) this._closeLangModal();
    });
    document.getElementById('lang-grid').addEventListener('click', (e) => {
      const opt = e.target.closest('.lang-option');
      if (!opt) return;
      const code = opt.dataset.code;
      this._saveLang(code);
      document.querySelectorAll('.lang-option').forEach(el => el.classList.remove('active'));
      opt.classList.add('active');
      const badge = document.getElementById('menu-lang-badge');
      if (badge) badge.textContent = code.toUpperCase();
      setTimeout(() => this._closeLangModal(), 300);
    });

    // Toggle de habilidad (delegación de eventos)
    document.getElementById('fn-list').addEventListener('change', (e) => {
      const toggle = e.target.closest('.sk-toggle');
      if (!toggle) return;
      const fnId = toggle.dataset.id;
      const fm   = window.__bidiSkillManager;
      if (!fm) return;

      if (toggle.checked) {
        fm.enable(fnId);
        // Si la función tiene configSchema con campos requeridos y aún no está configurada → abrir panel
        const fn = fm.getCatalog().find(f => f.id === fnId);
        const hasRequired = Object.values(fn?.configSchema || {}).some(s => s.required);
        if (hasRequired && !fm.hasConfig(fnId)) {
          this._openFnConfigPanel(fnId);
        }
      } else {
        fm.disable(fnId);
        this._closeFnConfigPanel(fnId);
      }
      this._updateFnBadge();
    });

    // Botones de engranaje y guardar config (delegación)
    document.getElementById('fn-list').addEventListener('click', async (e) => {
      const gear = e.target.closest('.fn-gear-btn');
      if (gear) { this._toggleFnConfigPanel(gear.dataset.skId); return; }

      const saveBtn = e.target.closest('.sk-config-save');
      if (saveBtn) { await this._saveFnConfig(saveBtn.dataset.skId); }
    });

    // Guardar
    document.getElementById('settings-save').addEventListener('click', () => this._handleSave());

    // Enter en token
    document.getElementById('token-input').addEventListener('keydown', (e) => {
      if (e.key === 'Enter') this._handleSave();
    });

    // ── Accesibilidad: Escape cierra el modal abierto ───────────
    document.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      if (this._overlay.classList.contains('open'))         { this._closeModal(); return; }
      if (this._toneOverlay.classList.contains('open'))     { this._closeToneModal(); return; }
      if (this._skinOverlay.classList.contains('open'))     { this._closeSkinModal(false); return; }
      if (this._profilesOverlay.classList.contains('open')) { this._closeProfilesModal(); return; }
      if (this._fnOverlay.classList.contains('open'))       { this._closeFnModal(); return; }
      if (this._langOverlay.classList.contains('open'))     { this._closeLangModal(); return; }
    });
  }

  // ── Focus trap ────────────────────────────────────────────────
  _trapFocus(modalEl) {
    const focusable = Array.from(modalEl.querySelectorAll(
      'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
    ));
    if (!focusable.length) return;
    const first = focusable[0];
    const last  = focusable[focusable.length - 1];
    const handler = (e) => {
      if (e.key !== 'Tab') return;
      if (e.shiftKey) {
        if (document.activeElement === first) { e.preventDefault(); last.focus(); }
      } else {
        if (document.activeElement === last) { e.preventDefault(); first.focus(); }
      }
    };
    modalEl._focusTrapHandler = handler;
    modalEl.addEventListener('keydown', handler);
    first.focus();
  }

  _releaseFocusTrap(modalEl) {
    if (modalEl._focusTrapHandler) {
      modalEl.removeEventListener('keydown', modalEl._focusTrapHandler);
      delete modalEl._focusTrapHandler;
    }
  }

  // ── Idioma ───────────────────────────────────────────────────

  _openLangModal() {
    this._langOverlay.classList.add('open');
    this._trapFocus(document.getElementById('lang-modal'));
  }

  _closeLangModal() {
    this._releaseFocusTrap(document.getElementById('lang-modal'));
    this._langOverlay.classList.remove('open');
  }

  // ── Habilidades ───────────────────────────────────────────────

  _openFnModal() {
    this._fnOverlay.classList.add('open');
    this._renderFnList();
    this._trapFocus(document.getElementById('fn-modal'));
  }

  _closeFnModal() {
    this._releaseFocusTrap(document.getElementById('fn-modal'));
    this._fnOverlay.classList.remove('open');
  }

  _renderFnList() {
    const container = document.getElementById('fn-list');
    if (!container) return;

    const fm = window.__bidiSkillManager;
    if (!fm) {
      container.innerHTML = '<div class="fn-loading">Módulo de habilidades no disponible.</div>';
      return;
    }

    const fns = fm.getCatalog();
    if (fns.length === 0) {
      container.innerHTML = '<div class="fn-loading">No hay habilidades disponibles o el servidor no está listo.</div>';
      fm.fetchCatalog('http://localhost:3000').then(loaded => {
        if (loaded.length > 0) this._renderFnList();
      });
      return;
    }

    container.innerHTML = fns.map(fn => {
      const checked     = fm.isEnabled(fn.id) ? 'checked' : '';
      const hasSchema   = Object.keys(fn.configSchema || {}).length > 0;
      const isConfigured = fm.hasConfig(fn.id);
      const savedConfig = fm.getConfig(fn.id) || {};

      return `
      <div class="sk-card" data-sk-id="${fn.id}">
        <div class="sk-card-row">
          <div class="sk-card-info">
            <div class="sk-card-header">
              <span class="fn-icon">${fn.icon}</span>
              <span class="fn-name">${fn.displayName}</span>
              ${isConfigured ? '<span class="sk-configured-badge">✓ Configurado</span>' : ''}
              ${fn.paramList !== 'ninguno' ? `
              <span class="sk-info-btn" tabindex="0" role="button" aria-label="Ver parámetros de ${fn.displayName}">ℹ
                <span class="sk-info-tooltip"><strong>Parámetros:</strong><br>${fn.paramList.replace(/,\s*/g, '<br>')}</span>
              </span>` : ''}
            </div>
            <p class="fn-desc">${fn.description}</p>
          </div>
          <div class="sk-card-actions">
            ${hasSchema ? `<button class="fn-gear-btn" data-sk-id="${fn.id}" title="Configurar habilidad">⚙️</button>` : ''}
            <label class="fn-switch" title="${fm.isEnabled(fn.id) ? 'Deshabilitar' : 'Habilitar'}" aria-label="${fn.displayName}: ${fm.isEnabled(fn.id) ? 'habilitada' : 'deshabilitada'}">
              <input type="checkbox" class="sk-toggle" data-id="${fn.id}" ${checked} aria-label="Activar ${fn.displayName}" />
              <span class="fn-slider"></span>
            </label>
          </div>
        </div>
        ${hasSchema ? `
        <div class="sk-config-panel" id="sk-cfg-${fn.id}">
          <div class="sk-config-fields">${this._renderConfigFields(fn, savedConfig)}</div>
          <div class="sk-config-actions">
            <p class="sk-config-status"></p>
            <button class="sk-config-save" data-sk-id="${fn.id}">💾 Guardar configuración</button>
          </div>
        </div>` : ''}
      </div>`;
    }).join('');

    this._updateFnBadge();
  }

  /** Genera los campos de un configSchema como HTML */
  _renderConfigFields(fn, savedConfig = {}) {
    const schema = fn.configSchema || {};
    const entries = Object.entries(schema);
    if (entries.length === 0) return '<p class="fn-no-config">Esta habilidad no requiere configuración adicional.</p>';

    return entries.map(([key, field]) => {
      const val = savedConfig[key] ?? field.default ?? '';
      const inputId = `fn-cfg-${fn.id}-${key}`;

      if (field.type === 'boolean') {
        return `
        <div class="sk-config-field sk-config-bool-field">
          <label class="sk-config-bool-label">
            <input type="checkbox" id="${inputId}" data-key="${key}" ${val ? 'checked' : ''} />
            <span>${field.label}</span>
          </label>
        </div>`;
      }

      if (field.type === 'select') {
        const opts = (field.options || []).map(o =>
          `<option value="${o.value}" ${o.value === val ? 'selected' : ''}>${o.label}</option>`
        ).join('');
        return `
        <div class="sk-config-field">
          <label class="sk-config-label" for="${inputId}">${field.label}${field.required ? ' <span class="sk-required">*</span>' : ''}</label>
          <select id="${inputId}" data-key="${key}" class="sk-config-input">${opts}</select>
        </div>`;
      }

      const inputType = field.type === 'password' ? 'password' : field.type === 'number' ? 'number' : 'text';
      const displayVal = field.type === 'password' ? '' : (val || '');
      const placeholder = field.type === 'password' && val
        ? '••••••• (guardado)'
        : (field.placeholder || field.default || '');

      return `
      <div class="sk-config-field">
        <label class="sk-config-label" for="${inputId}">${field.label}${field.required ? ' <span class="sk-required">*</span>' : ''}</label>
        <input type="${inputType}" id="${inputId}" data-key="${key}"
               class="sk-config-input" value="${displayVal}"
               placeholder="${placeholder}" />
      </div>`;
    }).join('');
  }

  _openFnConfigPanel(fnId) {
    const panel = document.getElementById(`sk-cfg-${fnId}`);
    if (panel) panel.classList.add('open');
  }

  _closeFnConfigPanel(fnId) {
    const panel = document.getElementById(`sk-cfg-${fnId}`);
    if (panel) panel.classList.remove('open');
  }

  _toggleFnConfigPanel(fnId) {
    const panel = document.getElementById(`sk-cfg-${fnId}`);
    if (panel) panel.classList.toggle('open');
  }

  async _saveFnConfig(fnId) {
    const panel = document.getElementById(`sk-cfg-${fnId}`);
    if (!panel) return;

    const fm = window.__bidiSkillManager;
    if (!fm) return;

    const fn     = fm.getCatalog().find(f => f.id === fnId);
    const schema = fn?.configSchema || {};
    const config = {};

    panel.querySelectorAll('[data-key]').forEach(el => {
      const key = el.dataset.key;
      if (el.type === 'checkbox') config[key] = el.checked;
      else if (el.type === 'number') config[key] = parseFloat(el.value) || 0;
      else config[key] = el.value.trim();
    });

    // Para campos password vacíos: conservar el valor guardado anterior
    const prevConfig = fm.getConfig(fnId) || {};
    Object.entries(schema).forEach(([key, field]) => {
      if (field.type === 'password' && config[key] === '' && prevConfig[key]) {
        config[key] = prevConfig[key];
      }
    });

    // Validar campos requeridos (frontend) — mostrar inline, no alert()
    const missing = Object.entries(schema)
      .filter(([k, s]) => s.required && !config[k])
      .map(([, s]) => s.label);

    // Validar contra el backend
    const saveBtn    = panel.closest('.sk-card')?.querySelector('.sk-config-save');
    const statusEl   = panel.querySelector('.sk-config-status') || this._createStatusEl(panel);
    const origText   = saveBtn?.textContent;

    if (missing.length > 0) {
      statusEl.textContent = `Campos requeridos: ${missing.join(', ')}`;
      statusEl.className   = 'sk-config-status sk-config-status--error';
      return;
    }

    if (saveBtn) { saveBtn.disabled = true; saveBtn.textContent = 'Validando…'; }
    statusEl.textContent = '';
    statusEl.className   = 'sk-config-status';

    try {
      const resp   = await fetch(`/habilidades/${fnId}/validate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(config),
      });
      const result = await resp.json();

      if (!result.ok) {
        statusEl.textContent = result.message || 'Error de validación.';
        statusEl.classList.add('sk-config-status--error');
        if (saveBtn) { saveBtn.disabled = false; saveBtn.textContent = origText; }
        return;
      }

      statusEl.textContent = result.message || '✅ Configuración válida.';
      statusEl.classList.add('sk-config-status--ok');
    } catch (err) {
      statusEl.textContent = `No se pudo validar: ${err.message}`;
      statusEl.classList.add('sk-config-status--error');
      if (saveBtn) { saveBtn.disabled = false; saveBtn.textContent = origText; }
      return;
    }

    await fm.saveConfig(fnId, config);
    if (saveBtn) { saveBtn.disabled = false; saveBtn.textContent = origText; }
    setTimeout(() => {
      this._closeFnConfigPanel(fnId);
      this._renderFnList();
    }, 800);
  }

  /** Obtiene o crea el elemento de estado de validación dentro del panel */
  _createStatusEl(panel) {
    let el = panel.querySelector('.sk-config-status');
    if (el) return el;
    el = document.createElement('p');
    el.className = 'sk-config-status';
    const saveBtn = panel.querySelector('.sk-config-save');
    if (saveBtn) saveBtn.before(el);
    else panel.appendChild(el);
    return el;
  }

  _updateFnBadge() {
    const badge = document.getElementById('menu-fn-badge');
    if (!badge) return;
    const fm = window.__bidiSkillManager;
    if (!fm) { badge.style.display = 'none'; return; }
    const count = fm.getEnabledIds().length;
    if (count > 0) {
      badge.textContent = count;
      badge.style.display = '';
    } else {
      badge.style.display = 'none';
    }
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
