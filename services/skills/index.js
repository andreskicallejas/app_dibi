/**
 * skills/index.js
 * Microservicio de habilidades de BIDI.
 *
 * Endpoints:
 *   GET  /skills               → Lista todas las habilidades registradas
 *   GET  /skills/:id           → Descriptor de una habilidad específica
 *   POST /skills/:id/execute   → Ejecuta una habilidad con params en el body
 *   POST /skills/:id/validate  → Valida la configuración de una habilidad
 *   GET  /health
 */

const express  = require('express');
const registry = require('./registry');

const app  = express();
const PORT = process.env.PORT || 3004;

app.use(express.json());

// ── Endpoints ──────────────────────────────────────────────────

/** Lista todas las habilidades disponibles */
app.get('/skills', (req, res) => {
  res.json({ functions: registry.getAll() });
});

/** Descriptor de una habilidad por ID */
app.get('/skills/:id', (req, res) => {
  const descriptor = registry.getDescriptor(req.params.id);
  if (!descriptor) {
    return res.status(404).json({ error: `Habilidad "${req.params.id}" no encontrada.` });
  }
  res.json(descriptor);
});

/** Ejecuta una habilidad */
app.post('/skills/:id/execute', async (req, res) => {
  const { id } = req.params;
  const params  = req.body || {};

  try {
    const result = await registry.execute(id, params);
    console.log(`[skills] execute:${id} success=${result.success} — ${result.message}`);
    res.json(result);
  } catch (err) {
    console.error(`[skills] Error ejecutando ${id}:`, err.message);
    res.status(500).json({ success: false, message: 'Error interno al ejecutar la habilidad.' });
  }
});

/** Valida la configuración de una habilidad */
app.post('/skills/:id/validate', async (req, res) => {
  const { id } = req.params;
  const config  = req.body || {};

  try {
    const result = await registry.validate(id, config);
    console.log(`[skills] validate:${id} ok=${result.ok} — ${result.message}`);
    res.json(result);
  } catch (err) {
    console.error(`[skills] Error validando ${id}:`, err.message);
    res.status(200).json({ ok: false, message: `Error al validar: ${err.message}` });
  }
});

app.get('/health', (_, res) => res.json({ status: 'ok', service: 'skills' }));

app.listen(PORT, () => {
  console.log(`[skills] Escuchando en puerto ${PORT}`);
});
