/**
 * PracticaIdiomas.js
 * Herramienta de práctica y estudio de idiomas.
 *
 * Configuración en /data/language-config.json:
 *   target_language, native_language, level, practice_type
 *
 * Contextos: turismo | laboral | social | dia_a_dia
 * Niveles:   basico  | intermedio | avanzado
 */

const BidiSkill = require('../BidiSkill');
const fs   = require('fs');
const path = require('path');

const DATA_DIR    = process.env.DATA_DIR || '/data';
const CONFIG_FILE = path.join(DATA_DIR, 'language-config.json');

const DEFAULT_CONFIG = {
  target_language: 'inglés',
  native_language: 'español',
  level:           'intermedio',   // basico | intermedio | avanzado
  practice_type:   'social',       // turismo | laboral | social | dia_a_dia
};

const CONTEXT_LABELS = {
  turismo:   'turismo y viajes',
  laboral:   'entorno laboral y profesional',
  social:    'situaciones sociales cotidianas',
  dia_a_dia: 'vida diaria y rutinas',
};

class PracticaIdiomas extends BidiSkill {
  static id          = 'language_practice';
  static displayName = 'Práctica de idiomas';
  static description = 'Practica y estudia idiomas con contextos configurables: turismo, laboral, social y vida diaria.';
  static icon        = '🌍';

  static params = {
    action:   { description: 'Acción: start | exercise | translate | vocabulary | grammar',            required: true,  example: 'start'    },
    topic:    { description: 'Tema o situación específica para la sesión',                             required: false, example: 'pedir en un restaurante' },
    text:     { description: 'Texto a traducir o corregir',                                            required: false, example: 'How do I get to the museum?' },
    language: { description: 'Idioma a practicar (sobreescribe configuración)',                        required: false, example: 'francés'  },
    context:  { description: 'Contexto: turismo | laboral | social | dia_a_dia',                      required: false, example: 'turismo'  },
  };

  static configSchema = {
    target_language: {
      label:    'Idioma a practicar',
      type:     'select',
      options:  [
        { value: 'inglés',     label: '🇬🇧 Inglés'     },
        { value: 'francés',    label: '🇫🇷 Francés'    },
        { value: 'alemán',     label: '🇩🇪 Alemán'     },
        { value: 'italiano',   label: '🇮🇹 Italiano'   },
        { value: 'portugués',  label: '🇵🇹 Portugués'  },
        { value: 'chino',      label: '🇨🇳 Chino'      },
        { value: 'japonés',    label: '🇯🇵 Japonés'    },
        { value: 'coreano',    label: '🇰🇷 Coreano'    },
      ],
      default:  'inglés',
      required: true,
    },
    native_language: {
      label:    'Mi idioma nativo',
      type:     'select',
      options:  [
        { value: 'español',    label: '🇪🇸 Español'    },
        { value: 'inglés',     label: '🇬🇧 Inglés'     },
        { value: 'francés',    label: '🇫🇷 Francés'    },
        { value: 'portugués',  label: '🇵🇹 Portugués'  },
      ],
      default:  'español',
      required: false,
    },
    level: {
      label:    'Nivel',
      type:     'select',
      options:  [
        { value: 'basico',       label: '🌱 Básico'       },
        { value: 'intermedio',   label: '📚 Intermedio'   },
        { value: 'avanzado',     label: '🎓 Avanzado'     },
      ],
      default:  'intermedio',
      required: false,
    },
    practice_type: {
      label:    'Contexto de práctica',
      type:     'select',
      options:  [
        { value: 'turismo',   label: '✈️ Turismo y viajes'            },
        { value: 'laboral',   label: '💼 Entorno laboral'              },
        { value: 'social',    label: '🤝 Situaciones sociales'         },
        { value: 'dia_a_dia', label: '🏠 Vida diaria'                  },
      ],
      default:  'social',
      required: false,
    },
  };

  _loadConfig() {
    try {
      if (fs.existsSync(CONFIG_FILE)) {
        return { ...DEFAULT_CONFIG, ...JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8')) };
      }
    } catch {}
    if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(CONFIG_FILE, JSON.stringify(DEFAULT_CONFIG, null, 2), 'utf8');
    return { ...DEFAULT_CONFIG };
  }

  async execute({ action, topic, text, language, context } = {}) {
    const config   = this._loadConfig();
    const lang     = language || config.target_language;
    const ctx      = context  || config.practice_type;
    const ctxLabel = CONTEXT_LABELS[ctx] || ctx;
    const level    = config.level;
    const native   = config.native_language;

    switch (action) {
      case 'start':
        return {
          success: true,
          message:
            `🌍 Sesión iniciada — idioma: ${lang} | contexto: ${ctxLabel} | nivel: ${level}.\n\n` +
            `INSTRUCCIÓN PARA EL ASISTENTE: Activa el modo práctica de ${lang}. ` +
            `Responde en ${lang} con traducciones al ${native} cuando sea necesario. ` +
            `Corrige errores del usuario con amabilidad. ` +
            `Usa vocabulario y situaciones de ${ctxLabel}. Nivel: ${level}.` +
            (topic ? ` Tema de hoy: "${topic}".` : ''),
          data: { mode: 'language_practice', language: lang, context: ctx, level, topic },
        };

      case 'exercise':
        return {
          success: true,
          message:
            `💬 Ejercicio conversacional de ${lang}.\n\n` +
            `INSTRUCCIÓN: Crea un diálogo o ejercicio en ${lang} sobre ${ctxLabel}` +
            `${topic ? ` con tema "${topic}"` : ''}. ` +
            `Nivel: ${level}. Alterna ${native}/${lang} para explicar. Espera respuesta del usuario.`,
          data: { language: lang, context: ctx, topic },
        };

      case 'translate':
        return {
          success: true,
          message:
            `🔤 Traducción solicitada.\n\n` +
            `INSTRUCCIÓN: Traduce "${text || '(texto no especificado)'}" al ${lang}. ` +
            `Explica matices, usos alternativos y pronunciación si aplica. ` +
            `Contexto: ${ctxLabel}.`,
          data: { text, targetLanguage: lang },
        };

      case 'vocabulary':
        return {
          success: true,
          message:
            `📚 Vocabulario de ${lang} — ${ctxLabel}.\n\n` +
            `INSTRUCCIÓN: Presenta 5 palabras o frases clave en ${lang} para ${ctxLabel}` +
            `${topic ? ` sobre "${topic}"` : ''}. ` +
            `Para cada una: pronunciación, significado en ${native}, ejemplo de uso.`,
          data: { language: lang, context: ctx, topic },
        };

      case 'grammar':
        return {
          success: true,
          message:
            `📖 Gramática de ${lang} — nivel ${level}.\n\n` +
            `INSTRUCCIÓN: Enseña una regla gramatical relevante de ${lang} útil para ${ctxLabel}. ` +
            `Incluye explicación en ${native}, ejemplos y un ejercicio de práctica. Nivel: ${level}.`,
          data: { language: lang, context: ctx, level },
        };

      default:
        return { success: false, message: `Acción desconocida: "${action}". Opciones: start, exercise, translate, vocabulary, grammar.` };
    }
  }

  /** Valida la configuración del idioma */
  async validate(config = {}) {
    const { target_language, native_language } = config;
    if (!target_language) {
      return { ok: false, message: 'Selecciona un idioma a practicar.' };
    }
    if (target_language === native_language) {
      return { ok: false, message: 'El idioma a practicar y el idioma nativo no pueden ser el mismo.' };
    }
    return { ok: true, message: `✅ Configuración lista. Practicarás ${target_language}.` };
  }
}

module.exports = PracticaIdiomas;
