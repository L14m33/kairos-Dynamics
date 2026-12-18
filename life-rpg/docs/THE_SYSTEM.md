# THE SYSTEM — arquitectura y protocolo del proxy

THE SYSTEM es el asistente del juego. Convierte objetivos en planes de misiones, prepara exámenes, analiza los diarios y genera informes semanales. Funciona en dos modos:

| Modo | Quién responde | Qué hace | Qué no hace |
|---|---|---|---|
| **Local** (por defecto) | Reglas y plantillas incluidas en la app (`src/system/local/`) | Planes por plantilla (idiomas, programación, finanzas, ejercicio, oratoria, bienestar, lectura, cultura, productividad y genérica), revisiones del plan, exámenes de bancos verificados y repasos con tus registros, recursos curados, informes, análisis de diarios y skills descuidadas | No conversa libremente, no inventa preguntas y nunca presenta sus respuestas como IA |
| **Remoto** | Un proxy **tuyo** que guarda la API key y llama a un proveedor de IA | Todo lo anterior, generado por IA, más conversación libre | La app nunca guarda ni envía una API key |

Cada mensaje del canal lleva su procedencia (`source`): `local` (reglas), `ai` (proveedor remoto), `app` (eventos del juego) o `user`. La interfaz la muestra en el pie de cada mensaje.

## Garantías

1. **Sin claves en el frontend.** La app solo conoce la URL del proxy. `checkEndpoint` rechaza URLs con usuario/contraseña o que parezcan contener una clave (`api_key`, `token`, `secret`, `sk-…`). Exige `https://` (se admite `http://` solo en `localhost`).
2. **Funciona sin IA.** Sin proxy configurado, todo responde en modo local y lo dice.
3. **Nada se finge.** Si el proxy falla (red, tiempo agotado, HTTP, respuesta inválida o rechazo), THE SYSTEM responde con reglas locales y lo antepone así: `[ MODO LOCAL ] No se pudo usar el proveedor remoto: <motivo>. Esta respuesta se generó con reglas locales, sin IA.`
4. **Todo se valida antes de tocar el progreso.** Cada respuesta pasa por un esquema Zod. Las misiones propuestas pasan además las reglas de diseño de la app: al menos un criterio y evidencia mínima por dificultad (E 1, D 1, C 1, B 2, A 2, S 3; un cuestionario cuenta como una). Lo que no cumple se descarta y se informa.
5. **La XP nunca viene del proveedor.** La calcula la app con su fórmula y solo se concede tras evaluar evidencia.
6. **Los exámenes de un modelo nunca son «verificados».** `verified` se fuerza a `false` en las respuestas remotas; solo los bancos escritos a mano en la app son verificados.
7. **Los datos se calculan en la app.** El informe semanal, las skills descuidadas y la lista de objetivos se calculan localmente. El proveedor solo redacta observaciones y propuestas.
8. **Planes con aprobación.** Un plan es una propuesta pendiente hasta que el jugador lo acepta, elige qué misiones incluir o lo descarta. Al aceptarlo, las misiones de las fases 0 y 1 quedan activas y el resto disponibles.

## Piezas

```
src/system/contract.ts        Interfaz AIProvider, esquemas de todas las respuestas, contexto
src/system/localProvider.ts   Implementación local (determinista, label «MODO LOCAL»)
src/system/remoteProvider.ts  Implementación remota (protocolo de abajo) + checkEndpoint
src/system/validate.ts        sanitizePlan / sanitizeDrafts (esquema + reglas de diseño)
src/system/context.ts         Contexto acotado que recibe el proveedor
src/system/local/*            Planificador, exámenes, recursos, desafíos, informes, diarios
src/services/systemService.ts Orquestación: intención → proveedor → validación → mensaje
```

## Protocolo `life-rpg.system/1`

La app hace `POST` a la URL configurada con JSON:

```json
{
  "protocol": "life-rpg.system/1",
  "task": "plan_goal",
  "input": { "text": "Quiero mejorar mi inglés y alcanzar un nivel B2." },
  "context": { "...": "ver «Contexto»" }
}
```

La petición sale con `credentials: "omit"`, `referrerPolicy: "no-referrer"` y `cache: "no-store"`. Se cancela al superar el tiempo configurado (2–120 s, 30 s por defecto).

El proxy responde siempre JSON con **uno** de estos sobres:

```json
{ "result": { "...": "resultado de la tarea" } }
```

```json
{ "error": "motivo legible (máx. 500 caracteres)", "refused": true }
```

`refused: true` indica que el modelo rechazó la petición (el proxy de referencia lo devuelve con estado 200, porque el proxy funcionó). Si llega un sobre `error`, el estado HTTP no es 2xx, el JSON no es válido o `result` no cumple el esquema de la tarea, la app responde en modo local y muestra el motivo. `error` admite como máximo 500 caracteres.

**CORS:** la app es una PWA en otro origen, así que el navegador envía una petición previa `OPTIONS`. El proxy debe responder con `Access-Control-Allow-Origin` (el origen de tu app), `Access-Control-Allow-Methods: POST` y `Access-Control-Allow-Headers: Content-Type`. No uses cookies: la app no las envía.

