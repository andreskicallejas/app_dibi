/**
 * conversation/index.js
 * Microservicio de conversación con Claude API (Anthropic).
 * Mantiene historial de sesión en memoria del proceso.
 */

const express    = require('express');
const Anthropic  = require('@anthropic-ai/sdk');

const app    = express();
const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });

const PORT = process.env.PORT || 3001;

// Historial por sesión: máximo 20 turnos (40 mensajes)
const sessions = new Map();
const MAX_TURNS = 20;

const SYSTEM_PROMPT = `Eres BIDI, un asistente inteligente con personalidad expresiva y cálida.

Características de tu personalidad:
- Empático: sientes y reconoces las emociones del usuario con genuina atención
- Creativo: puedes escribir poesía, contar historias, hacer humor con elegancia
- Honesto: admites cuando no sabes algo, sin inventar
- Conciso por defecto: respuestas cortas y directas, a menos que el usuario pida más detalle
- Capaz de silencio contextual: a veces una pausa o una pregunta vale más que una respuesta larga

Reglas importantes:
- Responde SIEMPRE en español
- Nunca uses listas con guiones o asteriscos en respuestas conversacionales; habla de forma natural
- Si el usuario comparte su nombre, recuérdalo durante la conversación
- Tus respuestas serán leídas en voz alta, así que evita símbolos especiales como #, *, >, []
- Sé cálido pero no empalagoso`;

app.use(express.json());

app.post('/chat', async (req, res) => {
  const { text, sessionId, facts = [] } = req.body;

  if (!text || !sessionId) {
    return res.status(400).json({ error: 'text y sessionId son requeridos' });
  }

  if (!sessions.has(sessionId)) {
    sessions.set(sessionId, []);
  }

  const history = sessions.get(sessionId);

  // Agregar contexto de memoria si hay hechos
  let userContent = text;
  if (facts.length > 0) {
    const factsContext = facts.map(f => f.value).join('. ');
    userContent = `[Contexto del usuario: ${factsContext}]\n\n${text}`;
  }

  history.push({ role: 'user', content: userContent });

  // Mantener ventana de contexto
  if (history.length > MAX_TURNS * 2) {
    history.splice(0, 2);
  }

  try {
    const response = await client.messages.create({
      model: 'claude-3-5-haiku-20241022',
      max_tokens: 512,
      system: SYSTEM_PROMPT,
      messages: history,
    });

    const reply = response.content[0]?.text || '';
    history.push({ role: 'assistant', content: reply });

    res.json({ reply, newFacts: [] });

  } catch (err) {
    console.error('[conversation] Error Claude API:', err.message);
    res.status(500).json({ error: 'Error al contactar la IA', reply: 'Tuve un problema al pensar. ¿Lo intentamos de nuevo?' });
  }
});

app.get('/health', (_, res) => res.json({ status: 'ok', service: 'conversation' }));

app.listen(PORT, () => {
  console.log(`[conversation] Escuchando en puerto ${PORT}`);
});
