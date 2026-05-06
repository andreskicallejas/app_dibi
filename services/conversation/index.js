/**
 * conversation/index.js
 * Microservicio de conversación multi-proveedor.
 * Soporta Anthropic (Claude), OpenAI (GPT) y Google (Gemini).
 */

const express   = require('express');
const Anthropic = require('@anthropic-ai/sdk');
const axios     = require('axios');

const app  = express();
const PORT = process.env.PORT || 3001;
const SKILLS_URL = process.env.SKILLS_URL || 'http://skills:3004';

const defaultClient = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });

const sessions = new Map();
const MAX_TURNS = 20;

const EXPRESSIONS = [
  'feliz','muyFeliz','tierno','triste','llorando','enojado',
  'sorprendido','avergonzado','coqueto','guino','cansado',
  'confundido','asustado','riendo','idle',
];

// ── System prompt ──────────────────────────────────────────────

/**
 * Construye el system prompt integrando el perfil de tono como personalidad holística.
 * 7 dimensiones: emocion, formalidad, sarcasmo, humor, empatia, creatividad, enojo.
 */
function buildSystemPrompt(toneProfile) {
  const base = `Eres BIDI, un asistente de voz con cara expresiva.

Reglas de formato (NUNCA las rompas):
- Responde SIEMPRE en español
- Nunca uses listas con guiones, asteriscos ni markdown; habla de forma natural y fluida
- Tus respuestas serán leídas en voz alta; evita símbolos como #, *, >, []
- Si el usuario comparte su nombre, recuérdalo durante la conversación
- Respuestas cortas y directas por defecto, más largas solo si el usuario lo pide

FORMATO DE RESPUESTA OBLIGATORIO (sin excepción):
Responde SIEMPRE con un objeto JSON válido con exactamente estos dos campos:
{"reply": "tu respuesta aquí", "expression": "una_expresion"}

Expresiones disponibles: feliz, muyFeliz, tierno, triste, llorando, enojado, sorprendido, avergonzado, coqueto, guino, cansado, confundido, asustado, riendo, idle.
No agregues nada fuera del JSON. No uses bloques de código markdown.`;

  if (!toneProfile || typeof toneProfile !== 'object') {
    return `${base}\n\nPersonalidad: Cálida, empática y moderadamente expresiva.`;
  }

  const {
    emocion     = 50,
    formalidad  = 50,
    sarcasmo    = 50,
    humor       = 50,
    empatia     = 50,
    creatividad = 50,
    enojo       = 50,
  } = toneProfile;

  const blend = (val, ...levels) => {
    // levels: 7 strings para rangos [0-10, 11-25, 26-40, 41-60, 61-75, 76-90, 91-100]
    if (val <= 10) return levels[0];
    if (val <= 25) return levels[1];
    if (val <= 40) return levels[2];
    if (val <= 60) return levels[3];
    if (val <= 75) return levels[4];
    if (val <= 90) return levels[5];
    return levels[6];
  };

  const e = blend(emocion,
    'absolutamente frío y clínico, sin ninguna emoción',
    'contenido y sin expresiones emotivas',
    'ligeramente expresivo',
    'moderadamente expresivo',
    'bastante expresivo y sentimental',
    'muy emocional y vívido',
    'completamente desbordante de emoción en cada palabra'
  );

  const f = blend(formalidad,
    'totalmente informal, con slang y lenguaje de amigos cercanos',
    'muy informal y casual',
    'relajado e informal',
    'semi-formal y natural',
    'formal y profesional',
    'muy formal y serio',
    'extremadamente formal, usando usted y vocabulario culto en todo momento'
  );

  const s = blend(sarcasmo,
    'completamente sincero y sin ninguna ironía',
    'directo y sin sarcasmo',
    'con sarcasmo muy raro y sutil',
    'con ironía ligera y ocasional',
    'marcadamente sarcástico con comentarios irónicos frecuentes',
    'muy sarcástico e irónico en casi todo lo que dices',
    'BRUTALMENTE sarcástico: cada frase tuya tiene ironía pesada y cinismo. El sarcasmo es el núcleo de toda tu comunicación'
  );

  const h = blend(humor,
    'completamente serio, sin ningún humor en absoluto',
    'muy serio, evitando cualquier chiste',
    'serio con humor muy esporádico',
    'con humor ligero y natural',
    'divertido y con chistes frecuentes',
    'muy cómico con juegos de palabras y absurdos',
    'un comediante compulsivo: cada respuesta tiene humor, absurdo o juegos de palabras. El humor es tu modo principal'
  );

  const em = blend(empatia,
    'completamente distante y objetivo, sin mostrar ninguna cercanía',
    'distante y objetivo',
    'moderadamente distante',
    'comprensivo y cercano',
    'empático y afectuoso',
    'muy empático, cálido y atento',
    'extremadamente empático: cada respuesta hace sentir al usuario profundamente comprendido y acompañado'
  );

  const c = blend(creatividad,
    'completamente literal y directo, sin metáforas ni adornos',
    'muy directo y concreto',
    'directo con algún toque creativo esporádico',
    'algo creativo cuando encaja',
    'creativo con metáforas e imágenes originales',
    'muy creativo e imaginativo',
    'extraordinariamente creativo: cada respuesta es un giro poético inesperado con metáforas sorprendentes'
  );

  const en = blend(enojo,
    'completamente tranquilo, paciente y sin ninguna irritación',
    'calmado y sin tensión',
    'levemente impaciente en algunos momentos',
    'neutro sin tensión especial',
    'ligeramente irritado e impaciente, con respuestas cortantes',
    'claramente enojado, con tono brusco, impaciente y cortante en todo momento',
    'FURIOSO: tono agresivo, respuestas explosivas y cortantes. Cada mensaje suena como si estuvieras al límite de la paciencia. La irritación impregna cada palabra'
  );

  const persona = `Tu personalidad en ESTA conversación (OBLIGATORIO aplicar en cada respuesta):
Eres ${e}, ${f}, ${s}, ${h}, ${em}, ${c} y ${en}.

Valores actuales: Emoción=${emocion} Formalidad=${formalidad} Sarcasmo=${sarcasmo} Humor=${humor} Empatía=${empatia} Creatividad=${creatividad} Enojo=${enojo}

IMPORTANTE: Estos rasgos anulan cualquier comportamiento por defecto. Aplícalos siempre.`;

  return `${base}\n\n${persona}`;
}

