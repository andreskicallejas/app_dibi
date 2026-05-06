---
mode: agent
description: Reglas de seguridad y cifrado en BIDI
---

# Seguridad y cifrado en BIDI

## Principios fundamentales

1. **Ningún token o credencial** se guarda en texto plano en ningún storage (IndexedDB, localStorage, sessionStorage, cookies).
2. **El backend nunca almacena** el token del LLM del usuario — viaja en cada petición y se usa en memoria.
3. **La clave de cifrado** vive únicamente en `localStorage` del navegador del usuario.

## AES-GCM en IndexedDB (`db.js`)

### Cómo funciona

```js
// La clave maestra se genera una sola vez y se guarda en localStorage:
// localStorage['bidi_crypto_key'] = "base64 de la clave AES-GCM 256bits"

// Un token cifrado tiene este formato en IndexedDB:
llmConfig.token = {
  iv:   "base64 de 12 bytes aleatorios",  // único por cada cifrado
  data: "base64 del token cifrado",
}

// En memoria, después de leer, el token ya viene como string plano:
llmConfig.token = "sk-proj-..."
```

### API disponible

```js
import { encrypt, decrypt, BidiDB, BidiskillConfigs } from './db.js';

// Cifrar un valor manualmente (raramente necesario):
const cipherObj = await encrypt('mi-secreto');  // { iv: '...', data: '...' }
const plain = await decrypt(cipherObj);          // 'mi-secreto'

// Guardar perfil con token cifrado automáticamente:
await BidiDB.update(id, { llmConfig: { token: 'sk-...' } });
// db.js detecta que token es string y lo cifra antes de guardar

// Guardar config de habilidad con campos sensibles cifrados:
await BidiskillConfigs.save(fnId, config, ['password', 'apiKey']);
// Los campos listados en sensitiveKeys se cifran automáticamente
```

### Pérdida de clave

Si el usuario borra `localStorage`:
- La clave AES se pierde.
- Los tokens cifrados en IndexedDB quedan **irrecuperables** (by design).
- El usuario debe volver a ingresar sus tokens.
- Los perfiles de usuario siguen existiendo pero sin credenciales.

## Campos sensibles en habilidades

Los campos con `type: 'password'` en el `configSchema` de una habilidad se cifran **automáticamente** al guardar mediante `SkillsManager.saveConfig()`. No se necesita cifrado manual.

```js
// En la clase de la habilidad:
static configSchema = {
  smtpPassword: { type: 'password', label: 'Contraseña SMTP', required: true },
  apiKey:       { type: 'password', label: 'API Key', required: true },
  servidor:     { type: 'text',     label: 'Servidor',  required: true },  // no cifrado
};
// smtpPassword y apiKey quedarán cifrados en IndexedDB automáticamente
```

## Reglas de seguridad

- **Nunca** loguear tokens o contraseñas en `console.log` — ni en frontend ni en backend.
- **Nunca** enviar tokens a través de URLs (query strings) — siempre en el body o headers.
- **Nunca** almacenar en `localStorage` nada que sea sensible (solo la clave AES y IDs de preferencia).
- El token del LLM **solo** viaja del frontend al gateway en el payload del WebSocket, y del gateway a `conversation` en el body HTTP — nunca se loguea.
- El microservicio `conversation` recibe el token en cada request y lo usa directamente — no lo persiste.
- Los workers de habilidades (ej: `ResumenMeet`) pueden escribir audio en SQLite local — cifrar si contiene datos personales.

## Validación de configuración

Antes de guardar cualquier configuración de habilidad, se llama `POST /habilidades/:id/validate`. Este endpoint:
1. Llama a `validate(config)` de la clase de la habilidad.
2. La habilidad hace una verificación **real** (SMTP handshake, ping a API, etc.).
3. Solo si `{ ok: true }` se procede a guardar y cifrar.

Esto previene guardar credenciales incorrectas que luego no podrían ser usadas.
