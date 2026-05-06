---
mode: agent
description: Reglas para modificar o agregar microservicios en BIDI
---

# Microservicios BIDI — Reglas de desarrollo

## Servicios y puertos

| Servicio | Puerto interno | Puerto externo |
|---|---|---|
| `gateway` | 3000 | **3000** (único expuesto) |
| `conversation` | 3001 | — |
| `memory` | 3002 | — |
| `behavior` | 3003 | — |
| `skills` | 3004 | — |

Solo el gateway es accesible desde el navegador. Los demás solo son accesibles en la red Docker `bidi-net`.

## Convenciones de código (Node.js / Express)

```js
// CORRECTO — import ES modules (todos los servicios usan "type": "module" en package.json)
import express from 'express';
import { readFile } from 'fs/promises';

// INCORRECTO
const express = require('express');
```

## Gateway — cómo agregar una nueva ruta pública

```js
// services/gateway/index.js

// Ruta pública (frontend → gateway):
app.get('/nueva-ruta', async (req, res) => {
  try {
    const { data } = await axios.get(`${SERVICIO_URL}/ruta-interna`);
    res.json(data);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});
```

**Regla:** Las rutas públicas del gateway usan nombres en español/descriptivos (`/habilidades`, no `/skills`). Las rutas internas de los microservicios pueden usar inglés.

## Conversation — modificar el system prompt

```js
// services/conversation/index.js

skill buildSystemPrompt(toneProfile) {
  // 1. Construir descripción holística de personalidad
  // 2. Usar TONE_GRADIENTS para convertir valores 0-100 a texto descriptivo
  // 3. Instrucciones PRESCRIPTIVAS en primera persona ("Soy...", "Uso...")
  // 4. Nunca descriptivas ("Sé sarcástico") — el LLM las ignora
}
```

### Regla crítica del LLM

El LLM de OpenAI ignora instrucciones descriptivas simples. Siempre usar:
1. **Instrucciones prescriptivas** en primera persona
2. **Few-shot priming** con ejemplo concreto si los valores son extremos (< 30 o > 70)

## Conversation — flujo 2-pass para habilidades

```
1er LLM call → { reply, expression, exec: { fn: 'id', params: {} } }
                                      ↓
                           executeFunction(fnId, params + config)
                                      ↓
                         buildConfirmationPrompt(fnId, fnName, result)
                                      ↓
2do LLM call → { reply, expression }   ← confirmación natural
```

- Si el 2º call falla → usar el `reply` del 1er call como fallback.
- Expresiones de confirmación: `feliz`/`muyFeliz` en éxito, `triste`/`confundido` en fallo.

## skills — agregar endpoint

```js
// services/skills/index.js
// Los endpoints internos usan /skills (no /habilidades)
app.get('/skills', (req, res) => { ... });           // catálogo
app.post('/skills/:id/validate', async (req, res) => { ... }); // validar config
app.post('/skills/:id/execute', async (req, res) => { ... });  // ejecutar
```

## Docker Compose — reglas

- **No renombrar** el servicio `skills` en `docker-compose.yml` — rompe la red interna.
- Cada servicio tiene su propio `Dockerfile` en `services/<nombre>/`.
- Los volúmenes de datos van en `services/<nombre>/data/` y se montan como `/data`.
- Las variables de entorno sensibles van en `.env` (no commitear) — ver `.env.example`.

## Rebuild tras cambios

```bash
# Rebuild de un solo servicio:
docker-compose up --build -d <nombre-servicio>

# Rebuild de todo:
docker-compose up --build -d

# Ver logs:
docker-compose logs -f <nombre-servicio>
```

## Variables de entorno disponibles

| Variable | Servicio | Descripción |
|---|---|---|
| `ANTHROPIC_API_KEY` | conversation | Clave fallback para Claude |
| `FRONTEND_ORIGIN` | gateway | CORS origin (default: `http://localhost:5500`) |
| `CONVERSATION_URL` | gateway | `http://conversation:3001` |
| `MEMORY_URL` | gateway | `http://memory:3002` |
| `BEHAVIOR_URL` | gateway | `http://behavior:3003` |
| `SKILLS_URL` | gateway | `http://skills:3004` |
| `DATA_DIR` | memory | Directorio de persistencia |

## Agregar un microservicio nuevo

1. Crear `services/<nombre>/index.js`, `services/<nombre>/package.json`, `services/<nombre>/Dockerfile`.
2. Agregar el servicio a `docker-compose.yml` en la red `bidi-net`.
3. Agregar la URL interna como variable de entorno en el gateway.
4. Agregar el proxy route en `services/gateway/index.js`.
5. Actualizar `DOCUMENTACION.md`.
