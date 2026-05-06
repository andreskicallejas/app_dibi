/**
 * skills-manager.js
 * Gestiona el estado habilitado/deshabilitado de las habilidades de BIDI
 * y la configuración persistente de cada habilidad (IndexedDB).
 */

import { BidiSkillConfigs } from './db.js';

const STORAGE_KEY = 'bidi_enabled_skills';

export class SkillsManager extends EventTarget {
  constructor() {
    super();
    /** @type {Map<string, Object>} id → descriptor */
    this._catalog  = new Map();
    /** @type {Set<string>} IDs habilitados */
    this._enabled  = new Set(this._load());
    /** @type {Map<string, Object>} id → config object */
    this._configs  = new Map();
    this._fetched  = false;
  }

  /** Carga el catálogo desde el gateway, configs desde IndexedDB, sincroniza habilitadas por defecto */
  async fetchCatalog(gatewayUrl = 'http://localhost:3000') {
    try {
      // 1. Cargar configs guardadas desde IndexedDB
      await this._loadConfigsFromDB();

      // 2. Obtener catálogo del backend
      const res  = await fetch(`${gatewayUrl}/habilidades`);
      const data = await res.json();
      const fns  = data.functions || [];

      fns.forEach(fn => {
        this._catalog.set(fn.id, fn);
        // Si es primera vez que se ve esta habilidad → habilitarla por defecto
        if (!this._hasStoredState(fn.id)) {
          this._enabled.add(fn.id);
        }
      });

      this._save();
      this._fetched = true;
      this.dispatchEvent(new CustomEvent('catalog-loaded', { detail: { habilidades: fns } }));
      return fns;
    } catch {
      return [];
    }
  }

  /** Carga todas las configs guardadas en IndexedDB al iniciar */
  async _loadConfigsFromDB() {
    try {
      const rows = await BidiSkillConfigs.getAll();
      rows.forEach(row => {
        if (row.skillId && row.config) this._configs.set(row.skillId, row.config);
      });
    } catch (err) {
      console.warn('[HabilidadesManager] Error cargando configs:', err);
    }
  }

  /** Devuelve todos los descriptores del catálogo */
  getCatalog() {
    return [...this._catalog.values()];
  }

  /** Devuelve los IDs de habilidades habilitadas (para enviar al socket) */
  getEnabledIds() {
    return [...this._enabled];
  }

  /** Retorna true si la habilidad está habilitada */
  isEnabled(id) {
    return this._enabled.has(id);
  }

  /** Habilita una habilidad */
  enable(id) {
    this._enabled.add(id);
    this._save();
    this.dispatchEvent(new CustomEvent('change', { detail: { id, enabled: true } }));
  }

  /** Deshabilita una habilidad */
  disable(id) {
    this._enabled.delete(id);
    this._save();
    this.dispatchEvent(new CustomEvent('change', { detail: { id, enabled: false } }));
  }

  /** Toggle */
  toggle(id) {
    if (this.isEnabled(id)) this.disable(id);
    else this.enable(id);
  }

  // ── Config de habilidades ──────────────────────────────────────

  /** Retorna la config guardada para una habilidad (o null si no existe) */
  getConfig(id) {
    return this._configs.get(id) || null;
  }

  /**
   * Retorna true si la habilidad tiene configuración válida.
   * Para habilidades con campos requeridos en configSchema,
   * valida que esos campos estén rellenos.
   */
  hasConfig(id) {
    const config = this._configs.get(id);
    if (!config) return false;
    const fn = this._catalog.get(id);
    if (!fn?.configSchema) return true;
    const requiredKeys = Object.entries(fn.configSchema)
      .filter(([, s]) => s.required)
      .map(([k]) => k);
    return requiredKeys.every(k => config[k] != null && config[k] !== '');
  }

  /**
   * Guarda la config de una habilidad en memoria e IndexedDB.
   * Los campos con type='password' en el configSchema quedan cifrados.
   * @param {string}  id     - ID de la habilidad
   * @param {Object}  config - pares clave-valor de la configuración
   */
  async saveConfig(id, config) {
    this._configs.set(id, config);
    try {
      const descriptor    = this._catalog.get(id);
      const schema        = descriptor?.configSchema || {};
      const sensitiveKeys = Object.entries(schema)
        .filter(([, s]) => s.type === 'password')
        .map(([k]) => k);
      await BidiSkillConfigs.save(id, config, sensitiveKeys);
    } catch (err) {
      console.warn('[HabilidadesManager] Error guardando config:', err);
    }
    this.dispatchEvent(new CustomEvent('config-saved', { detail: { id, config } }));
  }

  /**
   * Retorna todas las configs de habilidades habilitadas
   * en formato { skillId: configObject } para enviar al socket.
   */
  getAllConfigs() {
    const result = {};
    for (const id of this._enabled) {
      const cfg = this._configs.get(id);
      if (cfg) result[id] = cfg;
    }
    return result;
  }

  // ── Internos ──────────────────────────────────────────────────

  _load() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) return JSON.parse(raw);
    } catch {}
    return null;
  }

  _hasStoredState(id) {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return false;
      const arr = JSON.parse(raw);
      return Array.isArray(arr);
    } catch {
      return false;
    }
  }

  _save() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify([...this._enabled]));
  }
}
