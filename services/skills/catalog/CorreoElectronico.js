/**
 * CorreoElectronico.js
 * Herramienta de correo: redactar, enviar, leer y resumir correos.
 *
 * Configuración requerida en /data/email-config.json:
 *   smtp_host, smtp_port, smtp_secure, user, password, display_name
 */

const BidiSkill = require('../BidiSkill');
const fs   = require('fs');
const path = require('path');

const DATA_DIR   = process.env.DATA_DIR || '/data';
const CONFIG_FILE = path.join(DATA_DIR, 'email-config.json');

const DEFAULT_CONFIG = {
  smtp_host:    '',
  smtp_port:    587,
  smtp_secure:  false,
  user:         '',
  password:     '',
  display_name: '',
  imap_host:    '',
  imap_port:    993,
};

class CorreoElectronico extends BidiSkill {
  static id          = 'email';
  static displayName = 'Correo electrónico';
  static description = 'Redacta, envía, lee y resume correos. Requiere configurar previamente la cuenta de correo en Ajustes.';
  static icon        = '📧';

  static params = {
    action:  { description: 'Acción: compose | send | read | summarize',       required: true,  example: 'send'               },
    to:      { description: 'Destinatario(s), separados por coma',             required: false, example: 'ana@empresa.com'    },
    subject: { description: 'Asunto del correo',                               required: false, example: 'Reunión de proyecto' },
    body:    { description: 'Cuerpo del mensaje',                              required: false, example: 'Hola, te escribo…'  },
    count:   { description: 'Cantidad de correos a leer (default 5)',          required: false, example: '5'                  },
  };

  static configSchema = {
    display_name: { label: 'Nombre visible',      type: 'text',     placeholder: 'Mi nombre',         required: true  },
    user:         { label: 'Correo electrónico',  type: 'text',     placeholder: 'usuario@correo.com', required: true  },
    password:     { label: 'Contraseña / App key',type: 'password', placeholder: '••••••••',           required: true  },
    smtp_host:    { label: 'Servidor SMTP',        type: 'text',     placeholder: 'smtp.gmail.com',    required: true  },
    smtp_port:    { label: 'Puerto SMTP',          type: 'number',   default: 587,                     required: false },
    smtp_secure:  { label: 'SMTP seguro (TLS)',    type: 'boolean',  default: false,                   required: false },
    imap_host:    { label: 'Servidor IMAP',        type: 'text',     placeholder: 'imap.gmail.com',    required: false },
    imap_port:    { label: 'Puerto IMAP',          type: 'number',   default: 993,                     required: false },
  };

  _loadConfig() {
    try {
      if (fs.existsSync(CONFIG_FILE)) {
        return { ...DEFAULT_CONFIG, ...JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8')) };
      }
    } catch {}
    return { ...DEFAULT_CONFIG };
  }

  _ensureDefaultConfig() {
    if (!fs.existsSync(CONFIG_FILE)) {
      try {
        if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
        fs.writeFileSync(CONFIG_FILE, JSON.stringify(DEFAULT_CONFIG, null, 2), 'utf8');
      } catch {}
    }
  }

  async execute({ action, to, subject, body, count } = {}) {
    this._ensureDefaultConfig();
    const config = this._loadConfig();

    switch (action) {
      case 'compose':   return this._compose({ to, subject, body });
      case 'send':      return this._send(config, { to, subject, body });
      case 'read':      return this._read(config, { count: parseInt(count) || 5 });
      case 'summarize': return this._read(config, { count: parseInt(count) || 5, summarize: true });
      default:
        return { success: false, message: `Acción de correo desconocida: "${action}". Opciones: compose, send, read, summarize.` };
    }
  }

  /** Valida la configuración intentando conectar al servidor SMTP */
  async validate(config = {}) {
    const { user, password, smtp_host, smtp_port = 587, smtp_secure = false } = config;

    if (!user || !password || !smtp_host) {
      return { ok: false, message: 'Faltan datos requeridos: correo, contraseña y servidor SMTP.' };
    }

    try {
      const nodemailer  = require('nodemailer');
      const transporter = nodemailer.createTransporter({
        host:   smtp_host,
        port:   Number(smtp_port),
        secure: Boolean(smtp_secure),
        auth:   { user, pass: password },
        connectionTimeout: 6000,
        greetingTimeout:   5000,
      });
      await transporter.verify();
      return { ok: true, message: `✅ Conexión SMTP exitosa con ${smtp_host}.` };
    } catch (err) {
      return { ok: false, message: `❌ No se pudo conectar al SMTP: ${err.message}` };
    }
  }

  async _compose({ to, subject, body }) {
    const draft = {
      to:      to      || '(destinatario pendiente)',
      subject: subject || '(sin asunto)',
      body:    body    || '(cuerpo pendiente)',
    };
    return {
      success: true,
      message: `📧 Borrador listo:\nPara: ${draft.to}\nAsunto: ${draft.subject}\n\n${draft.body}`,
      data: { draft },
    };
  }

  async _send(config, { to, subject, body }) {
    if (!config.user || !config.password || !config.smtp_host) {
      return {
        success: false,
        message: 'No hay cuenta de correo configurada. Ve a Configuración › Funciones › Correo para añadir tus credenciales.',
      };
    }
    if (!to || !subject || !body) {
      return { success: false, message: 'Para enviar un correo necesito: destinatario, asunto y cuerpo del mensaje.' };
    }

    try {
      const nodemailer = require('nodemailer');
      const transporter = nodemailer.createTransporter({
        host:   config.smtp_host,
        port:   config.smtp_port,
        secure: config.smtp_secure,
        auth:   { user: config.user, pass: config.password },
      });

      await transporter.sendMail({
        from:    config.display_name ? `${config.display_name} <${config.user}>` : config.user,
        to,
        subject,
        text: body,
      });

      return { success: true, message: `✅ Correo enviado a ${to} con asunto "${subject}".` };
    } catch (err) {
      return { success: false, message: `Error al enviar el correo: ${err.message}` };
    }
  }

  async _read(config, { count = 5, summarize = false }) {
    if (!config.user) {
      return { success: false, message: 'No hay cuenta de correo configurada.' };
    }
    return {
      success: true,
      message: `Lectura IMAP: cuenta configurada (${config.user}). La integración IMAP completa requiere configurar también imap_host y imap_port en Ajustes › Funciones › Correo.`,
      data: { emails: [], account: config.user },
    };
  }
}

module.exports = CorreoElectronico;
