/**
 * db.js
 * Base de datos local de perfiles de usuario (IndexedDB).
 * - Tokens encriptados con AES-GCM (Web Crypto API)
 * - initDB() crea el perfil "General" por defecto si la DB está vacía
 */

const DB_NAME    = 'bidi_db';
const DB_VERSION = 3;        // bumped: store renombrado a skill_configs
const STORE      = 'profiles';
const SKILL_STORE = 'skill_configs';
const CRYPTO_KEY = 'bidi_crypto_key';

const DEFAULT_TONE = {
  emocion: 50, formalidad: 50, sarcasmo: 50,
  humor: 50, empatia: 50, creatividad: 50, enojo: 50,
};

const DEFAULT_SKIN = {
  ojo: 'kawaii',
  ceja: 'arco',
  boca: 'curva',
};

// ── Crypto helpers ─────────────────────────────────────────────

async function getKey() {
  const stored = localStorage.getItem(CRYPTO_KEY);
  if (stored) {
    const raw = Uint8Array.from(atob(stored), c => c.charCodeAt(0));
    return crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
  }
  const key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt']);
  const raw = await crypto.subtle.exportKey('raw', key);
  localStorage.setItem(CRYPTO_KEY, btoa(String.fromCharCode(...new Uint8Array(raw))));
  return key;
}

async function encrypt(text) {
  if (!text) return null;
  const key = await getKey();
  const iv  = crypto.getRandomValues(new Uint8Array(12));
  const enc = new TextEncoder();
  const buf = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, enc.encode(text));
  return {
    iv:   btoa(String.fromCharCode(...iv)),
    data: btoa(String.fromCharCode(...new Uint8Array(buf))),
  };
}

async function decrypt(cipherObj) {
  if (!cipherObj?.iv || !cipherObj?.data) return null;
  try {
    const key  = await getKey();
    const iv   = Uint8Array.from(atob(cipherObj.iv),   c => c.charCodeAt(0));
    const data = Uint8Array.from(atob(cipherObj.data),  c => c.charCodeAt(0));
    const buf  = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, data);
    return new TextDecoder().decode(buf);
  } catch {
    return null;
  }
}

// ── IndexedDB ──────────────────────────────────────────────────

function openDB() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);

    req.onupgradeneeded = (e) => {
      const db = e.target.result;
      if (!db.objectStoreNames.contains(STORE)) {
        const store = db.createObjectStore(STORE, { keyPath: 'id', autoIncrement: true });
        store.createIndex('name', 'name', { unique: false });
      }
      if (!db.objectStoreNames.contains(SKILL_STORE)) {
        db.createObjectStore(SKILL_STORE, { keyPath: 'skillId' });
      }
    };

    req.onsuccess = () => resolve(req.result);
    req.onerror   = () => reject(req.error);
  });
}

// ── Public API ─────────────────────────────────────────────────

