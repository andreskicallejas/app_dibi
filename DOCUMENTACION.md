# BIDI — Documentación del proyecto

> Asistente de voz con cara kawaii animada. Interacción **100% por voz** usando OpenAI Whisper (STT), Web Speech API (TTS) y LLM configurable (OpenAI / Anthropic / Google).

---

## Índice

1. [Arquitectura](#arquitectura)
2. [Estructura de archivos](#estructura-de-archivos)
3. [Microservicios](#microservicios)
4. [Frontend](#frontend)
5. [Perfil de tono](#perfil-de-tono)
6. [Perfiles de usuario e IndexedDB](#perfiles-de-usuario-e-indexeddb)
7. [Encriptación de tokens](#encriptación-de-tokens)
8. [Sistema de expresiones](#sistema-de-expresiones)
9. [Flujo completo de una interacción](#flujo-completo-de-una-interacción)
10. [Reglas y restricciones del sistema](#reglas-y-restricciones-del-sistema)
11. [Cómo ejecutar](#cómo-ejecutar)
12. [Variables de entorno](#variables-de-entorno)

---

## Arquitectura

```
┌─────────────────────────────────────────────────┐
│  FRONTEND (estático, puerto 5500)                │
│  index.html + JS modules + CSS                  │
└────────────────────┬────────────────────────────┘
                     │ WebSocket (Socket.IO)
                     ▼
┌─────────────────────────────────────────────────┐
│  GATEWAY  (puerto 3000)                         │
│  Puente WebSocket ↔ microservicios HTTP         │
└──────┬──────────────────┬───────────────────────┘
       │ HTTP             │ HTTP
       ▼                  ▼
┌──────────────┐  ┌───────────────┐  ┌────────────┐
│ CONVERSATION │  │    MEMORY     │  │  BEHAVIOR  │
│  puerto 3001 │  │  puerto 3002  │  │ puerto 3003│
│  LLM + tono  │  │  historial    │  │  reglas    │
└──────────────┘  └───────────────┘  └────────────┘
```

Todos los servicios corren en Docker Compose sobre la red interna `bidi-net`. Solo el gateway expone el puerto `3000` al exterior.

---

## Estructura de archivos

```
app_dibi/
├── docker-compose.yml
├── .env                        # Variables secretas (no commitear)
├── .env.example
├── DOCUMENTACION.md            # Este archivo
│
├── frontend/
│   ├── index.html
│   ├── css/
│   │   ├── bidi.css            # Estilos de la cara
│   │   ├── layout.css          # Layout general
│   │   └── settings.css        # UI de configuración y modales
│   └── js/
│       ├── main.js             # Entry point; coordina todo
│       ├── voice.js            # STT (Whisper) + TTS (Web Speech)
│       ├── socket.js           # Cliente WebSocket hacia gateway
│       ├── settings.js         # UI de configuración (LLM + tono + perfiles)
│       ├── db.js               # IndexedDB + encriptación AES-GCM
│       ├── Expresion.js        # Orquestador de expresiones faciales
│       ├── Ojo.js              # Animación de ojos
│       ├── Boca.js             # Animación de boca
│       ├── Ceja.js             # Animación de cejas
│       └── bidi-face.js        # Cara SVG principal
│
└── services/
    ├── gateway/index.js
    ├── conversation/index.js
    ├── memory/index.js
    └── behavior/index.js
```

---

## Microservicios

### Gateway (`services/gateway/index.js`)

- Escucha WebSocket en puerto `3000`
- Por cada mensaje `user:message` recibe `{ text, sessionId, llmConfig, toneProfile }`
- Reenvía al servicio `conversation` via HTTP POST con el body completo
- Emite `bot:reply` al cliente con `{ text, expression }`

### Conversation (`services/conversation/index.js`)

- Puerto `3001` (solo accesible en la red interna Docker)
- Multi-proveedor: **OpenAI (GPT)**, **Anthropic (Claude)**, **Google (Gemini)**
- Mantiene historial de sesión en memoria (`Map<sessionId, messages[]>`)
- Máximo `MAX_TURNS = 20` turnos por sesión
- Construye el system prompt dinámico según el `toneProfile`
- Inyecta un **par de priming** (few-shot) en el primer turno cuando hay dimensiones extremas

### Memory (`services/memory/index.js`)

- Puerto `3002`
- Persiste datos en volumen Docker `/data`

### Behavior (`services/behavior/index.js`)

- Puerto `3003`
- Reglas de comportamiento adicionales

---

## Frontend

### `main.js`

Entry point. Coordina los módulos:

```
VoiceIO → (audioready) → Whisper API → socket.sendMessage(text, sessionId, llmConfig, toneProfile)
                                              ↓
                                        socket (reply) → respondWith(text, expression)
                                                              ↓
                                                    voice.speak(text) + face.setState(expression)
```

**Ciclo de interacción:**
1. Usuario pulsa `#btn-listen`
2. `VoiceIO.startListening()` — graba con `MediaRecorder`
3. Detección de silencio automática (2 segundos sin voz)
4. Blob de audio enviado a **OpenAI Whisper** (`/v1/audio/transcriptions`)
5. Texto transcrito enviado al gateway via WebSocket
6. Gateway → Conversation → LLM → respuesta JSON `{reply, expression}`
7. `voice.speak(reply)` + `face.setState(expression)`

### `voice.js`

| Función | Descripción |
|---|---|
| `startListening()` | Pide permiso de micrófono, inicia `MediaRecorder` |
| `stopListening()` | Para la grabación manualmente |
| `speak(text)` | TTS con Web Speech API (`es-ES`) |
| Evento `audioready` | Emite `{ blob }` cuando termina la grabación |
| Evento `start` / `end` | Inicio y fin de grabación |
| Detección de silencio | `AudioContext` + `AnalyserNode`; para a los 2.2s de silencio |

> **Nota:** `MediaRecorder` funciona en Chrome, Edge, Firefox y Safari. No depende de la Web Speech API para STT.

### `socket.js`

- Conecta a `http://localhost:3000` via Socket.IO
- `sendMessage(text, sessionId, llmConfig, toneProfile)` emite `user:message`
- Escucha `bot:reply`, `bot:state`, `connect`

### `settings.js`

UI de configuración inyectada en el DOM. Tres secciones:

1. **Perfiles** — gestión de usuarios (IndexedDB)
2. **Asignar modelo de lenguaje** — proveedor, modelo y token
3. **Perfil de tono** — 7 sliders

---

## Perfil de tono

El perfil de tono controla la **personalidad del LLM** en cada respuesta. Se envía en cada mensaje al backend.

### Dimensiones

| ID | Label | 0 | 50 | 100 |
|---|---|---|---|---|
| `emocion` | Emoción | Frío / neutral | Moderado | Muy emocional |
| `formalidad` | Formalidad | Informal / coloquial | Semi-formal | Muy formal |
| `sarcasmo` | Sarcasmo | Sin ironía | Ironía ligera | Brutalmente sarcástico |
| `humor` | Humor | Serio | Humor ligero | Muy humorístico |
| `empatia` | Empatía | Distante | Comprensivo | Muy empático |
| `creatividad` | Creatividad | Literal / directo | Algo creativo | Muy creativo |
| `enojo` | Enojo | Tranquilo / paciente | Neutro | Furioso / explosivo |

**Valor por defecto:** `50` para todas las dimensiones.

### Cómo funciona en el backend (`buildSystemPrompt`)

- Cada dimensión tiene **7 niveles de gradiente** (rangos: 0–10, 11–25, 26–40, 41–60, 61–75, 76–90, 91–100)
- Se construye una **descripción de personalidad holística** (una sola oración que combina todas)
- Se incluyen los valores numéricos actuales en el prompt para que el LLM los contextualice

### Few-shot priming (`buildPrimingExchange`)

- Se activa cuando **alguna dimensión está fuera del rango 30–70** (valores extremos)
- Solo se inyecta en el **primer turno** de la sesión
- Añade un par `user/assistant` de ejemplo que **demuestra** el comportamiento esperado
- La dimensión más extrema (más alejada del centro 50) define el ejemplo del priming
- El par de priming va en `historyToSend` (temporal) pero **no** en `history` (no persiste)

### Regla crítica

> El LLM ignora instrucciones descriptivas simples ("sé sarcástico"). Para que funcione se necesita:
> 1. Instrucciones prescriptivas absolutas en primera persona
> 2. Few-shot priming con un ejemplo concreto del comportamiento

---

## Perfiles de usuario e IndexedDB

Cada perfil guarda su propia configuración de forma persistente en el navegador.

### Estructura de un perfil

```js
{
  id:          Number,      // autoincrement
  name:        String,      // ej. "General"
  llmConfig:   {
    provider:  String,      // "openai" | "anthropic" | "google"
    model:     String,      // ej. "gpt-4o-mini"
    token:     Object,      // { iv, data } — encriptado AES-GCM
  } | null,
  toneProfile: {
    emocion: Number, formalidad: Number, sarcasmo: Number,
    humor: Number,  empatia: Number,   creatividad: Number, enojo: Number,
  },
  createdAt:   Number,      // timestamp ms
  lastUsed:    Number,      // timestamp ms
  isDefault:   Boolean?,    // true en el perfil "General"
}
```

### Inicialización automática (`BidiDB.initDB`)

Al arrancar la aplicación:
1. Si la DB está **vacía** → crea el perfil **"General"** con tono neutral (todo en 50) y lo selecciona
2. Si hay un **perfil activo** guardado en localStorage → lo carga automáticamente
3. Si el perfil activo fue borrado → limpia el estado

### API de `BidiDB`

| Método | Descripción |
|---|---|
| `BidiDB.initDB()` | Inicializa; crea "General" si DB vacía |
| `BidiDB.getAll()` | Todos los perfiles (token desencriptado) |
| `BidiDB.get(id)` | Un perfil por id |
| `BidiDB.create(name)` | Nuevo perfil con defaults |
| `BidiDB.update(id, changes)` | Actualiza campos; encripta token si se pasa |
| `BidiDB.delete(id)` | Elimina perfil |

---

## Encriptación de tokens

Los tokens de API **nunca** se almacenan en texto plano en IndexedDB.

### Algoritmo

- **AES-GCM 256 bits** via `window.crypto.subtle`
- Se genera una clave aleatoria la primera vez y se persiste en `localStorage` como Base64
- Cada token se encripta con un **IV (vector de inicialización) único** de 12 bytes

### Formato en DB

```js
// En IndexedDB:
llmConfig.token = {
  iv:   "Base64...",   // 12 bytes aleatorios
  data: "Base64...",   // token cifrado
}

// En memoria (después de leer):
llmConfig.token = "sk-proj-..."   // desencriptado automáticamente
```

### Clave maestra

- Almacenada en `localStorage` con la clave `bidi_crypto_key`
- Se genera **una sola vez** por dispositivo/navegador
- Si se borra el localStorage, **todos los tokens quedan irrecuperables** (by design)

---

## Sistema de expresiones

### Expresiones disponibles

| ID | Nombre | Descripción |
|---|---|---|
| `idle` | En reposo | Ojos normales, sin movimiento |
| `feliz` | Feliz | Ojos curvados hacia arriba |
| `muyFeliz` | Muy feliz | Ojos muy curvados, brillos |
| `tierno` | Tierno | Ojos grandes con brillos |
| `triste` | Triste | Cejas caídas, ojos pequeños |
| `llorando` | Llorando | Lágrimas |
| `enojado` | Enojado | Cejas en V, ojos entrecerrados |
| `sorprendido` | Sorprendido | Ojos muy abiertos |
| `avergonzado` | Avergonzado | Ojos apartados, mejillas rojas |
| `coqueto` | Coqueto | Guiño + pestañas |
| `guino` | Guiño | Un ojo cerrado |
| `cansado` | Cansado | Ojos semi-cerrados |
| `confundido` | Confundido | Cejas asimétricas |
| `asustado` | Asustado | Ojos muy abiertos, temblorosos |
| `riendo` | Riendo | Ojos en media luna |
| `durmiendo` | Durmiendo | Ojos más cerrados |
| `durmiendo_profundo` | Dormido profundo | Ojos totalmente cerrados |

### Reglas de expresiones

- El color del óvalo del ojo **siempre** es `#2a1e4a` — ninguna expresión ni animación lo cambia
- La expresión la elige el **LLM** en su respuesta JSON (`expression` field)
- El backend valida que la expresión sea una de las permitidas; si no, usa `idle`
- El modo **sleep** se activa tras 90 segundos de inactividad

---

## Flujo completo de una interacción

```
1. [Usuario] Pulsa el botón del micrófono
2. [VoiceIO] Pide permiso getUserMedia({ audio: true })
3. [VoiceIO] Inicia MediaRecorder + detección de silencio
4. [VoiceIO] Detecta 2.2s de silencio → para la grabación
5. [VoiceIO] Emite evento 'audioready' con el Blob
6. [main.js] POST a OpenAI Whisper API con el blob
7. [Whisper] Devuelve texto transcrito
8. [main.js] socket.sendMessage(text, sessionId, llmConfig, toneProfile)
9. [socket.io] → Gateway recibe 'user:message'
10. [Gateway] HTTP POST a conversation:3001 con { message, sessionId, provider, model, token, toneProfile }
11. [Conversation] buildSystemPrompt(toneProfile)
12. [Conversation] buildPrimingExchange(toneProfile) si primer turno y valores extremos
13. [Conversation] Llama al LLM del proveedor configurado
14. [LLM] Responde con JSON: { "reply": "...", "expression": "..." }
15. [Conversation] Parsea, extrae reply y expression
16. [Gateway] Emite 'bot:reply' al cliente con { text, expression }
17. [main.js] face.setState('talking') + voice.speak(reply)
18. [main.js] face.setState(expression)
19. [main.js] Tras 4s → face.setState('idle')
```

---

## Reglas y restricciones del sistema

### LLM

- Siempre responde en **español**
- Nunca usa listas con guiones, asteriscos ni markdown
- Respuestas pensadas para ser leídas en voz alta (evita `#`, `*`, `>`, `[]`)
- Respuestas **cortas por defecto**; largas solo si el usuario lo pide explícitamente
- Siempre responde con JSON estricto: `{"reply": "...", "expression": "..."}`
- Nada fuera del JSON; sin bloques de código markdown

### Frontend

- Interacción **solo por voz** — no hay campo de texto
- El botón del micrófono inicia/para la grabación
- El caption muestra el texto transcrito y luego la respuesta
- Requiere **Chrome, Edge o Firefox** (cualquier navegador con `MediaRecorder`)
- Requiere acceso al micrófono (permiso del navegador)

### Perfil de tono

- Valores entre `0` y `100` para cada dimensión
- El perfil **viaja en cada mensaje** al backend; no hay estado previo en el gateway
- Con el **mínimo cambio** en cualquier dimensión, el LLM debe reflejar un comportamiento distinto
- Las dimensiones extremas (<30 o >70) activan el priming en el primer turno
- El priming NO se persiste en el historial de la sesión

### Seguridad

- Los tokens **nunca** se guardan en texto plano en ningún storage
- La clave AES está en `localStorage`; si se borra, los tokens cifrados no son recuperables
- El token de API se desencripta **solo en memoria** en el momento de usarse

### Docker

- Solo el gateway expone un puerto al exterior (`3000`)
- Los microservicios `conversation`, `memory`, `behavior` solo son accesibles en la red `bidi-net`
- El token de Anthropic se pasa como variable de entorno al container de `conversation`
- El LLM configurable del usuario se pasa en cada petición (no se almacena en el backend)

---

## Cómo ejecutar

```bash
# 1. Copiar variables de entorno
cp .env.example .env
# Editar .env con tus claves

# 2. Construir y levantar todos los servicios
docker compose up --build -d

# 3. Abrir el frontend
# Usar Live Server en VS Code (puerto 5500) o cualquier servidor estático
# Abrir: http://localhost:5500

# 4. Configurar modelo
# Clic en el ícono de usuario → "Asignar modelo de lenguaje"
# Seleccionar proveedor, modelo y pegar el token de API

# 5. Hablar
# Clic en el botón del micrófono → hablar → esperar respuesta
```

### Rebuild de un servicio específico

```bash
# Solo conversation (tras cambios en el backend de tono)
docker compose up --build -d conversation

# Ver logs en tiempo real
docker compose logs -f conversation
```

---

## Variables de entorno

| Variable | Servicio | Descripción |
|---|---|---|
| `ANTHROPIC_API_KEY` | conversation | Clave para Claude (fallback si no hay config del usuario) |
| `FRONTEND_ORIGIN` | gateway | Origen permitido para CORS (default: `http://localhost:5500`) |
| `PORT` | todos | Puerto de cada servicio |
| `CONVERSATION_URL` | gateway | URL interna de conversation |
| `MEMORY_URL` | gateway | URL interna de memory |
| `BEHAVIOR_URL` | gateway | URL interna de behavior |
| `DATA_DIR` | memory | Directorio de datos persistentes |

---

## Decisiones técnicas relevantes

### Por qué MediaRecorder + Whisper en vez de Web Speech API

La Web Speech API nativa solo funciona en Chrome/Edge y requiere conexión a los servidores de Google. `MediaRecorder` funciona en todos los navegadores modernos. Whisper ofrece mejor precisión en español y es independiente del navegador.

### Por qué few-shot priming

GPT-4o-mini tiene instrucciones de sistema muy arraigadas. Instrucciones descriptivas simples como "sé sarcástico" son ignoradas. La solución es construir una persona holística + inyectar un ejemplo concreto del comportamiento deseado en el primer turno de la sesión.

### Por qué IndexedDB y no localStorage para perfiles

localStorage tiene límite de ~5MB y no soporta tipos complejos nativamente. IndexedDB soporta objetos arbitrarios, índices y operaciones asíncronas. Permite escalar a múltiples perfiles sin problemas de capacidad.

### Por qué AES-GCM para los tokens

Es el único algoritmo de cifrado simétrico autenticado disponible en la Web Crypto API. El modo GCM garantiza confidencialidad e integridad del token. El IV único por cada cifrado previene ataques de repetición.
