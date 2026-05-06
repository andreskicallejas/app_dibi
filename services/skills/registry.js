/**
 * registry.js
 * Registro central de habilidades de BIDI.
 *
 * Para agregar una nueva habilidad:
 *   1. Crea su clase en catalog/MiHabilidad.js extendiendo BidiSkill
 *   2. Impórtala aquí y agrégala al array CATALOG
 */

const EnviarRecordatorio = require('./catalog/EnviarRecordatorio');

// Habilidades v2
const CorreoElectronico  = require('./catalog/CorreoElectronico');
const AgendarCita        = require('./catalog/AgendarCita');
const BuscarWeb          = require('./catalog/BuscarWeb');
const PracticaIdiomas    = require('./catalog/PracticaIdiomas');
const ResumenMeet        = require('./catalog/ResumenMeet');

/** Lista de todas las clases de habilidad registradas */
const CATALOG = [
  CorreoElectronico,   // 📧 Correo: compose/send/read/summarize
  AgendarCita,         // 🗓️ Calendario: schedule/reschedule/delete/list
  BuscarWeb,           // 🔍 Búsqueda web: DuckDuckGo
  PracticaIdiomas,     // 🌍 Idiomas: turismo/laboral/social/dia_a_dia
  ResumenMeet,         // 🎙️ Reuniones: start/stop/transcribe/find/summarize/analyze/list
  EnviarRecordatorio,  // ⏰ Recordatorios simples (legacy)
];

const registry = {
  /**
   * Devuelve todas las habilidades como descriptores JSON (para la UI y el system prompt).
   */
  getAll() {
    return CATALOG.map(Sk => Sk.toDescriptor());
  },

  /**
   * Devuelve el descriptor de una habilidad por ID.
   */
  getDescriptor(id) {
    const Sk = CATALOG.find(S => S.id === id);
    return Sk ? Sk.toDescriptor() : null;
  },

  /**
   * Ejecuta una habilidad por ID con los parámetros dados.
   * @returns {Promise<{ success: boolean, message: string, data?: any }>}
   */
  async execute(id, params = {}) {
    const Sk = CATALOG.find(S => S.id === id);
    if (!Sk) {
      return { success: false, message: `Habilidad "${id}" no encontrada.` };
    }
    const instance = new Sk();
    return instance.execute(params);
  },

  /**
   * Valida la configuración de una habilidad por ID.
   * @returns {Promise<{ ok: boolean, message: string }>}
   */
  async validate(id, config = {}) {
    const Sk = CATALOG.find(S => S.id === id);
    if (!Sk) {
      return { ok: false, message: `Habilidad "${id}" no encontrada.` };
    }
    const instance = new Sk();
    return instance.validate(config);
  },
};

module.exports = registry;
