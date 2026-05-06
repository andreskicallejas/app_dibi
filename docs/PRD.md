# BIDI — Product Requirements Document (PRD)

> **Versión:** 1.0  
> **Estado:** En desarrollo activo  
> **Última actualización:** mayo 2026

---

## 1. Visión del producto

**BIDI** es un asistente personal de voz con identidad visual propia: una cara kawaii animada que expresa emociones en tiempo real. La interacción es exclusivamente por voz — sin campo de texto, sin interfaces de chat tradicionales. El usuario habla, BIDI escucha, piensa y responde con voz y expresión facial.

El objetivo es crear una experiencia de asistente que se sienta viva, empática y útil; capaz de ejecutar tareas reales (correo, agenda, búsqueda web, idiomas) y de adaptar su personalidad al perfil del usuario.

---

## 2. Usuarios objetivo

| Segmento | Perfil | Necesidad principal |
|---|---|---|
| **Usuario individual** | Adulto 25-45 años, usuario de tecnología | Asistente personal que gestione tareas diarias por voz |
| **Aprendiz de idiomas** | Estudiante o profesional | Práctica conversacional contextualizada (turismo, laboral, social) |
| **Usuario en reuniones** | Profesional de trabajo remoto | Resumen y análisis de reuniones en tiempo real |
| **Power user** | Desarrollador / entusiasta | Personalización profunda de tono, skin y habilidades |

---

## 3. Problema que resuelve

Los asistentes de voz existentes (Siri, Alexa, Google Assistant) son:

- **Impersonales** — sin expresión visual ni personalidad adaptable.
- **Cerrados** — no configurables con LLM propio ni token propio.
- **Rígidos en tono** — no se adaptan al estilo comunicativo del usuario.
- **Limitados en privacidad** — los datos pasan por servidores de terceros.

BIDI resuelve esto siendo: local, configurable, expresivo y extensible.

---

## 4. Propuesta de valor

- 🎙️ **Solo voz** — interacción natural sin teclear.
- 😊 **Cara expresiva** — feedback visual de estados emocionales en tiempo real.
- 🎨 **Personalizable** — skin (ojos, boca, cejas), tono de respuesta y perfil de usuario.
- 🔧 **Habilidades extensibles** — módulos que amplían lo que el asistente puede hacer.
- 🔐 **Privacidad** — tokens encriptados con AES-GCM, datos locales en IndexedDB.
- 🤖 **Multi-LLM** — OpenAI, Anthropic, Google Gemini; el usuario elige y aporta su token.

---

## 5. Alcance del producto (v1.0)

### 5.1 En alcance ✅

| Módulo | Descripción |
|---|---|
| **Interacción por voz** | STT con OpenAI Whisper, TTS con Web Speech API |
| **Cara kawaii animada** | 20+ expresiones, skin system (ojos/boca/cejas), sleep mode |
| **Perfil de tono** | 7 dimensiones configurables (0–100) que modulan la personalidad del LLM |
| **Perfiles de usuario** | Múltiples perfiles con config LLM, tono y skin guardados en IndexedDB |
| **Habilidades** | 5 habilidades iniciales (correo, agenda, web, idiomas, resumen de reunión) |
| **Config de habilidades** | UI de configuración con validación en vivo y encriptación de datos sensibles |
| **Seguridad** | Tokens API encriptados con AES-GCM 256-bit; nunca en texto plano |
| **Multi-LLM** | OpenAI GPT, Anthropic Claude, Google Gemini — configurable por perfil |

### 5.2 Fuera de alcance ❌ (v1.0)

- Aplicación mobile nativa.
- Sincronización de datos entre dispositivos / cloud.
- Autenticación de usuarios (login/password).
- Marketplace de habilidades.
- Multiidioma de la interfaz (solo español por ahora).

---

## 6. Arquitectura técnica

### 6.1 Stack

| Capa | Tecnología |
|---|---|
| Frontend | HTML + Vanilla JS (ES Modules) + CSS — estático, sin framework |
| Backend | Node.js + Express — microservicios en Docker Compose |
| STT | OpenAI Whisper API (`/v1/audio/transcriptions`) |
| TTS | Web Speech API (`SpeechSynthesis`) — nativa del navegador |
| LLM | OpenAI GPT / Anthropic Claude / Google Gemini — configurable por usuario |
| Persistencia | IndexedDB (navegador) + volúmenes Docker |
| Comunicación | WebSocket (Socket.IO) frontend ↔ gateway |
| Seguridad | AES-GCM 256-bit (Web Crypto API) |