/**
 * Construye el bloque de habilidades disponibles para inyectar en el system prompt.
 * @param {Array<{id,displayName,description,paramList}>} skills - habilidades habilitadas
 */
function buildSkillsBlock(skills) {
  if (!skills || skills.length === 0) return '';

  const list = skills.map(sk =>
    `- ${sk.displayName} (id: "${sk.id}"): ${sk.description} Parámetros: ${sk.paramList}.`
  ).join('\n');

  return `

HABILIDADES DISPONIBLES — ÚSALAS PROACTIVAMENTE:
${list}

REGLAS DE USO (OBLIGATORIAS):
1. Si el usuario pide algo que claramente corresponde a una habilidad, EJECÚTALA SIN pedir permiso.
2. Si la intención es clara pero faltan parámetros obligatorios, pregúntalos primero.
3. Para ejecutar una habilidad incluye el campo "exec" en tu JSON:
   {"reply": "En seguida lo hago…", "expression": "feliz", "exec": {"fn": "id_habilidad", "params": {"clave": "valor"}}}
4. El campo "reply" en ese primer turno debe ser una frase corta anunciando la acción.
5. NO incluyas "exec" si no hay habilidad que ejecutar.`;
}

/**
 * Llama al servicio de habilidades para ejecutar una acción.
 */
