/**
 * BuscarWeb.js
 * Herramienta de búsqueda e información web.
 * Usa DuckDuckGo Instant Answers (sin API key).
 */

const BidiSkill = require('../BidiSkill');
const axios = require('axios');

class BuscarWeb extends BidiSkill {
  static id          = 'web_search';
  static displayName = 'Búsqueda web';
  static description = 'Busca información actualizada en internet usando DuckDuckGo. Consultas generales, noticias, definiciones y cálculos.';
  static icon        = '🔍';

  static params = {
    query:    { description: 'Pregunta o término a buscar',                                              required: true,  example: '¿Cuál es la capital de Japón?'    },
    type:     { description: 'Tipo de búsqueda: general | definition | calculation | news',              required: false, example: 'general'                          },
    language: { description: 'Idioma de resultados (es, en, fr, de…)',                                   required: false, example: 'es'                               },
  };

  static configSchema = {
    default_language: {
      label:   'Idioma por defecto de resultados',
      type:    'select',
      options: [
        { value: 'es', label: '🇪🇸 Español'  },
        { value: 'en', label: '🇬🇧 English'  },
        { value: 'fr', label: '🇫🇷 Français' },
        { value: 'de', label: '🇩🇪 Deutsch'  },
        { value: 'pt', label: '🇵🇹 Português'},
      ],
      default:  'es',
      required: false,
    },
  };

  async execute({ query, type = 'general', language = 'es' } = {}) {
    if (!query) {
      return { success: false, message: 'Necesito una consulta para buscar.' };
    }

    try {
      const kl  = language === 'es' ? 'es-es' : `${language}-${language}`;
      const url = `https://api.duckduckgo.com/?q=${encodeURIComponent(query)}&format=json&no_html=1&skip_disambig=1&kl=${kl}`;
      const { data } = await axios.get(url, {
        timeout: 8000,
        headers: { 'User-Agent': 'BIDI-Assistant/1.0' },
      });

      const results = [];

      if (data.Answer)       results.push(`✅ ${data.Answer}`);
      if (data.AbstractText) results.push(`📌 ${data.AbstractText}${data.AbstractSource ? `\nFuente: ${data.AbstractSource}` : ''}`);
      if (data.Definition)   results.push(`📖 ${data.Definition}${data.DefinitionSource ? ` (${data.DefinitionSource})` : ''}`);

      const topics = (data.RelatedTopics || [])
        .filter(t => t.Text)
        .slice(0, 4)
        .map(t => `• ${t.Text}`);
      if (topics.length) results.push(`Temas relacionados:\n${topics.join('\n')}`);

      if (results.length === 0) {
        results.push(
          `No encontré respuesta directa para "${query}".\nPuedes buscar más en: https://duckduckgo.com/?q=${encodeURIComponent(query)}`
        );
      }

      return {
        success: true,
        message: results.join('\n\n'),
        data: {
          query,
          answer:   data.Answer       || null,
          abstract: data.AbstractText || null,
          source:   data.AbstractURL  || null,
        },
      };
    } catch (err) {
      return { success: false, message: `Error al buscar "${query}": ${err.message}` };
    }
  }

  /** Valida la configuración haciendo una búsqueda de prueba */
  async validate(config = {}) {
    try {
      const lang = config.default_language || 'es';
      const kl   = lang === 'es' ? 'es-es' : `${lang}-${lang}`;
      const { data } = await axios.get(
        `https://api.duckduckgo.com/?q=test&format=json&no_html=1&kl=${kl}`,
        { timeout: 6000, headers: { 'User-Agent': 'BIDI-Assistant/1.0' } }
      );
      if (data) return { ok: true, message: `✅ DuckDuckGo accesible. Idioma configurado: ${lang}.` };
      return { ok: false, message: '❌ Sin respuesta de DuckDuckGo.' };
    } catch (err) {
      return { ok: false, message: `❌ No se pudo conectar a DuckDuckGo: ${err.message}` };
    }
  }
}

module.exports = BuscarWeb;