### 6.2 Microservicios

```
Frontend (puerto 5500 — estático)
     │ WebSocket (Socket.IO)
     ▼
Gateway (3000)  ← único servicio expuesto al exterior
     │ HTTP interno (red bidi-net)
     ├── Conversation (3001)  — LLM multi-proveedor, tono, 2-pass execution
     ├── Memory (3002)        — hechos del usuario por sesión
     ├── Behavior (3003)      — estados de comportamiento / eventos
     └── Skills (3004)        — catálogo y ejecución de habilidades
```

### 6.3 Flujo de una interacción

```
1. Usuario pulsa micrófono
2. MediaRecorder graba audio (detección de silencio: 2.2s / audio < 6 RMS)
3. Blob enviado a Whisper API → texto transcrito
4. socket.sendMessage(text, sessionId, llmConfig, toneProfile, enabledSkills, skillConfigs)
5. Gateway → POST /chat a Conversation con facts de Memory
6. Conversation: 1er LLM call → JSON con { reply, expression, exec? }
7. Si hay exec: POST /skills/:id/execute → resultado
8. Conversation: 2º LLM call → confirmación natural con expresión apropiada
9. Gateway emite bidi:reply → Frontend
10. voice.speak(reply) + face.setState(expression)
```

---

## 7. Módulos del producto

### 7.1 Sistema de voz

**STT (Speech-to-Text)**
- Motor: OpenAI Whisper-1 (`/v1/audio/transcriptions`)
- Grabación: `MediaRecorder` + `AudioContext` para detección de silencio
- Umbral de silencio: RMS promedio < 6 durante 2.2 segundos → para automáticamente
- Formato de audio: WebM (navegador) → enviado como `multipart/form-data`
- Requiere: token OpenAI (incluso si el LLM chat es otro proveedor)

**TTS (Text-to-Speech)**
- Motor: Web Speech API nativa (`SpeechSynthesisUtterance`)
- Idioma: `es-ES`
- Fallback de duración: 100ms/carácter si `onend` no dispara (bug conocido de Chrome)

**Regla crítica:** BIDI nunca acepta texto escrito. El `btn-listen` es el único punto de entrada del usuario para hablar.

---

### 7.2 Sistema de expresiones faciales

**Cara kawaii** renderizada con HTML/CSS en `bidi-face.js`.

**Expresiones disponibles:**

| Expresión | Descripción visual |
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
| `sorprendido` | Ojos muy abiertos |
| `avergonzado` | Rubor en mejillas |
| `coqueto` | Guiño suave |
| `guino` | Guiño |
| `cansado` | Párpados caídos |
| `confundido` | Cejas asimétricas |
| `asustado` | Ojos muy abiertos con tensión |
| `riendo` | Ojos cerrados de risa |
| `durmiendo` | Párpados semicerrados |
| `durmiendo_profundo` | Ojos totalmente cerrados |

**Sleep mode:** tras 90 segundos sin actividad → `durmiendo_profundo`. Click para despertar.

**Regla inamovible:** El color del óvalo del ojo es siempre `#2a1e4a` — nunca cambia con ninguna expresión ni skin.

---

### 7.3 Skin System

Permite personalizar la apariencia de la cara desde la configuración de perfil.

**Partes personalizables:**

| Parte | Tipos disponibles |
|---|---|
| **Ojos** | Kawaii (default), Redondo, Almendra, Anime, Pixel |
| **Boca** | Curva (default), Línea, Sonrisa grande, Pequeña, Abierta |
| **Cejas** | Arco (default), Recta, Angular, Fina, Gruesa |

El skin se guarda en el perfil de usuario en IndexedDB y se aplica al cargar la aplicación.

---

### 7.4 Perfil de tono

Configura la personalidad del LLM en 7 dimensiones independientes (0–100).