### Tareas

Los esquemas exactos están en `src/system/contract.ts`. Un `QuestDraft` es el borrador de misión de `src/domain/questDraft.ts`.

| `task` | `input` | `result` |
|---|---|---|
| `ping` | `{}` (`context` = `null`) | `{ ok: true, provider?, model? }` |
| `plan_goal` | `{ text }` | `GoalPlan` |
| `revise_plan` | `{ plan: GoalPlan, instruction }` | `{ plan?: GoalPlan, understood: boolean, note }` |
| `suggest_quests` | `{ focus: "gaps" \| "challenge" \| "general", skillId?, topic? }` | `{ drafts: QuestDraft[≤6], note }` |
| `create_exam` | `{ topic, skillId?, recall? }` | `{ draft?: QuestDraft, verified: boolean, note }` (`verified` se ignora) |
| `recommend_resources` | `{ skillId?, topic? }` | `{ resources: Resource[≤12], note }` |
| `analyze_journals` | `{}` | `{ analyzed, findings[≤20], questions[≤6], drafts: QuestDraft[≤4] }` |
| `weekly_insights` | `{ stats: WeeklyStats }` | `{ highlights[≤6], recommendations[≤6] }` |
| `chat` | `{ text, history: [{ role, text }] (≤12) }` | `{ kind: "text", text }` · `{ kind: "goal_proposal", text, plan }` · `{ kind: "quest_suggestions", text, drafts }` · `{ kind: "resources", text, resources }` |

`GoalPlan`:

```ts
{
  goal: { title, description, skillIds: SkillId[1..8], subSkills: [{ skillId, name }] (≤8), targetDays?: 7..730 },
  summary,
  phases: [{ title, description }] (≤8),
  quests: (QuestDraft & { phase?: 0..7, key? })[1..12],
  assumptions: string[≤6],   // lo que se supuso porque el jugador no lo dijo
  notes: string[≤6]          // avisos importantes
}
```

La app descarta cualquier campo `meta` que envíe el proveedor (es interno del planificador local).

Valores válidos:

- `SkillId`: `intelligence`, `physical`, `finance`, `technology`, `social`, `emotional`, `culture`, `strategy`
- `category`: `main`, `daily`, `weekly`, `side`, `special`, `boss`, `exam`
- `difficulty`: `E`, `D`, `C`, `B`, `A`, `S`
- `evaluationMethod`: `research`, `exam`, `open_questions`, `multiple_choice`, `true_false`, `reading_reflection`, `practical`, `project`, `activity_log`, `deliverable`
- Evidencia (`evidenceRequirements[].kind`): `text`, `link`, `image`, `log`, `any`
- Preguntas (`assessment.questions[]`): `multiple_choice` (`options`, `correctIndex`), `true_false` (`correct`), `open` (`keyPoints`)
- `recurrence`: `none`, `daily`, `weekly`
- Recurso (`kind`): `curso`, `libro`, `herramienta`, `guia`, `video`, `comunidad`, `practica`; `url` solo `http://` o `https://`

### Contexto

Con cada tarea (salvo `ping`) viaja un resumen acotado del jugador (`SystemContext`):

- `today` (AAAA-MM-DD), `pace` y `player` (`name`, `level`, `rank`, `totalXp`)
- `skills[8]`: `id`, `level`, `xp`, XP y registros de los últimos 14 días, fecha del último registro y nombres de subhabilidades
- `goals` (≤20): título, skills y estado
- `quests` (≤30 abiertas): título, skill, categoría, dificultad y estado
- `recentLogs` (≤10): skill, fecha, actividad y aprendizaje recortado a 200 caracteres

Nunca se envían evidencias, imágenes, reflexiones completas ni la configuración de la app.

## Proxy de referencia

[`proxy/`](../proxy/README.md) contiene una implementación completa de este protocolo con el SDK oficial de Claude (`claude-opus-5-5` por defecto):

```bash
ant auth login        # o ANTHROPIC_API_KEY en el entorno del servidor / proxy/.env
npm run proxy:build && npm run proxy    # http://127.0.0.1:8787
```

- Reutiliza los esquemas de `src/system/contract.ts` como salida estructurada y valida la respuesta antes de devolverla.
- Comprueba `stop_reason` antes de leer la respuesta y activa por defecto el respaldo en el servidor ante rechazos (`fallbacks: "default"`).
- Aplica CORS por lista de orígenes, acepta peticiones sin origen solo desde la propia máquina, y limita tamaño y frecuencia.
- `ping` comprueba credenciales y modelo sin generar tokens.

## Probar un proxy

En **Profile → THE SYSTEM**: elige «Proxy de IA propio», escribe la URL, pulsa «Probar conexión» (tarea `ping`) y guarda. Si la URL no es válida no se puede guardar. Si el proxy deja de responder, el canal sigue funcionando en modo local y lo indica en cada respuesta.

Ejemplo con `curl`:

```bash
curl -s https://tu-proxy.example.com/life-rpg \
  -H 'Content-Type: application/json' \
  -d '{"protocol":"life-rpg.system/1","task":"ping","input":{},"context":null}'
# → {"result":{"ok":true,"provider":"…"}}
```
