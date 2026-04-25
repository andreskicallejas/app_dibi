/**
 * conversation/index.js
 * Microservicio de conversación multi-proveedor.
 * Soporta Anthropic (Claude), OpenAI (GPT) y Google (Gemini).
 * Si llmConfig llega en el body, usa ese proveedor; si no, usa ANTHROPIC_API_KEY del env.
 */

const express   = require('express');
const Anthropic = require('@anthropic-ai/sdk');
const axios     = require('axios');

const app  = express();
const PORT = process.env.PORT || 3001;

// Cliente Anthropic por defecto (desde env)
const defaultClient = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });

// Historial por sesión: máximo 20 turnos (40 mensajes)
const sessions = new Map();
const MAX_TURNS = 20;

const EXPRESSIONS = [
  'feliz','muyFeliz','tierno','triste','llorando','enojado',
  'sorprendido','avergonzado','coqueto','guino','cansado',
  'confundido','asustado','riendo','idle',
];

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
- Sé cálido pero no empalagoso

FORMATO DE RESPUESTA OBLIGATORIO:
Responde SIEMPRE con un objeto JSON válido con exactamente estos dos campos:
{
  "reply": "tu respuesta aquí",
  "expression": "una_expresion"
}

Las expresiones disponibles son: feliz, muyFeliz, tierno, triste, llorando, enojado, sorprendido, avergonzado, coqueto, guino, cansado, confundido, asustado, riendo, idle.
Elige la expresión que mejor refleje el tono emocional de tu respuesta.
No agregues nada fuera del JSON. No uses bloques de código markdown.`;

/** Extrae { reply, expression } de la respuesta del LLM (maneja texto plano y JSON) */
function parseResponse(raw) {
  if (!raw) return { reply: '', expression: 'idle' };

  // Limpiar posibles bloques markdown ```json ... ```
  const cleaned = raw.replace(/```json\s*/gi, '').replace(/```/g, '').trim();

  try {
    const parsed = JSON.parse(cleaned);
    const reply = (parsed.reply || '').trim();
    const expression = EXPRESSIONS.includes(parsed.expression) ? parsed.expression : 'idle';
    return { reply, expression };
  } catch {
    // Si el LLM no respetó el JSON, devolver el texto crudo sin expresión
    return { reply: cleaned, expression: 'idle' };
  }
}

app.use(express.json());

// ── Helpers por proveedor ──────────────────────────────────────

async function callAnthropic(client, model, history) {
  const response = await client.messages.create({
    model: model || 'claude-3-5-haiku-20241022',
    max_tokens: 600,
    system: SYSTEM_PROMPT,
    messages: history,
  });
  return parseResponse(response.content[0]?.text || '');
}

async function callOpenAI(token, model, history) {
  const messages = [
    { role: 'system', content: SYSTEM_PROMPT },
    ...history,
  ];
  const { data } = await axios.post(
    'https://api.openai.com/v1/chat/completions',
    { model: model || 'gpt-4o-mini', max_tokens: 600, messages },
    { headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' } }
  );
  return parseResponse(data.choices?.[0]?.message?.content || '');
}

async function callGoogle(token, model, history) {
  const contents = history.map(m => ({
    role: m.role === 'assistant' ? 'model' : 'user',
    parts: [{ text: m.content }],
  }));

  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model || 'gemini-2.0-flash'}:generateContent?key=${token}`;
  const { data } = await axios.post(
    url,
    {
      system_instruction: { parts: [{ text: SYSTEM_PROMPT }] },
      contents,
      generationConfig: { maxOutputTokens: 600 },
    },
    { headers: { 'Content-Type': 'application/json' } }
  );
  return parseResponse(data.candidates?.[0]?.content?.parts?.[0]?.text || '');
}

// ── Ruta principal ─────────────────────────────────────────────

app.post('/chat', async (req, res) => {
  const { text, sessionId, facts = [], llmConfig } = req.body;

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
    let result = { reply: '', expression: 'idle' };
    const provider = llmConfig?.provider;
    const token    = llmConfig?.token;
    const model    = llmConfig?.model;

    if (provider === 'openai' && token) {
      result = await callOpenAI(token, model, history);
    } else if (provider === 'google' && token) {
      result = await callGoogle(token, model, history);
    } else if (provider === 'anthropic' && token) {
      const customClient = new Anthropic({ apiKey: token });
      result = await callAnthropic(customClient, model, history);
    } else if (process.env.ANTHROPIC_API_KEY && process.env.ANTHROPIC_API_KEY.trim()) {
      result = await callAnthropic(defaultClient, 'claude-3-5-haiku-20241022', history);
    } else {
      history.pop();
      return res.status(200).json({
        reply: 'Necesito que configures un modelo de lenguaje. Haz clic en el ícono de usuario en la esquina superior derecha y asigna tu API token.',
        expression: 'confundido',
        newFacts: [],
      });
    }

    history.push({ role: 'assistant', content: result.reply });
    console.log(`[conversation] expression: ${result.expression} | reply: ${result.reply.slice(0, 60)}...`);
    res.json({ reply: result.reply, expression: result.expression, newFacts: [] });

  } catch (err) {
    console.error('[conversation] Error API:', err.message);
    res.status(500).json({ error: 'Error al contactar la IA', reply: 'Tuve un problema al pensar. ¿Lo intentamos de nuevo?' });
  }
});

app.get('/health', (_, res) => res.json({ status: 'ok', service: 'conversation' }));

app.listen(PORT, () => {
  console.log(`[conversation] Escuchando en puerto ${PORT}`);
});