| Dimensión | Mínimo (0) | Equilibrado (50) | Máximo (100) |
|---|---|---|---|
| **Emoción** | Muy frío / neutral | Expresión moderada | Muy emocional / expresivo |
| **Formalidad** | Muy informal / coloquial | Semi-formal | Muy formal / profesional |
| **Sarcasmo** | Sin ironía / sincero | Ironía ligera | Brutalmente sarcástico |
| **Humor** | Sin humor / serio | Humor ligero | Muy humorístico / bromista |
| **Empatía** | Distante / objetivo | Comprensivo | Muy empático / cercano |
| **Creatividad** | Literal / directo | Algo creativo | Muy creativo / imaginativo |
| **Enojo** | Tranquilo / paciente | Neutro | Furioso / explosivo |

**Default:** todas las dimensiones en 50 (comportamiento natural y equilibrado).

**Perfiles predefinidos disponibles:** General, Profesional, Amigable, Creativo, Sarcástico.

**Implementación backend:**
- `buildSystemPrompt(toneProfile)` — genera instrucciones prescriptivas absolutas que el LLM obedece.
- `buildPrimingExchange(toneProfile)` — si alguna dimensión es extrema (< 30 o > 70), inyecta un par user/assistant de demostración en el primer turno para fijar el comportamiento extremo.
- El priming **nunca se persiste** en el historial de sesión.

---

### 7.5 Perfiles de usuario

Permiten tener múltiples configuraciones guardadas (por ej.: trabajo, personal, idiomas).

**Estructura de un perfil:**
```
{
  id:          Number          // autoincrement
  name:        String          // nombre del perfil
  llmConfig: {
    provider:  String          // 'openai' | 'anthropic' | 'google'
    model:     String          // ej. 'gpt-4o-mini'
    token:     { iv, data }    // token cifrado con AES-GCM
  }
  toneProfile: {
    emocion, formalidad, sarcasmo, humor, empatia, creatividad, enojo  // 0-100
  }
  skinConfig: {
    ojotipo, bocatipo, cejatipo  // tipo de skin por parte
  }
  createdAt:   Number
  lastUsed:    Number
  isDefault:   Boolean
}
```

**Comportamiento al inicio:**
- Si la base de datos está vacía → crea el perfil "General" con todo en 50 y lo activa.
- Si hay un `activeUserId` en localStorage → carga ese perfil automáticamente.
- Si el perfil activo fue borrado → limpia el estado y vuelve a "General".

---

### 7.6 Habilidades (Skills)

Las habilidades son módulos que amplían las capacidades del asistente. Cada una tiene su propia clase, puede ser habilitada/deshabilitada individualmente, y su configuración se guarda cifrada en IndexedDB.

#### Habilidades disponibles en v1.0

**1. Correo Electrónico**
- Acciones: redactar, enviar, leer, resumir correo
- Configuración requerida: cuenta de correo base, protocolo (IMAP/SMTP), credenciales
- Campos sensibles: contraseña/token (encriptado)

**2. Agendar Cita**
- Acciones: agendar, guardar, reprogramar, eliminar cita
- Configuración requerida: proveedor de calendario (Outlook / Google Calendar / Apple)
- Campos sensibles: token OAuth del proveedor (encriptado)

**3. Buscar en Web**
- Acciones: búsqueda general, consultas de información a demanda
- Configuración requerida: motor de búsqueda (Google / Bing), API key
- Campos sensibles: API key (encriptada)

**4. Práctica de Idiomas**
- Acciones: practicar conversación, estudiar vocabulario
- Configuración: idioma objetivo, contexto de práctica (turismo / laboral / social / día a día)
- Sin campos sensibles

**5. Resumen de Reunión**
- Acciones: escuchar reunión en tiempo real, transcribir, analizar y resumir
- Implementación: usa workers (hilos) para capturar audio en paralelo
- Grabaciones guardadas en base de datos con título, fecha y hora
- Permite recuperar grabaciones pasadas para hacer resúmenes o extraer información
- Sin campos sensibles (usa el token OpenAI del perfil de usuario)

#### Ciclo de vida de una habilidad

```
Habilidad desactivada (default)
     ↓ usuario activa
Mostrar formulario de configuración
     ↓ usuario completa y guarda
Validación en vivo (POST /habilidades/:id/validate)
     ↓ validación exitosa
Habilidad activa + config guardada en IndexedDB cifrada
     ↓ usuario desactiva
Habilidad inactiva (config conservada)
     ↓ usuario reactiva
Habilidad activa (config precargada — no re-configurar)
```

#### Ejecución por el LLM (2-pass)

