# BIDI — Documentación del Proyecto

> Asistente de voz con cara kawaii animada. Interacción 100% por voz, sin campo de texto.

---

## Índice

1. [Arquitectura general](#arquitectura-general)
2. [Estructura de carpetas](#estructura-de-carpetas)
3. [Microservicios backend](#microservicios-backend)
4. [Frontend](#frontend)
5. [Sistema de voz (STT + TTS)](#sistema-de-voz-stt--tts)
6. [Sistema de expresiones faciales](#sistema-de-expresiones-faciales)
7. [Perfil de tono](#perfil-de-tono)
8. [Perfiles de usuario e IndexedDB](#perfiles-de-usuario-e-indexeddb)
9. [Seguridad — encriptación de tokens](#seguridad--encriptación-de-tokens)
10. [Reglas de desarrollo](#reglas-de-desarrollo)
11. [Cómo ejecutar](#cómo-ejecutar)

---

## Arquitectura general

```
┌─────────────────────────────────────────────────────┐
│                   FRONTEND (browser)                 │
│  main.js → voice.js (Whisper STT) → socket.js       │
│  settings.js → db.js (IndexedDB)                     │
│  bidi-face.js, Expresion.js, Ojo.js, Boca.js, ...   │
└────────────────────┬────────────────────────────────┘
                     │ WebSocket (socket.io)
                     ▼
           ┌─────────────────┐
           │   gateway :3000  │  (único puerto expuesto)
           └──┬──────┬───┬───┘
              │      │   │  HTTP interno (bidi-net Docker)
       ┌──────┘  ┌───┘   └──────┐
       ▼         ▼              ▼
  conversation  memory       behavior
   :3001        :3002          :3003
   (LLM chat)  (hechos)   (estados face)
```

- El **frontend solo habla con el gateway** vía WebSocket.
- Los microservicios están en red interna Docker `bidi-net` y **no son accesibles desde fuera**.
- El **token del usuario se guarda encriptado** en IndexedDB y se envía al gateway solo en cada petición.

---

## Estructura de carpetas

```
app_dibi/
├── docker-compose.yml
├── frontend/
│   ├── index.html
│   ├── css/
│   │   ├── bidi.css          # Estilos cara + layout principal
│   │   ├── layout.css        # Layout global
│   │   └── settings.css      # Estilos modales de configuración y perfiles
│   └── js/
│       ├── main.js           # Entry point — orquesta todo
│       ├── voice.js          # STT (MediaRecorder+Whisper) + TTS (Web Speech)
│       ├── socket.js         # Cliente WebSocket (socket.io)
│       ├── settings.js       # LLM config + perfil de tono + perfiles usuario
│       ├── db.js             # IndexedDB con encriptación AES-GCM
│       ├── Expresion.js      # OOP: máquina de estados de expresiones
│       ├── bidi-face.js      # Renderizado SVG de la cara
│       ├── Ojo.js            # Clase Ojo (animaciones pupila, párpado)
│       ├── Boca.js           # Clase Boca (forma + animación habla)
│       └── Ceja.js           # Clase Ceja
└── services/
    ├── gateway/index.js      # API Gateway (express + socket.io)
    ├── conversation/index.js # Microservicio LLM multi-proveedor
    ├── memory/               # Microservicio de hechos del usuario
    └── behavior/             # Microservicio de estados de comportamiento
```

---

## Microservicios backend

### gateway (puerto 3000)

- Único punto de entrada. Recibe eventos WebSocket del frontend.
- Evento `user:message` → extrae `{ text, sessionId, llmConfig, toneProfile }`.
- Flujo por mensaje:
  1. Consulta hechos de `/memory/facts/:sessionId`
  2. Notifica a behavior (`user_spoke`)
  3. POST a conversation con `{ text, sessionId, facts, llmConfig, toneProfile }`
  4. Emite `bidi:reply` al frontend con `{ text, expression }`
  5. Notifica a behavior (`bidi_replied`)
- Rate limit: 60 req/min por IP.

### conversation (puerto 3001 — interno)

- LLM multi-proveedor: **OpenAI**, **Anthropic**, **Google Gemini**.
- Historial de sesión en memoria (`Map`), máximo 20 turnos.
- **`buildSystemPrompt(toneProfile)`** — genera el system prompt aplicando las 7 dimensiones de tono como personalidad holística.
- **`buildPrimingExchange(toneProfile)`** — inyecta un par user/assistant de ejemplo al primer turno para fijar el comportamiento extremo.
- Respuesta siempre en JSON: `{ "reply": "...", "expression": "..." }`.
- Expresiones disponibles: `feliz, muyFeliz, tierno, triste, llorando, enojado, sorprendido, avergonzado, coqueto, guino, cansado, confundido, asustado, riendo, idle`.

### memory (puerto 3002 — interno)

- Almacena hechos extraídos de la conversación por sesión.
- Datos persistidos en volumen Docker `/data`.

### behavior (puerto 3003 — interno)

- Recibe eventos (`user_spoke`, `bidi_replied`) para gestionar estados de comportamiento.

---

## Frontend

### main.js — Entry point

Orquesta el flujo completo:

```
click btn-listen
  → voice.startListening()  [graba audio]
  → evento 'audioready'     [blob listo]
  → transcribeWithWhisper() [llama Whisper API]
  → socket.sendMessage()    [envía al gateway]
  → evento 'bidi:reply'     [recibe respuesta]
  → respondWith()           [TTS + expresión facial]
```

**Reglas de main.js:**
- BIDI **nunca acepta texto escrito** — solo voz.
- `transcribeWithWhisper(blob, token)` usa `POST https://api.openai.com/v1/audio/transcriptions` con Whisper-1.
- Si no hay token configurado → responde "Configura tu modelo de lenguaje primero."

### socket.js — BidiSocket

- Conecta a `http://localhost:3000` vía socket.io.
- `sendMessage(text, sessionId, llmConfig, toneProfile)` emite `user:message`.
- Escucha `bidi:reply`, `bidi:state` y emite eventos `reply`, `state`, `connected`.

---

## Sistema de voz (STT + TTS)

### STT — MediaRecorder + OpenAI Whisper

> **Reemplazó** la Web Speech API (poco fiable, solo Chrome).

- `startListening()` — solicita permiso de micrófono, inicia `MediaRecorder`.
- **Detección de silencio automática** vía `AudioContext` + `AnalyserNode`:
  - Si el nivel de audio promedio < 6 durante 2.2 segundos → para la grabación automáticamente.
- `stopListening()` — para la grabación manualmente.
- Al parar: emite evento `audioready` con el `Blob` de audio (webm).
- El blob se envía a Whisper API (requiere token OpenAI).

### TTS — Web Speech API

- `speak(text)` — sintetiza voz con `SpeechSynthesisUtterance` en `es-ES`.
- Timeout de respaldo: estima duración (100ms/carácter) para resolver la Promise si `onend` no dispara (bug Chrome).

---

## Sistema de expresiones faciales

### Expresion.js — Máquina de estados

Gestor central de la cara. Estados disponibles:

| Estado | Descripción |
|---|---|
| `idle` | En espera, ojos normales |
| `listening` | Escuchando, ojos atentos |
| `thinking` | Procesando, ojos pensativos |
| `talking` | Hablando, boca animada |
| `feliz` | Sonrisa, ojos alegres |
| `muyFeliz` | Sonrisa grande |
| `tierno` | Ojos tiernos |
| `triste` | Boca hacia abajo |
| `llorando` | Lágrimas |
| `enojado` | Cejas bajas |
| `sorprendido` | Ojos abiertos |
| `avergonzado` | Rubor |
| `coqueto` | Guiño suave |
| `guino` | Guiño |
| `cansado` | Párpados caídos |
| `confundido` | Cejas asimétricas |
| `asustado` | Ojos muy abiertos |
| `riendo` | Ojos cerrados de risa |
| `durmiendo` | Párpados semicerrados |
| `durmiendo_profundo` | Ojos totalmente cerrados |

### Reglas de la cara

- El color de fondo del óvalo del ojo es **siempre `#2a1e4a`** — nunca cambia con expresiones.
- `#scale-wrapper` background: `#2a1e4a`.
- `#face-panel` background: `#1c1630`, border-right: `1px solid #1e1e30`.
- Sleep mode: tras **90 segundos** sin actividad → entra en `durmiendo_profundo`.
- Click durante sleep → vuelve a `idle`.

---

## Perfil de tono

Configura cómo responde el LLM. Se envía en cada mensaje al gateway → conversation.

### Las 7 dimensiones (0–100)

| Dimensión | 0 (mínimo) | 50 (equilibrado) | 100 (máximo) |
|---|---|---|---|
| **Emoción** | Muy frío / neutral | Expresión moderada | Muy emocional / expresivo |
| **Formalidad** | Muy informal / coloquial | Semi-formal | Muy formal / profesional |
| **Sarcasmo** | Sin ironía / sincero | Ironía ligera | Brutalmente sarcástico |
| **Humor** | Sin humor / serio | Humor ligero | Muy humorístico / bromista |
| **Empatía** | Distante / objetivo | Comprensivo | Muy empático / cercano |
| **Creatividad** | Literal / directo | Algo creativo | Muy creativo / imaginativo |
| **Enojo** | Tranquilo / paciente | Neutro | Furioso / explosivo |

### Cómo funciona en el backend

1. `buildSystemPrompt(toneProfile)` — describe la personalidad como una sola frase integrada con 7 niveles de gradiente por dimensión. Las instrucciones son **prescriptivas** (no descriptivas) para que el LLM las obedezca.

2. `buildPrimingExchange(toneProfile)` — si alguna dimensión es extrema (< 30 o > 70), inyecta un par user/assistant de demostración al inicio de `historyToSend` (no del historial real). La dimensión más alejada del centro (50) gana el priming.

3. El **priming NO se persiste** en el historial de sesión — solo va en la llamada API del primer turno.

### Valores por defecto

Todos en **50** (comportamiento equilibrado y natural).

---

## Perfiles de usuario e IndexedDB

### Estructura de un perfil

```js
{
  id:          Number,        // autoincrement
  name:        String,        // nombre del usuario
  llmConfig: {
    provider:  String,        // 'openai' | 'anthropic' | 'google'
    model:     String,        // ej. 'gpt-4o-mini'
    token:     Object,        // { iv, data } — token encriptado
  },
  toneProfile: {              // las 7 dimensiones (0-100)
    emocion, formalidad, sarcasmo, humor, empatia, creatividad, enojo
  },
  createdAt:   Number,        // timestamp
  lastUsed:    Number,        // timestamp, para ordenar por recientes
  isDefault:   Boolean,       // true solo en el perfil "General"
}
```

### Inicialización automática

- Al cargar la app, `BidiDB.initDB()` verifica si hay perfiles.
- Si la DB está vacía → crea el perfil **"General"** con tono equilibrado (todo en 50) y lo selecciona automáticamente.
- Si ya existe un `activeUserId` en localStorage → carga ese perfil (config + tono) al arrancar.
- Si el perfil activo fue borrado → limpia el estado.

### Operaciones disponibles (`BidiDB`)

| Método | Descripción |
|---|---|
| `initDB()` | Crea "General" si está vacía, retorna el perfil por defecto |
| `getAll()` | Todos los perfiles ordenados por `lastUsed` desc |
| `get(id)` | Un perfil por id (token desencriptado) |
| `create(name)` | Nuevo perfil vacío |
| `update(id, changes)` | Actualiza campos (encripta token automáticamente) |
| `delete(id)` | Elimina un perfil |

---

## Seguridad — encriptación de tokens

Los tokens de API **nunca se guardan en texto plano**.

### Mecanismo (AES-GCM 256-bit, Web Crypto API)

1. **Primera vez:** se genera una clave AES-256 aleatoria y se guarda en `localStorage` como base64.
2. **Al guardar un token:** se encripta con un IV aleatorio (12 bytes). Se guarda `{ iv, data }` en IndexedDB.
3. **Al leer un perfil:** el token se desencripta automáticamente en memoria. La app siempre trabaja con el token en texto plano internamente.
4. **En IndexedDB:** el token aparece como `{ iv: "base64...", data: "base64..." }` — ilegible sin la clave.

> La clave está en `localStorage` (misma origin). Esto protege contra acceso directo a IndexedDB desde otras origins y desde herramientas de inspección básicas, pero **no protege si el navegador está comprometido**.

---

## Reglas de desarrollo

### Generales

1. **Solo interacción por voz** — no hay campo de texto visible ni funcionalidad de escritura.
2. El `btn-listen` es el único punto de entrada de usuario para hablar.
3. BIDI responde siempre en **español**.
4. Las respuestas son **cortas y directas** salvo que el usuario pida más detalle.
5. Respuestas **sin markdown** — no se usan listas, asteriscos, símbolos. El texto se lee en voz alta.

### Frontend

6. Todos los módulos JS usan **ES Modules** (`type="module"`).
7. `settings.js` exporta `LLMSettings` con `getConfig()` y `getToneProfile()`.
8. `db.js` exporta `BidiDB` — toda operación con perfiles pasa por aquí.
9. El color del óvalo del ojo **nunca cambia** con expresiones: siempre `#2a1e4a`.
10. La cara tiene `sleep mode` de 90 segundos de inactividad.

### Backend (conversation)

11. El system prompt usa **instrucciones prescriptivas absolutas** (no descriptivas) — el LLM las obedece mejor.
12. `historyToSend` ≠ `history` — el priming va en `historyToSend` y nunca se persiste.
13. El historial de sesión está en memoria (`Map`) — se pierde si el container reinicia.
14. Máximo **20 turnos** por sesión para evitar contextos demasiado largos.
15. La respuesta del LLM debe ser siempre JSON: `{ "reply": "...", "expression": "..." }`.

### Docker

16. Solo el **gateway (3000)** tiene puerto expuesto.
17. Los demás servicios se comunican por `bidi-net` (nombre de host = nombre del servicio).
18. Para cambios en `conversation`: rebuild con `docker compose up --build -d conversation`.
19. El frontend es estático — no necesita rebuild al modificar archivos JS/CSS/HTML.

---

## Cómo ejecutar

### Primera vez

```bash
# 1. Clonar / tener el proyecto en app_dibi/
# 2. Levantar servicios
docker compose up --build -d

# 3. Servir el frontend (ej. VS Code Live Server en puerto 5500)
# Abrir http://localhost:5500

# 4. En el menú de usuario (ícono arriba derecha):
#    → Gestionar perfiles → seleccionar/crear perfil
#    → Asignar modelo de lenguaje → configurar proveedor + token
#    → Perfil de tono → ajustar dimensiones (opcional)

# 5. Hacer click en el micrófono y hablar
```

### Rebuild parcial

```bash
# Solo conversation (cambios en system prompt / lógica LLM):
docker compose up --build -d conversation

# Todos los servicios:
docker compose up --build -d
```

### Verificar logs

```bash
docker compose logs -f conversation
docker compose logs -f gateway
```

---

## Proveedores LLM soportados

| Proveedor | Modelos | Token |
|---|---|---|
| OpenAI | gpt-4o-mini, gpt-4o, gpt-4-turbo | `sk-...` |
| Anthropic | claude-3-5-haiku, claude-3-5-sonnet, claude-3-opus | `sk-ant-...` |
| Google | gemini-2.0-flash, gemini-1.5-flash, gemini-1.5-pro | `AIza...` |

> **Nota:** Whisper STT usa siempre **OpenAI** independientemente del proveedor configurado para el chat. El token OpenAI debe estar disponible para la transcripción de voz.
