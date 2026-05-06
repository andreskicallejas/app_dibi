---
mode: ask
description: Contexto general de la arquitectura BIDI — úsalo antes de cualquier cambio en el proyecto
---

# BIDI — Arquitectura del proyecto

BIDI es un asistente de voz con cara kawaii animada. La interacción es **100% por voz** (sin campo de texto).

## Stack tecnológico

- **Frontend:** HTML + Vanilla JS (módulos ES6) + CSS. Se sirve como sitio estático (Live Server o similar en puerto 5500).
- **Backend:** Node.js + Express, separado en microservicios Docker Compose.
- **STT:** OpenAI Whisper (`/v1/audio/transcriptions`) — llamado directamente desde el frontend.
- **TTS:** Web Speech API (`SpeechSynthesis`) — nativa del navegador, en español.
- **LLM:** Multi-proveedor configurable por el usuario: OpenAI (GPT), Anthropic (Claude), Google (Gemini).
- **Persistencia:** IndexedDB en el navegador para perfiles de usuario + configuraciones de habilidades.

## Diagrama de servicios

```
Frontend (5500)
     │ WebSocket (Socket.IO)
     ▼
Gateway (3000)  ← único servicio expuesto al exterior
     │ HTTP interno
     ├── Conversation (3001)  ← LLM, tono, 2-pass execution
     ├── Memory (3002)        ← historial persistido en /data
     ├── Behavior (3003)      ← reglas de comportamiento
     └── skills (3004)     ← catálogo de habilidades
```

Todos los servicios están en la red interna Docker `bidi-net`. Solo `gateway:3000` es accesible desde el navegador.

## Flujo de una interacción

1. Usuario pulsa el micrófono → `MediaRecorder` graba audio.
2. Silencio de 2.2s → envía blob a Whisper → texto transcrito.
3. `socket.sendMessage(text, sessionId, llmConfig, toneProfile, enabledSkills, skillConfigs)` → Gateway.
4. Gateway → `POST conversation:3001/chat`.
5. Conversation: 1er LLM call → detecta intención + posible habilidad a ejecutar (`exec` field).
6. Si hay `exec`: ejecuta la habilidad, 2º LLM call con el resultado → genera confirmación natural.
7. Respuesta JSON `{ reply, expression }` → Gateway → `bot:reply` → Frontend.
8. `voice.speak(reply)` + `face.setState(expression)`.

## Reglas inamovibles

- El LLM **siempre responde en español**.
- El LLM **nunca usa markdown** (sin `*`, `#`, `-`, `[]`). Respuestas pensadas para TTS.
- El LLM **siempre responde con JSON estricto**: `{"reply": "...", "expression": "..."}`.
- Los tokens de API **nunca se guardan en texto plano**. Se cifran con AES-GCM en IndexedDB.
- El color del óvalo del ojo de BIDI es siempre `#2a1e4a` — ningún código lo cambia.
- Rutas públicas del gateway usan `/habilidades` (no `/skills`). El microservice interno sigue usando `/skills`.
- El servicio Docker se llama `skills` en `docker-compose.yml` — NO renombrar (rompe la red interna).

## Archivos clave

| Archivo | Rol |
|---|---|
| `frontend/js/main.js` | Entry point; coordina voz, socket, cara |
| `frontend/js/voice.js` | STT (Whisper) + TTS (Web Speech) |
| `frontend/js/socket.js` | Cliente WebSocket → Gateway |
| `frontend/js/settings.js` | UI de configuración (LLM, tono, perfiles, habilidades) |
| `frontend/js/db.js` | IndexedDB + AES-GCM encryption |
| `frontend/js/skills-manager.js` | Estado y configs de habilidades habilitadas |
| `frontend/js/Expresion.js` | Orquestador de expresiones faciales |
| `services/gateway/index.js` | WebSocket bridge + proxies HTTP |
| `services/conversation/index.js` | LLM multi-proveedor + 2-pass execution + buildSystemPrompt |
| `services/skills/index.js` | API REST del microservicio de habilidades |
| `services/skills/BidiSkill.js` | Clase base de todas las habilidades |
| `services/skills/registry.js` | Registro de habilidades disponibles |