export const BidiDB = {
  /**
   * Inicializa la DB. Si no hay perfiles, crea el perfil "General" por defecto.
   * Retorna el perfil activo (o el "General" recién creado).
   */
  async initDB() {
    const profiles = await this.getAll();
    if (profiles.length === 0) {
      const id = await this._insert({
        name:        'General',
        llmConfig:   null,
        toneProfile: { ...DEFAULT_TONE },
        skinProfile: { ...DEFAULT_SKIN },
        createdAt:   Date.now(),
        lastUsed:    Date.now(),
        isDefault:   true,
      });
      return await this.get(id);
    }
    return null;
  },

  /** Retorna todos los perfiles ordenados por lastUsed desc.
   *  El token se devuelve desencriptado para uso interno. */
  async getAll() {
    const db    = await openDB();
    const store = db.transaction(STORE, 'readonly').objectStore(STORE);
    return new Promise((resolve, reject) => {
      const req = store.getAll();
      req.onsuccess = async () => {
        const rows = (req.result || [])
          .sort((a, b) => (b.lastUsed || 0) - (a.lastUsed || 0));
        // Desencriptar tokens para listado
        const profiles = await Promise.all(rows.map(p => this._decryptProfile(p)));
        resolve(profiles);
      };
      req.onerror = () => reject(req.error);
    });
  },

  /** Retorna un perfil por id con token desencriptado */
  async get(id) {
    const db    = await openDB();
    const store = db.transaction(STORE, 'readonly').objectStore(STORE);
    return new Promise((resolve, reject) => {
      const req = store.get(id);
      req.onsuccess = async () => {
        if (!req.result) { resolve(null); return; }
        resolve(await this._decryptProfile(req.result));
      };
      req.onerror = () => reject(req.error);
    });
  },

  /** Crea un nuevo perfil (encripta el token si viene llmConfig). */
  async create(name) {
    return this._insert({
      name,
      llmConfig:   null,
      toneProfile: { ...DEFAULT_TONE },
      skinProfile: { ...DEFAULT_SKIN },
      createdAt:   Date.now(),
      lastUsed:    Date.now(),
    });
  },

  /** Actualiza campos. Encripta el token si se actualiza llmConfig. */
  async update(id, changes) {
    const db    = await openDB();
    const tx    = db.transaction(STORE, 'readwrite');
    const store = tx.objectStore(STORE);
    return new Promise((resolve, reject) => {
      const getReq = store.get(id);
      getReq.onsuccess = async () => {
        let incoming = { ...changes };
        if (incoming.llmConfig?.token && typeof incoming.llmConfig.token === 'string') {
          incoming.llmConfig = {
            ...incoming.llmConfig,
            token: await encrypt(incoming.llmConfig.token),
          };
        }
        const profile = { ...getReq.result, ...incoming, lastUsed: Date.now() };
        const putReq  = store.put(profile);
        putReq.onsuccess = async () => resolve(await this._decryptProfile(profile));
        putReq.onerror   = () => reject(putReq.error);
      };
      getReq.onerror = () => reject(getReq.error);
    });
  },

  /** Elimina un perfil */
  async delete(id) {
    const db    = await openDB();
    const store = db.transaction(STORE, 'readwrite').objectStore(STORE);
    return new Promise((resolve, reject) => {
      const req = store.delete(id);
      req.onsuccess = () => resolve();
      req.onerror   = () => reject(req.error);
    });
  },

  // ── Internos ─────────────────────────────────────────────────

  async _insert(profileData) {
    let data = { ...profileData };
    if (data.llmConfig?.token && typeof data.llmConfig.token === 'string') {
      data.llmConfig = {
        ...data.llmConfig,
        token: await encrypt(data.llmConfig.token),
      };
    }
    const db    = await openDB();
    const store = db.transaction(STORE, 'readwrite').objectStore(STORE);
    return new Promise((resolve, reject) => {
      const req = store.add(data);
      req.onsuccess = () => resolve(req.result);
      req.onerror   = () => reject(req.error);
    });
  },

  async _decryptProfile(p) {
    if (!p) return null;
    const profile = { ...p };
    if (profile.llmConfig?.token && typeof profile.llmConfig.token === 'object') {
      const plain = await decrypt(profile.llmConfig.token);
      profile.llmConfig = { ...profile.llmConfig, token: plain };
    }
    // Migration: ensure toneProfile and skinProfile exist
    if (!profile.toneProfile) profile.toneProfile = { ...DEFAULT_TONE };
    if (!profile.skinProfile) profile.skinProfile = { ...DEFAULT_SKIN };
    return profile;
  },
};

// ── Configuraciones de habilidades ─────────────────────────────
// Store: skill_configs  |  keyPath: skillId
// Registro: { skillId, config, sensitiveKeys, savedAt }
// Los campos listados en sensitiveKeys se almacenan cifrados (AES-GCM).

export const BidiSkillConfigs = {
  async getAll() {
    const db    = await openDB();
    const store = db.transaction(SKILL_STORE, 'readonly').objectStore(SKILL_STORE);
    const rows  = await new Promise((resolve, reject) => {
      const req = store.getAll();
      req.onsuccess = () => resolve(req.result || []);
      req.onerror   = () => reject(req.error);
    });
    return Promise.all(rows.map(r => this._decryptRecord(r)));
  },

  async get(skillId) {
    const db    = await openDB();
    const store = db.transaction(SKILL_STORE, 'readonly').objectStore(SKILL_STORE);
    const row   = await new Promise((resolve, reject) => {
      const req = store.get(skillId);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror   = () => reject(req.error);
    });
    return this._decryptRecord(row);
  },

  /** Guarda la configuración cifrando los campos sensibles */
  async save(skillId, config, sensitiveKeys = []) {
    const encryptedConfig = { ...config };
    for (const key of sensitiveKeys) {
      if (encryptedConfig[key]) {
        encryptedConfig[key] = await encrypt(String(encryptedConfig[key]));
      }
    }
    const db    = await openDB();
    const store = db.transaction(SKILL_STORE, 'readwrite').objectStore(SKILL_STORE);
    return new Promise((resolve, reject) => {
      const req = store.put({ skillId, config: encryptedConfig, sensitiveKeys, savedAt: Date.now() });
      req.onsuccess = () => resolve();
      req.onerror   = () => reject(req.error);
    });
  },

  async remove(skillId) {
    const db    = await openDB();
    const store = db.transaction(SKILL_STORE, 'readwrite').objectStore(SKILL_STORE);
    return new Promise((resolve, reject) => {
      const req = store.delete(skillId);
      req.onsuccess = () => resolve();
      req.onerror   = () => reject(req.error);
    });
  },

  /** Desencripta los campos sensibles de un registro */
  async _decryptRecord(row) {
    if (!row) return null;
    const { skillId, config, sensitiveKeys = [], savedAt } = row;
    const decryptedConfig = { ...config };
    for (const key of sensitiveKeys) {
      if (decryptedConfig[key] && typeof decryptedConfig[key] === 'object') {
        decryptedConfig[key] = await decrypt(decryptedConfig[key]) ?? '';
      }
    }
    return { skillId, config: decryptedConfig, sensitiveKeys, savedAt };
  },
};