1. **1er LLM call:** detecta intención del usuario, decide qué habilidad usar y con qué parámetros. Responde con campo `exec` en el JSON.
2. **Ejecución:** el servicio `skills` ejecuta la habilidad con `params + skillConfig`.
3. **2º LLM call:** recibe el resultado de la ejecución y genera una confirmación natural con expresión facial apropiada (éxito → feliz/muyFeliz; fallo → triste/confundido).

---

### 7.7 Seguridad

**Encriptación de datos sensibles:**

- Mecanismo: AES-GCM 256-bit usando la Web Crypto API del navegador.
- Una clave AES-256 aleatoria se genera al primer uso y se guarda en `localStorage` (base64).
- Los tokens y contraseñas se cifran con un IV aleatorio de 12 bytes al guardar.
- En IndexedDB se guardan como `{ iv: "base64...", data: "base64..." }`.
- Al leer, el dato se desencripta automáticamente en memoria.

**Scope de protección:**
- ✅ Protege contra acceso directo a IndexedDB desde otras origins.
- ✅ Protege contra inspección básica del almacenamiento del navegador.
- ⚠️ No protege si el navegador o el sistema están comprometidos (clave está en localStorage).

**Tokens nunca viajan en texto plano al servidor:** se desencriptan en el frontend y se envían al gateway únicamente durante la petición activa, nunca persisten en el backend.

---

## 8. Proveedores LLM soportados

| Proveedor | Modelos | Formato de token |
|---|---|---|
| **OpenAI** | gpt-4o-mini, gpt-4o, gpt-4-turbo | `sk-...` |
| **Anthropic** | claude-3-5-haiku, claude-3-5-sonnet, claude-3-opus | `sk-ant-...` |
| **Google** | gemini-2.0-flash, gemini-1.5-flash, gemini-1.5-pro | `AIza...` |

> **Nota:** OpenAI Whisper se usa siempre para STT, independientemente del LLM configurado para el chat. Se requiere un token OpenAI válido para la transcripción de voz.

---

## 9. Reglas de producto (no negociables)

### Interacción
1. BIDI **nunca acepta texto escrito** — la interacción es 100% por voz.
2. El `btn-listen` es el único punto de entrada del usuario.
3. BIDI responde siempre en **español**.
4. Las respuestas son **cortas y directas** (sin markdown, sin listas, sin símbolos) — el texto se leerá en voz alta.
5. El LLM siempre responde con JSON estricto: `{"reply": "...", "expression": "..."}`.

### Visual
6. El color del óvalo del ojo es **siempre `#2a1e4a`** — ningún código lo cambia.
7. `#scale-wrapper` background: `#2a1e4a`.
8. `#face-panel` background: `#1c1630`, border-right: `1px solid #1e1e30`.
9. Sleep mode se activa tras **90 segundos** de inactividad.

### Datos y seguridad
10. Los tokens de API **nunca se guardan en texto plano** — siempre AES-GCM.
11. Al iniciar la app, si no hay perfiles → crear "General" con todo en 50 automáticamente.
12. Las configs de habilidades con campos sensibles se cifran automáticamente.

### Backend
13. El historial de sesión está en memoria (`Map`) — se pierde si el container reinicia. Es el comportamiento esperado.
14. Máximo **20 turnos** por sesión.
15. Los microservicios no son accesibles desde fuera de Docker — solo el gateway expone el puerto 3000.
16. Rutas públicas del gateway: `/habilidades` (no `/skills`). El microservicio interno usa `/skills`.

---

## 10. Métricas de éxito

| Métrica | Descripción | Meta v1.0 |
|---|---|---|
| **Latencia STT** | Tiempo de transcripción Whisper | < 2s para audio de 5s |
| **Latencia respuesta** | Tiempo total desde fin de audio hasta inicio de TTS | < 4s |
| **Ejecución de habilidades** | Tasa de éxito en ejecución de habilidades activas | > 90% |
| **Persistencia de perfil** | El perfil activo se carga correctamente al reiniciar | 100% |
| **Encriptación** | Ningún token en texto plano en IndexedDB | 100% |

---

## 11. Estructura de archivos del proyecto

