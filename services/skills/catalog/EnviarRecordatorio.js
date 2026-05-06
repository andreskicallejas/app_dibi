/**
 * EnviarRecordatorio.js
 * Herramienta para programar un recordatorio con mensaje y tiempo.
 *
 * Persiste en /data/reminders.json. No envía notificaciones push por ahora,
 * pero devuelve el recordatorio guardado.
 */

const BidiSkill = require('../BidiSkill');
const fs   = require('fs');
const path = require('path');

const DATA_FILE = path.join(process.env.DATA_DIR || '/data', 'reminders.json');

class EnviarRecordatorio extends BidiSkill {
  static id          = 'set_reminder';
  static displayName = 'Programar recordatorio';
  static description = 'Programa un recordatorio con un mensaje para una fecha y hora específicas.';
  static icon        = '⏰';

  static params = {
    message: { description: 'Texto del recordatorio',                              required: true,  example: 'Llamar al doctor' },
    date:    { description: 'Fecha del recordatorio (YYYY-MM-DD o natural)',        required: true,  example: '2024-12-20 o mañana' },
    time:    { description: 'Hora del recordatorio (HH:MM)',                        required: false, example: '09:00' },
  };

  async execute({ message, date, time } = {}) {
    if (!message || !date) {
      return { success: false, message: 'Se necesitan el mensaje y la fecha del recordatorio.' };
    }

    const reminder = {
      id:        Date.now(),
      message:   String(message).trim(),
      date:      String(date).trim(),
      time:      time ? String(time).trim() : null,
      done:      false,
      createdAt: new Date().toISOString(),
    };

    try {
      const dir = path.dirname(DATA_FILE);
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });

      let reminders = [];
      if (fs.existsSync(DATA_FILE)) {
        try { reminders = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8')); } catch {}
      }
      reminders.push(reminder);
      fs.writeFileSync(DATA_FILE, JSON.stringify(reminders, null, 2), 'utf8');
    } catch (err) {
      console.error('[EnviarRecordatorio] Error guardando recordatorio:', err.message);
    }

    const when = reminder.time ? `${reminder.date} a las ${reminder.time}` : reminder.date;
    return {
      success: true,
      message: `Recordatorio "${reminder.message}" programado para ${when}.`,
      data: reminder,
    };
  }
}

module.exports = EnviarRecordatorio;