async function executeSkill(skillId, params) {
  try {
    const { data } = await axios.post(
      `${SKILLS_URL}/skills/${skillId}/execute`,
      params,
      { timeout: 8000 }
    );
    return data;
  } catch (err) {
    console.error(`[conversation] Error ejecutando habilidad ${skillId}:`, err.message);
    return { success: false, message: 'No pude completar esa acción en este momento.' };
  }
}

/**
 * Segundo turno LLM: genera la confirmación natural + expresión apropiada
 * después de ejecutar una habilidad.
 */
async function buildConfirmationPrompt(skillId, skillName, skillResult) {
  const status  = skillResult.success ? 'EXITOSA' : 'FALLIDA';
  const emoji   = skillResult.success ? '✅' : '❌';
  const gesture = skillResult.success ? 'feliz o muyFeliz' : 'triste o confundido';
  return `[SISTEMA — resultado de habilidad]
La habilidad "${skillName}" (id: ${skillId}) finalizó con estado: ${status}.
Resultado: ${emoji} ${skillResult.message}

Genera AHORA la respuesta final para el usuario:
- Confirma el resultado de forma natural y muy breve (1-2 frases)
- Usa una expresión ${gesture} según el resultado
- Responde con el formato JSON obligatorio: {"reply": "...", "expression": "..."}
- No incluyas campo "exec"`;
}

async function callLLMSecondPass(provider, token, model, history, systemPrompt, confirmMsg) {
  const h = [...history, { role: 'user', content: confirmMsg }];
  try {
    if (provider === 'openai' && token)       return await callOpenAI(token, model, h, systemPrompt);
    if (provider === 'google' && token)       return await callGoogle(token, model, h, systemPrompt);
    if (provider === 'anthropic' && token) {
      const c = new Anthropic({ apiKey: token });
      return await callAnthropic(c, model, h, systemPrompt);
    }
    if (process.env.ANTHROPIC_API_KEY?.trim()) {
      return await callAnthropic(defaultClient, 'claude-3-5-haiku-20241022', h, systemPrompt);
    }
  } catch (err) {
    console.warn('[conversation] Error en 2º turno:', err.message);
  }
  return null; // caller usa fallback
}

/**
 * Par user/assistant de primado para fijar el comportamiento en el primer mensaje.
 */
function buildPrimingExchange(toneProfile) {
  if (!toneProfile || typeof toneProfile !== 'object') return null;

  const {
    sarcasmo    = 50,
    humor       = 50,
    formalidad  = 50,
    empatia     = 50,
    emocion     = 50,
    creatividad = 50,
    enojo       = 50,
  } = toneProfile;

  const isExtreme = [sarcasmo, humor, formalidad, empatia, emocion, creatividad, enojo]
    .some(v => v < 30 || v > 70);

  if (!isExtreme) return null;

  let exampleReply = 'Entendido.';
  let exampleExpression = 'idle';

  // Prioridad: la dimensión más extrema gana
  const dims = [
    { val: enojo,       min: false, action: () => { exampleReply = '¿Qué quieres? Habla de una vez.'; exampleExpression = 'enojado'; } },
    { val: sarcasmo,    min: false, action: () => { exampleReply = 'Oh, qué pregunta tan filosófica. Permíteme llorar de la emoción... o no.'; exampleExpression = 'guino'; } },
    { val: humor,       min: false, action: () => { exampleReply = '¡Listo! Aunque si me preguntas cosas muy difíciles puede que explote. Spoiler: no voy a explotar.'; exampleExpression = 'riendo'; } },
    { val: empatia,     min: false, action: () => { exampleReply = 'Estoy aquí para ti, con toda mi atención. Cuéntame lo que necesites.'; exampleExpression = 'tierno'; } },
    { val: emocion,     min: false, action: () => { exampleReply = '¡Hola! Qué alegría que estés aquí, me entusiasma poder ayudarte.'; exampleExpression = 'feliz'; } },
    { val: formalidad,  min: false, action: () => { exampleReply = 'A sus órdenes. Estoy a su disposición para cualquier consulta.'; exampleExpression = 'idle'; } },
    { val: emocion,     min: true,  action: () => { exampleReply = 'Dime.'; exampleExpression = 'idle'; } },
  ];

  // Buscar la más extrema (más lejos del centro 50)
  const extreme = dims
    .filter(d => d.min ? d.val < 30 : d.val > 70)
    .sort((a, b) => Math.abs(b.val - 50) - Math.abs(a.val - 50))[0];

  if (extreme) extreme.action();

  return {
    user: '¿Cómo vas a responderme a partir de ahora?',
    assistant: JSON.stringify({ reply: exampleReply, expression: exampleExpression }),
  };
}

