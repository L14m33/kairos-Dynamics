# Arquitectura de LIFE RPG

LIFE RPG es una SPA de React servida como PWA. No tiene backend propio: los datos viven en IndexedDB y la única
red opcional es el proxy de IA que el jugador configure ([THE_SYSTEM.md](THE_SYSTEM.md)).

## Capas

```
src/
  domain/      Reglas puras y esquemas Zod (sin React ni base de datos): progresión, rangos,
               misiones, diario, logros, análisis. Es lo más probado.
  db/          Dexie: tablas, índices y datos base idempotentes (ensureBaseData).
  services/    Casos de uso con transacciones: misiones, diario, XP, rangos, recompensas,
               copias de seguridad, THE SYSTEM. Devuelven eventos; no tocan la UI.
  system/      THE SYSTEM: contrato AIProvider, proveedor local (reglas y plantillas),
               proveedor remoto (proxy propio) y validación de todo lo que llega de fuera.
  state/       Estado derivado compartido (progreso) y cola de celebraciones (rewardBus).
  hooks/       Consultas reactivas (useLiveQuery) y utilidades de UI.
  features/    Pantallas por sección: home, quests, system, skills, profile, journal,
               onboarding, backup.
  components/  UI reutilizable (paneles holográficos, hojas, botones, campos) y piezas de
               juego (overlay de recompensas, insignias, emblemas de rango).
  app/         Arranque (BootGate), guardas de ruta y registro del service worker.
```

Las dependencias van en un solo sentido: `features → services → domain/db`. El dominio no conoce la base de
datos y los servicios no conocen React.

## Datos

Doce tablas en IndexedDB (`src/db/db.ts`): `players`, `settings`, `skills`, `subSkills`, `goals`, `quests`,
`dailyLogs`, `evidence`, `evaluations`, `xpTransactions`, `achievements` y `systemMessages`. Cada registro se valida
con su esquema Zod al crearse y otra vez al importar una copia.

**El historial de XP (`xpTransactions`) es la única fuente de verdad del progreso.** Cada transacción guarda el
origen (misión o diario), la misión o el registro, la evaluación, la skill, la cantidad, la fecha y el motivo. Su
`dedupeKey` es un índice único, así que la misma recompensa no puede insertarse dos veces, tampoco por una carrera
entre pestañas. El nivel general, los niveles de skill, los Skill Points, los tiers y el rango **se derivan**
(`domain/progress.ts`) y nunca se guardan. Por eso cambiar el ritmo de progresión recalcula los niveles sin tocar la
XP, y la XP nunca se resta por inactividad.

## Ciclo de una misión

```
available ──accept──▶ accepted ──(primera evidencia)──▶ in_progress ──submit──▶ submitted ──evaluate──▶ completed
    │                    │                                   │  ▲                 │
    └──reject──▶ rejected ◀───────────reject────────────────┘  └─pause/start─┘   └─withdraw / suspendida → vuelve a en curso
archive / unarchive desde cualquier estado no entregado
```

- `ACTION_FROM` (`domain/questRules.ts`) define qué acción se permite desde cada estado.
- Entregar exige cubrir todos los requisitos de evidencia. El mínimo de evidencias crece con la dificultad, y una
  evidencia (identificada por su huella) no puede reutilizarse en otra misión.
- La evaluación (`evaluateQuest`) combina la rúbrica y, si la misión tiene examen, la nota del examen (70 %). Si la
  nota no llega al mínimo, la misión vuelve a estar en curso: para reintentarla hace falta evidencia nueva o, si
  tiene examen, esperar 12 horas de repaso.
- Las misiones diarias y semanales abren un ciclo nuevo cada día o semana (`renewRecurringQuests`, al arrancar).

## Flujo de recompensas

Toda operación que puede dar XP pasa por `withRewards` (`services/rewardFlow.ts`):

1. Toma una instantánea de los niveles derivados.
2. Ejecuta la operación (evaluar, registrar en el diario, subir un tier…) en su transacción.
3. Calcula las subidas de nivel por diferencia, desbloquea los logros nuevos y genera la Prueba de Rango si se
   acaban de cumplir los hitos (`ensureRankTrial`, idempotente aunque se llame en paralelo).
4. Publica las notificaciones en el canal de THE SYSTEM y devuelve los eventos.

