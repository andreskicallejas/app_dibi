/**
 * BuscarEnWeb.js
 * Herramienta para buscar información en la web usando DuckDuckGo Instant Answers API.
 * No requiere API key.
 */

const BidiSkill = require('../BidiSkill');
const axios = require('axios');

class BuscarEnWeb extends BidiSkill {
  static id          = 'web_search';
  static displayName = 'Buscar en web';
  static description = 'Busca información actualizada en internet sobre un tema o pregunta.';
  static icon        = '🔍';

  static params = {
    query: { description: 'Término o pregunta a buscar', required: true, example: '¿Cuál es la capital de Francia?' },
  };

  async execute({ query } = {}) {
    if (!query) {
      return { success: false, message: 'Se necesita un término de búsqueda.' };
    }

    try {
      const { data } = await axios.get('https://api.duckduckgo.com/', {
        params: { q: query, format: 'json', no_html: 1, skip_disambig: 1 },
        timeout: 5000,
      });

      const abstract = data.AbstractText || data.Answer || data.Definition || '';
      const source   = data.AbstractSource || data.AnswerSource || '';

      if (!abstract) {
        return {
          success: true,
          message: `No encontré un resumen directo sobre "${query}". Te recomiendo buscarlo en un navegador para obtener resultados más completos.`,
        };
      }

      return {
        success: true,
        message: `${abstract}${source ? ` (Fuente: ${source})` : ''}`,
        data: { abstract, source },
      };
    } catch (err) {
      return { success: false, message: `No pude conectarme a internet ahora mismo.` };
    }
  }
}

module.exports = BuscarEnWeb;
