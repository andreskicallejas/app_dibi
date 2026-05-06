---
mode: agent
description: Agrega una nueva expresión facial a BIDI
---

# Nueva expresión facial en BIDI

## Expresiones existentes

| ID | Descripción |
|---|---|
| `idle` | En reposo, ojos normales |
| `feliz` | Ojos curvados hacia arriba |
| `muyFeliz` | Muy curvados, con brillos |
| `tierno` | Ojos grandes con brillos |
| `triste` | Cejas caídas, ojos pequeños |
| `llorando` | Lágrimas |
| `enojado` | Cejas en V, ojos entrecerrados |
| `sorprendido` | Ojos muy abiertos |
| `avergonzado` | Ojos apartados, mejillas |
| `coqueto` | Guiño + pestañas |
| `guino` | Un ojo cerrado |
| `cansado` | Ojos semi-cerrados |
| `confundido` | Cejas asimétricas |
| `asustado` | Ojos muy abiertos, temblorosos |
| `riendo` | Ojos en media luna |
| `durmiendo` | Ojos entrecerrados |
| `durmiendo_profundo` | Ojos totalmente cerrados |

## Pasos para agregar una expresión

### 1. Definir el estado en `Expresion.js`

```js
// frontend/js/Expresion.js
// En el objeto STATES o método _buildState:
nuevaExpresion: {
  ojos: { tipo: 'normal', escala: 1.0, curva: 0 },   // ver Ojo.js para tipos
  cejas: { tipo: 'normal', offset: 0 },               // ver Ceja.js para tipos
  boca: { tipo: 'normal' },                           // ver Boca.js para tipos
},
```

### 2. Tipos disponibles por componente

**Ojo** (`Ojo.js`):
- `normal`, `feliz`, `triste`, `cerrado`, `guino`, `sorprendido`, `cansado`, `llorando`

**Ceja** (`Ceja.js`):
- `normal`, `enojado`, `triste`, `levantada`, `bajada`, `asimetrica`

**Boca** (`Boca.js`):
- `normal`, `sonrisa`, `sonrisaGrande`, `triste`, `sorpresa`, `linea`

### 3. Agregar a la lista de expresiones válidas en el backend

```js
// services/conversation/index.js
// Buscar VALID_EXPRESSIONS y agregar el nuevo ID:
const VALID_EXPRESSIONS = [
  'idle', 'feliz', 'muyFeliz', ..., 'nuevaExpresion'
];
```

### 4. Documentar cuándo el LLM debe usar la expresión

En `buildSystemPrompt()` del `services/conversation/index.js`, en el bloque de expresiones, agregar una descripción de cuándo usar la nueva expresión:
```
- "nuevaExpresion": cuando [situación específica]
```

## Reglas de expresiones

- El color del óvalo del ojo es **siempre** `#2a1e4a` — **ninguna** expresión lo cambia.
- Las expresiones las elige el **LLM** en su respuesta JSON — el frontend solo las aplica.
- El backend valida que la expresión sea una de las permitidas; si no, usa `idle`.
- El modo sleep (`durmiendo` → `durmiendo_profundo`) se activa tras 90 segundos de inactividad.
- Las expresiones de confirmación de habilidades: `feliz`/`muyFeliz` en éxito, `triste`/`confundido` en fallo.
- Nunca crear animaciones que modifiquen el color del SVG del ojo — solo forma y posición.