La UI recibe los eventos y los celebra (`useCelebrate` → `rewardBus` → `RewardOverlay`). Al arrancar,
`checkPendingRewards` repite los pasos 3 y 4 sin operación, para cubrir hitos alcanzados sin ganar XP o datos de
versiones anteriores.

**Rangos.** El rango sale de las Pruebas de Rango superadas, no de la XP (`domain/ranks.ts`). Cumplir los hitos de
nivel, skills, misiones, BOSS o exámenes y días activos genera automáticamente **un** intento. Si se archiva, el
jugador puede pedir otro desde el perfil.

## THE SYSTEM

`AIProvider` (`system/contract.ts`) es la única interfaz entre la app y cualquier fuente de planes, misiones o
análisis.

- **`LocalProvider`** (por defecto): reglas y plantillas deterministas (`system/local/`). Comprende el objetivo,
  planifica, prepara exámenes de bancos verificados, propone desafíos y recursos, y genera informes y análisis de los
  diarios. Todas sus respuestas se etiquetan «MODO LOCAL · reglas locales, sin IA», y nunca inventa preguntas de
  examen.
- **`RemoteProvider`**: habla con el proxy del jugador por el protocolo `life-rpg.system/1`. La key vive en el
  proxy; la app rechaza URLs con credenciales. Las respuestas se validan con Zod (`system/validate.ts`), se
  descartan los campos que la app no espera y se fuerza `verified: false` en lo que llega de fuera.
- **Saneado común**: `sanitizePlan` y `sanitizeDrafts` aplican las mismas reglas de diseño (criterios, evidencia
  mínima por dificultad, límites) a todo lo que vaya a convertirse en misión. Nada modifica el progreso sin pasar
  antes por un esquema.
- **Respaldo**: si el proxy falla, la petición se resuelve en modo local y el mensaje lo dice
  («[ MODO LOCAL ] No se pudo usar el proveedor remoto: …»).
- **Proxy de referencia** (`proxy/`, [proxy/README.md](../proxy/README.md)): servidor Node con el SDK oficial de
  Claude. Importa los esquemas de `system/contract.ts` y los usa como salida estructurada, así que el contrato tiene
  una sola fuente. Se empaqueta aparte (`npm run proxy:build` → `dist-proxy/`) y nunca entra en la build de la PWA.

## Copias de seguridad

`services/backupService.ts` exporta todas las tablas en una transacción de lectura, con formato
`life-rpg.backup` v1. La importación trata el archivo como no confiable:

1. Valida cada registro con su esquema y la integridad del conjunto: un jugador, ids únicos, `dedupeKey` sin
   repetir y ninguna sección desconocida.
2. Reemplaza todo en una sola transacción.
3. Fuerza THE SYSTEM a modo local, para que un archivo ajeno no pueda redirigir los diarios a otro servidor.

## PWA y rendimiento

- `vite-plugin-pwa` (Workbox) precarga la app y las fuentes latinas para funcionar sin conexión.
  `PwaUpdatePrompt` registra el service worker, avisa cuando hay una versión nueva y deja que el jugador elija
  cuándo actualizar.
- Las páginas se cargan bajo demanda (`React.lazy`). Las librerías van en chunks propios (`react`, `motion`,
  `data`, `forms`) para que se cacheen entre versiones, y Recharts solo se descarga al abrir el análisis de una
  skill.
- Accesibilidad: hojas y overlay con foco atrapado y Escape, `aria-live` para THE SYSTEM y los avisos, objetivos
  táctiles amplios (todos los botones y chips miden al menos 44 px), movimiento reducido según el sistema o la preferencia, y texto escalable. La revisión
  con axe-core (WCAG 2.2 A/AA y buenas prácticas) sobre las pantallas principales no encontró incumplimientos.

## Pruebas

- **Vitest** (`npm test`): reglas de dominio y servicios contra IndexedDB simulada (fake-indexeddb). Cubre el
  ledger sin duplicados, la evaluación, los límites del diario, los rangos, THE SYSTEM local y remoto (respuestas
  inválidas, tiempos de espera, respaldo), las copias de seguridad y el proxy de referencia (`proxy/__tests__`, con
  el cliente del SDK simulado y una prueba de integración `RemoteProvider` ↔ servidor por HTTP).
- **e2e** (`npm run e2e`): recorridos completos en Chromium contra la build de producción; ver
  [e2e/README.md](../e2e/README.md).
