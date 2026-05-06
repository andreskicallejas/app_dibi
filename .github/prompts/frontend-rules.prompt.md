---
mode: agent
description: Reglas y patrones para modificar el frontend de BIDI
---

# Frontend BIDI — Reglas de desarrollo

## Estructura de módulos JS

```
frontend/js/
├── main.js           ← Entry point; NO contiene lógica de negocio
├── voice.js          ← STT (Whisper) + TTS (Web Speech)
├── socket.js         ← Cliente WebSocket hacia Gateway
├── settings.js       ← Toda la UI de configuración (modales, perfiles, etc.)
├── db.js             ← IndexedDB + AES-GCM (datos sensibles)
├── skills-manager.js ← Estado y configs de habilidades
├── Expresion.js      ← Orquestador de expresiones faciales
├── Ojo.js            ← Animación SVG de los ojos
├── Boca.js           ← Animación SVG de la boca
├── Ceja.js           ← Animación SVG de las cejas
└── bidi-face.js      ← Cara SVG principal (contenedor)
```

## Patrones de código obligatorios

### Módulos ES6 nativos
```js
// CORRECTO — import/export estándar
import { BidiDB } from './db.js';
export class MiModulo { ... }

// INCORRECTO — no usar require() ni CommonJS
const { algo } = require('./algo');
```

### IndexedDB — siempre usar la API de `db.js`
```js
// CORRECTO
import { BidiDB, BidiskillConfigs } from './db.js';
const perfil = await BidiDB.get(id);
await BidiskillConfigs.save(fnId, config, sensitiveKeys);

// INCORRECTO — nunca abrir IndexedDB directamente en otros módulos
const req = indexedDB.open('bidi', ...);
```

### Tokens y datos sensibles
```js
// CORRECTO — el cifrado es transparente, db.js lo maneja
await BidiDB.update(id, { llmConfig: { token: 'sk-...' } });
// Al leer, token ya viene desencriptado

// INCORRECTO — nunca guardar tokens en localStorage, sessionStorage, o en texto plano
localStorage.setItem('token', 'sk-...');
```

## Convenciones CSS

- Los IDs del DOM para la UI de ajustes usan prefijo `fn-` para elementos de habilidades.
- Los modales siguen la estructura: `#fn-overlay` > `#fn-modal` > `.modal-header` > contenido.
- Las animaciones de la cara usan `CSS transitions` y atributos SVG — no `setInterval`.
- Los colores de la cara están hardcodeados en los archivos de componentes (`Ojo.js`, etc.) — no en CSS.

## Comunicación con el backend

```js
// Enviar mensaje con contexto completo:
socket.sendMessage(text, sessionId, llmConfig, toneProfile, enabledFnIds, skillConfigs);

// El gateway retorna bot:reply con:
// { text: string, expression: string }
```

## Reglas de UI

- **No hay campo de texto** — la interacción es 100% por voz.
- El caption muestra primero el texto transcrito (`caption-user`) y luego la respuesta (`caption-bot`).
- Los permisos del micrófono se piden en el primer click del botón — nunca automáticamente al cargar.
- Los modales de configuración son inyectados en el DOM por `settings.js` al inicializar.
- Todos los textos visibles al usuario sobre "habilidades" deben usar esa palabra (no "habilidades").
- La UI debe funcionar en Chrome, Edge y Firefox. Safari es secundario.

## Agregar un panel nuevo a Settings

1. Agregar entrada al menú lateral en `_buildDOM()` de `settings.js`.
2. Crear el método `_open[NombrePanel]()` para mostrar el contenido.
3. Conectar el evento click en `_bindEvents()`.
4. Si persiste datos → usar `BidiDB` o `BidiskillConfigs` de `db.js`.

## Habilidades en el frontend

- La URL del catálogo es `GET /habilidades` (gateway público).
- La URL de validación es `POST /habilidades/:id/validate`.
- El microservicio interno usa `/skills` — el frontend **nunca** lo llama directamente.
- El estado habilitado/deshabilitado se persiste en `localStorage` vía `SkillsManager`.
- Las configs de habilidades se persisten en IndexedDB (`skill_configs` store) con campos sensibles cifrados.
