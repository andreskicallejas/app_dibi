---
mode: agent
description: Crea una nueva habilidad (skill) para BIDI paso a paso
---

# Nueva habilidad para BIDI

Sigue estos pasos exactos para agregar una nueva habilidad al sistema.

## 1. Crear la clase en `services/skills/catalog/`

```js
// services/skills/catalog/NombreHabilidad.js
import { BidiSkill } from '../BidiSkill.js';

export class NombreHabilidad extends BidiSkill {
  static id          = 'nombre_id';           // snake_case, único
  static displayName = 'Nombre visible';       // Lo que ve el usuario
  static description = 'Descripción breve de lo que hace esta habilidad.';
  static icon        = '🎯';                   // Emoji representativo

  /**
   * Esquema de configuración que el usuario debe completar.
   * Tipos: 'text' | 'email' | 'password' | 'number' | 'select'
   * Los campos con type='password' se encriptan automáticamente en IndexedDB.
   * Los campos con required: true se validan antes de guardar.
   */
  static configSchema = {
    campoTexto: {
      label: 'Etiqueta visible',
      type: 'text',
      required: true,
      placeholder: 'Ejemplo de valor',
    },
    claveSensible: {
      label: 'Contraseña o token',
      type: 'password',
      required: true,
      placeholder: 'Tu clave secreta',
    },
  };

  /**
   * Valida que la configuración sea funcional (llamado al guardar desde la UI).
   * Debe hacer una verificación real (ping a API, test de conexión, etc.).
   * @param {Object} config - Configuración ingresada por el usuario (desencriptada)
   * @returns {{ ok: boolean, message: string }}
   */
  async validate(config) {
    try {
      // Realizar verificación real aquí
      if (!config.campoTexto) throw new Error('Campo requerido vacío');
      return { ok: true, message: 'Configuración válida' };
    } catch (err) {
      return { ok: false, message: `Error: ${err.message}` };
    }
  }

  /**
   * Ejecuta la habilidad. Recibe parámetros del LLM + la config guardada del usuario.
   * @param {Object} params - Parámetros detectados por el LLM (ej: { asunto, destinatario })
   * @param {Object} config - Configuración del usuario (desencriptada)
   * @returns {Object} Resultado serializable que el 2º LLM call usará para confirmar
   */
  async execute(params, config) {
    try {
      // Lógica principal aquí
      return { success: true, resultado: 'Tarea completada' };
    } catch (err) {
      return { success: false, error: err.message };
    }
  }
}
```

## 2. Registrar en `services/skills/registry.js`

```js
import { NombreHabilidad } from './catalog/NombreHabilidad.js';

// Agregar a la lista de clases:
const CATALOG_CLASSES = [
  CorreoElectronico,
  AgendarCita,
  BuscarWeb,
  PracticaIdiomas,
  ResumenMeet,
  NombreHabilidad,   // ← agregar aquí
];
```

## 3. Verificar el endpoint de validación (ya existe)

El endpoint `POST /skills/:id/validate` en `services/skills/index.js` llama automáticamente a `registry.validate(id, config)`. No necesitas modificar nada si sigues la estructura de la clase base.

## 4. Probar la validación

```bash
curl -X POST http://localhost:3000/habilidades/nombre_id/validate \
  -H "Content-Type: application/json" \
  -d '{"campoTexto": "valor", "claveSensible": "secreto"}'
# Esperar: { "ok": true, "message": "..." }
```

## 5. Rebuild

```bash
docker-compose up --build -d skills gateway
```

## Reglas de habilidades

- `static id` debe ser `snake_case` y único entre todas las habilidades.
- Los campos `type: 'password'` en `configSchema` se cifran **automáticamente** con AES-GCM al guardar — no los cifres manualmente.
- `validate()` debe hacer una verificación **real** (no solo revisar que los campos no estén vacíos).
- `execute()` siempre retorna un objeto con `{ success: boolean, ... }`.
- El LLM recibe el catálogo completo en el system prompt y decide cuándo invocar cada habilidad — no se necesitan triggers manuales.
- Si la habilidad tiene workers/hilos (ej: `ResumenMeet`), colócalos en `services/skills/workers/`.
