/**
 * BidiSkill.js
 * Clase base abstracta para todas las habilidades de BIDI.
 *
 * Cada habilidad debe extender esta clase y definir sus propiedades estáticas.
 * El registry las descubre automáticamente al cargarse.
 */
class BidiSkill {
  /** Identificador único (snake_case). Usado para invocar la habilidad. */
  static id = 'base_skill';

  /** Nombre legible para mostrar en la UI */
  static displayName = 'Habilidad base';

  /** Descripción de qué hace la habilidad (usada en el system prompt) */
  static description = 'Habilidad base no implementada.';

  /** Emoji/icono para la UI */
  static icon = '⚙️';

  /**
   * Esquema de parámetros que el LLM debe completar.
   * Cada clave: { description: string, required: boolean, example?: string }
   */
  static params = {};

  /**
   * Esquema de configuración visible al usuario en el panel de Habilidades.
   * Cada clave: { label, type: 'text'|'password'|'number'|'select'|'boolean',
   *              options?: [{value,label}], placeholder?, default?, required? }
   */
  static configSchema = {};

  /**
   * Ejecuta la habilidad con los parámetros dados.
   * @param {Object} params - Parámetros extraídos por el LLM
   * @returns {Promise<{ success: boolean, message: string, data?: any }>}
   */
  async execute(params) {
    throw new Error(`execute() no implementado en ${this.constructor.id}`);
  }

  /**
   * Valida que la configuración dada permite conectar/usar la habilidad.
   * Cada subclase debe sobreescribir este método.
   * @param {Object} config
   * @returns {Promise<{ ok: boolean, message: string }>}
   */
  async validate(config) {
    return { ok: true, message: 'Configuración aceptada.' };
  }

  /** Retorna el descriptor JSON para el system prompt */
  static toDescriptor() {
    const paramList = Object.entries(this.params)
      .map(([k, v]) => `${k} (${v.required ? 'requerido' : 'opcional'}): ${v.description}`)
      .join(', ');

    return {
      id:          this.id,
      displayName: this.displayName,
      description: this.description,
      icon:        this.icon,
      params:      this.params,
      paramList:   paramList || 'ninguno',
      configSchema: this.configSchema || {},
    };
  }
}

module.exports = BidiSkill;