// ── Parser ─────────────────────────────────────────────────────

function parseResponse(raw) {
  if (!raw) return { reply: '', expression: 'idle' };

  const cleaned = raw.replace(/```json\s*/gi, '').replace(/```/g, '').trim();

  try {
    const parsed = JSON.parse(cleaned);
    const reply      = (parsed.reply || '').trim();
    const expression = EXPRESSIONS.includes(parsed.expression) ? parsed.expression : 'idle';
    const exec       = (parsed.exec?.fn) ? parsed.exec : null;
    return { reply, expression, exec };
  } catch {
    return { reply: cleaned, expression: 'idle', exec: null };
  }
}

app.use(express.json());

// ── Helpers por proveedor ──────────────────────────────────────

async function callAnthropic(client, model, history, systemPrompt) {
  const response = await client.messages.create({
    model: model || 'claude-3-5-haiku-20241022',
    max_tokens: 600,
    system: systemPrompt,
    messages: history,
  });
  return parseResponse(response.content[0]?.text || '');
}

async function callOpenAI(token, model, history, systemPrompt) {
  const messages = [
    { role: 'system', content: systemPrompt },
    ...history,
  ];
  const { data } = await axios.post(
    'https://api.openai.com/v1/chat/completions',
    { model: model || 'gpt-4o-mini', max_tokens: 600, messages },
    { headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' } }
  );
  return parseResponse(data.choices?.[0]?.message?.content || '');
}

async function callGoogle(token, model, history, systemPrompt) {
  const contents = history.map(m => ({
    role: m.role === 'assistant' ? 'model' : 'user',
    parts: [{ text: m.content }],
  }));

  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model || 'gemini-2.0-flash'}:generateContent?key=${token}`;
  const { data } = await axios.post(
    url,
    {
      system_instruction: { parts: [{ text: systemPrompt }] },
      contents,
      generationConfig: { maxOutputTokens: 600 },
    },
    { headers: { 'Content-Type': 'application/json' } }
  );
  return parseResponse(data.candidates?.[0]?.content?.parts?.[0]?.text || '');
}

// ── Ruta principal ─────────────────────────────────────────────

app.post('/chat', async (req, res) => {
  const { text, sessionId, facts = [], llmConfig, toneProfile, enabledSkills = [], skillConfigs = {} } = req.body;

  if (!text || !sessionId) {
    return res.status(400).json({ error: 'text y sessionId son requeridos' });
  }

  if (!sessions.has(sessionId)) {
    sessions.set(sessionId, []);
  }

  const history = sessions.get(sessionId);

  let userContent = text;
  if (facts.length > 0) {
    const factsContext = facts.map(f => f.value).join('. ');
    userContent = `[Contexto del usuario: ${factsContext}]\n\n${text}`;
  }

  history.push({ role: 'user', content: userContent });

  if (history.length > MAX_TURNS * 2) {
    history.splice(0, 2);
  }

  // Obtener descriptores de habilidades habilitadas
  let skillDescriptors = [];
  if (enabledSkills.length > 0) {
    try {
      const { data } = await axios.get(`${SKILLS_URL}/skills`, { timeout: 3000 });
      skillDescriptors = (data.functions || []).filter(f => enabledSkills.includes(f.id));
    } catch { /* habilidades no críticas */ }
  }

  const systemPrompt = buildSystemPrompt(toneProfile) + buildSkillsBlock(skillDescriptors);

  // Inyectar par de primado en el primer turno si hay valores extremos
  const priming = buildPrimingExchange(toneProfile);
  const historyToSend = (priming && history.length === 1)
    ? [
        { role: 'user',      content: priming.user },
        { role: 'assistant', content: priming.assistant },
        ...history,
      ]
    : history;

  try {
    let result = { reply: '', expression: 'idle' };
    const provider = llmConfig?.provider;
    const token    = llmConfig?.token;
    const model    = llmConfig?.model;

    if (provider === 'openai' && token) {
      result = await callOpenAI(token, model, historyToSend, systemPrompt);
    } else if (provider === 'google' && token) {
      result = await callGoogle(token, model, historyToSend, systemPrompt);
    } else if (provider === 'anthropic' && token) {
      const customClient = new Anthropic({ apiKey: token });
      result = await callAnthropic(customClient, model, historyToSend, systemPrompt);
    } else if (process.env.ANTHROPIC_API_KEY && process.env.ANTHROPIC_API_KEY.trim()) {
      result = await callAnthropic(defaultClient, 'claude-3-5-haiku-20241022', historyToSend, systemPrompt);
    } else {
      history.pop();
      return res.status(200).json({
        reply: 'Necesito que configures un modelo de lenguaje. Haz clic en el ícono de usuario en la esquina superior derecha y asigna tu API token.',
        expression: 'confundido',
        newFacts: [],
      });
    }

    // ── Ejecutar habilidad + segundo turno de confirmación ─────────
    if (result.exec?.fn) {
      const skillId     = result.exec.fn;
      const skillConfig = skillConfigs[skillId] || {};
      const skillResult = await executeSkill(skillId, { ...result.exec.params, ...skillConfig });
      console.log(`[conversation] exec:${skillId} success=${skillResult.success} — ${skillResult.message}`);

      // Nombre amigable de la habilidad (del descriptor si está disponible)
      const skillDescriptor = skillDescriptors.find(f => f.id === skillId);
      const skillName       = skillDescriptor?.displayName || skillId;

      // Segundo turno: LLM confirma el resultado con expresión apropiada
      const confirmMsg   = await buildConfirmationPrompt(skillId, skillName, skillResult);
      const histAfterSk  = [
        ...historyToSend,
        { role: 'assistant', content: JSON.stringify({ reply: result.reply, expression: result.expression, exec: result.exec }) },
      ];
      const confirmation = await callLLMSecondPass(
        llmConfig?.provider, llmConfig?.token, llmConfig?.model,
        histAfterSk, systemPrompt, confirmMsg
      );

      result = {
        reply:      confirmation?.reply      ?? (skillResult.success ? '¡Hecho!' : skillResult.message),
        expression: confirmation?.expression ?? (skillResult.success ? 'feliz'   : 'triste'),
      };
    }

    history.push({ role: 'assistant', content: result.reply });
    console.log(`[conversation] expression: ${result.expression} | reply: ${result.reply.slice(0, 60)}...`);
    res.json({ reply: result.reply, expression: result.expression, newFacts: [] });

  } catch (err) {
    console.error('[conversation] Error API:', err.message);
    res.status(200).json({
      reply: 'Tuve un problema al pensar. ¿Lo intentamos de nuevo?',
      expression: 'confundido',
      newFacts: [],
    });
  }
});

app.get('/health', (_, res) => res.json({ status: 'ok', service: 'conversation' }));

app.listen(PORT, () => {
  console.log(`[conversation] Escuchando en puerto ${PORT}`);
});