```
app_dibi/
├── docker-compose.yml                 # Orquestación de microservicios
├── docs/
│   └── PRD.md                         # Este documento
├── frontend/                          # Sitio estático (no requiere build)
│   ├── index.html
│   ├── css/
│   │   ├── bidi.css                   # Estilos cara + layout principal
│   │   ├── layout.css                 # Layout global
│   │   └── settings.css               # Modales de configuración, perfiles, habilidades
│   └── js/
│       ├── main.js                    # Entry point — orquesta todo
│       ├── voice.js                   # STT (Whisper) + TTS (Web Speech)
│       ├── socket.js                  # Cliente WebSocket (Socket.IO)
│       ├── settings.js                # UI de configuración LLM, tono, perfiles, habilidades
│       ├── db.js                      # IndexedDB + AES-GCM (BidiDB, BidiSkillConfigs)
│       ├── skills-manager.js          # Estado y configs de habilidades habilitadas
│       ├── Expresion.js               # Máquina de estados de expresiones faciales
│       ├── bidi-face.js               # Renderizado de la cara (HTML/CSS dinámico)
│       ├── Ojo.js                     # Clase Ojo — animaciones de pupila y párpado
│       ├── Boca.js                    # Clase Boca — forma y animación de habla
│       └── Ceja.js                    # Clase Ceja
└── services/
    ├── gateway/
    │   └── index.js                   # API Gateway (Express + Socket.IO)
    ├── conversation/
    │   └── index.js                   # LLM multi-proveedor + 2-pass execution
    ├── memory/                        # Hechos del usuario por sesión
    ├── behavior/                      # Gestión de eventos de comportamiento
    └── skills/
        ├── index.js                   # API REST del microservicio de habilidades
        ├── BidiSkill.js               # Clase base de todas las habilidades
        ├── registry.js                # Registro de habilidades disponibles
        ├── catalog/
        │   ├── CorreoElectronico.js
        │   ├── AgendarCita.js
        │   ├── BuscarWeb.js
        │   ├── PracticaIdiomas.js
        │   └── ResumenMeet.js
        └── workers/                   # Workers/hilos para habilidades pesadas
```

---

## 12. Roadmap

### v1.0 (actual)
- [x] Interacción por voz completa (STT + TTS)
- [x] Cara kawaii con 20+ expresiones
- [x] Skin system (ojos, boca, cejas)
- [x] Perfil de tono con 7 dimensiones
- [x] Perfiles de usuario en IndexedDB
- [x] Encriptación AES-GCM de tokens
- [x] Multi-LLM (OpenAI, Anthropic, Google)
- [x] Sistema de habilidades con 5 habilidades iniciales
- [x] Configuración y validación de habilidades
- [x] 2-pass execution con confirmación facial

### v1.1 (próxima)
- [ ] Integración real de habilidades (correo IMAP, Google Calendar OAuth)
- [ ] Resumen de reunión funcional con workers reales
- [ ] Exportar/importar perfiles de usuario
- [ ] Historial de conversaciones persistido

### v2.0 (futuro)
- [ ] Aplicación Electron (desktop, sin servidor local)
- [ ] Habilidades adicionales: música, noticias, domótica
- [ ] Marketplace de habilidades de terceros
- [ ] Sincronización cifrada en la nube (opcional)

---

## 13. Glosario

| Término | Definición |
|---|---|
| **BIDI** | Nombre del asistente. Asistente de voz con cara kawaii animada |
| **Habilidad (Skill)** | Módulo que amplía las capacidades del asistente. Cada habilidad es una clase que extiende `BidiSkill` |
| **Perfil de tono** | Configuración de 7 dimensiones que define la personalidad del LLM |
| **Perfil de usuario** | Conjunto de configuraciones guardadas: LLM, tono y skin de un usuario |
| **Skin** | Apariencia visual de la cara (tipo de ojos, boca y cejas) |
| **2-pass execution** | Flujo de ejecución de habilidades: 1er LLM call detecta intención → se ejecuta la habilidad → 2º LLM call genera confirmación natural |
| **Priming exchange** | Par de mensajes user/assistant inyectados en el primer turno para fijar comportamientos extremos de tono |
| **AES-GCM** | Algoritmo de encriptación simétrica (Advanced Encryption Standard — Galois/Counter Mode) usado para proteger tokens y contraseñas |
| **STT** | Speech-to-Text — conversión de audio a texto (Whisper) |
| **TTS** | Text-to-Speech — conversión de texto a audio (Web Speech API) |
| **bidi-net** | Red interna de Docker que comunica los microservicios sin exposición al exterior |
