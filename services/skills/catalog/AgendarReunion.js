/**
 * AgendarReunion.js
 * Herramienta para agendar reuniones.
 *
 * Guarda las reuniones en /data/meetings.json (volumen Docker persistente).
 * Futura integración posible: Google Calendar API, Outlook, etc.
 */

const BidiSkill = require('../BidiSkill');
const fs   = require('fs');
const path = require('path');

const DATA_FILE = path.join(process.env.DATA_DIR || '/data', 'meetings.json');

class AgendarReunion extends BidiSkill {
  static id          = 'schedule_meeting';
  static displayName = 'Agendar reunión';
  static description = 'Agenda una reunión o cita con título, fecha, hora y participantes opcionales.';
  static icon        = '📅';

  static params = {
    title:     { description: 'Título o asunto de la reunión',                          required: true,  example: 'Reunión de proyecto' },
    date:      { description: 'Fecha de la reunión (YYYY-MM-DD o descripción natural)', required: true,  example: '2024-12-25 o mañana'  },
    time:      { description: 'Hora de inicio en formato HH:MM',                        required: false, example: '14:30'                },
    attendees: { description: 'Participantes separados por coma',                       required: false, example: 'Ana, Luis, María'      },
    notes:     { description: 'Notas o descripción adicional',                          required: false, example: 'Traer el informe Q4'   },
  };

  async execute({ title, date, time, attendees, notes } = {}) {
    if (!title || !date) {
      return { success: false, message: 'Se necesitan al menos el título y la fecha de la reunión.' };
    }

    const event = {
      id:        Date.now(),
      title:     String(title).trim(),
      date:      String(date).trim(),
      time:      time      ? String(time).trim()      : null,
      attendees: attendees ? String(attendees).trim() : null,
      notes:     notes     ? String(notes).trim()     : null,
      createdAt: new Date().toISOString(),
    };

    // Persistir en archivo JSON
    try {
      const dir = path.dirname(DATA_FILE);
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });

      let meetings = [];
      if (fs.existsSync(DATA_FILE)) {
        try { meetings = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8')); } catch {}
      }
      meetings.push(event);
      fs.writeFileSync(DATA_FILE, JSON.stringify(meetings, null, 2), 'utf8');
    } catch (err) {
      console.error('[AgendarReunion] Error guardando reunión:', err.message);
      // Continúa aunque no se pueda persistir
    }

    const parts = [`"${event.title}"`];
    parts.push(`el ${event.date}`);
    if (event.time)      parts.push(`a las ${event.time}`);
    if (event.attendees) parts.push(`con ${event.attendees}`);

    return {
      success: true,
      message: `Reunión ${parts.join(' ')} agendada correctamente.`,
      data: event,
    };
  }
}

module.exports = AgendarReunion;
