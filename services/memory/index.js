/**
 * memory/index.js
 * Microservicio de memoria persistente de BIDI.
 * Almacena hechos del usuario en archivos JSON por sesión.
 */

const express = require('express');
const fs      = require('fs');
const path    = require('path');
const crypto  = require('crypto');

const app  = express();
const PORT = process.env.PORT || 3002;
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');

app.use(express.json());

// Asegurar directorio de datos
if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });

function sessionFile(sessionId) {
  // Sanitizar sessionId para uso como nombre de archivo
  const safe = sessionId.replace(/[^a-zA-Z0-9-_]/g, '');
  return path.join(DATA_DIR, `${safe}.json`);
}

function readFacts(sessionId) {
  const file = sessionFile(sessionId);
  if (!fs.existsSync(file)) return [];
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return [];
  }
}

function writeFacts(sessionId, facts) {
  fs.writeFileSync(sessionFile(sessionId), JSON.stringify(facts, null, 2));
}

// GET /facts/:sessionId
app.get('/facts/:sessionId', (req, res) => {
  const facts = readFacts(req.params.sessionId);
  res.json({ facts });
});

// POST /facts/:sessionId — agrega hechos nuevos
app.post('/facts/:sessionId', (req, res) => {
  const { facts: newFacts = [] } = req.body;
  const existing = readFacts(req.params.sessionId);

  const merged = [...existing];
  for (const fact of newFacts) {
    if (!merged.find(f => f.key === fact.key)) {
      merged.push({ id: crypto.randomUUID(), ...fact, createdAt: new Date().toISOString() });
    } else {
      // Actualizar hecho existente
      const idx = merged.findIndex(f => f.key === fact.key);
      merged[idx] = { ...merged[idx], ...fact, updatedAt: new Date().toISOString() };
    }
  }

  writeFacts(req.params.sessionId, merged);
  res.json({ facts: merged });
});

// DELETE /facts/:sessionId/:id
app.delete('/facts/:sessionId/:id', (req, res) => {
  const facts = readFacts(req.params.sessionId).filter(f => f.id !== req.params.id);
  writeFacts(req.params.sessionId, facts);
  res.json({ facts });
});

app.get('/health', (_, res) => res.json({ status: 'ok', service: 'memory' }));

app.listen(PORT, () => {
  console.log(`[memory] Escuchando en puerto ${PORT}`);
});
