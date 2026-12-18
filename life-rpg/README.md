# LIFE RPG — THE AWAKENING

Aplicación web progresiva (PWA), pensada primero para el móvil, que convierte el desarrollo personal en un
juego de rol. Tus objetivos se transforman en misiones, lo que aprendes se registra en diarios por habilidad
y cada avance hay que **demostrarlo** con evidencia y una evaluación antes de recibir experiencia.

Funciona por completo en tu dispositivo, sin cuenta y sin conexión. THE SYSTEM, el guía del juego, trabaja en
**modo local** con reglas y plantillas propias, y lo indica siempre. Si quieres, puedes conectarlo a un proxy
de IA propio; en [proxy/](proxy/README.md) hay uno de referencia que usa Claude. La app nunca contiene ni pide API
keys, y nunca presenta como «IA» una respuesta que no lo es.

## Qué incluye

| Sección | Funciones |
|---|---|
| **HOME** | Nombre, nivel, rango, XP y barra de progreso, las 8 skills, misiones activas de hoy, actividad reciente, diario rápido y el mensaje destacado de THE SYSTEM. |
| **QUESTS** | Misiones MAIN, DAILY, WEEKLY, SIDE, SPECIAL, BOSS y EXAMS. Estados: disponible, aceptada, en curso, entregada, completada, rechazada y archivada. Las misiones pueden ser manuales o propuestas por THE SYSTEM (se aceptan, modifican o rechazan), se pueden vincular a objetivos y repetirse cada día o cada semana. Cada una exige evidencia (texto, enlace, imagen o registro del diario) y una evaluación (rúbrica, examen tipo test, verdadero/falso o preguntas abiertas). |
| **THE SYSTEM** | Recibe objetivos (p. ej. «Quiero mejorar mi inglés y alcanzar un nivel B2»), identifica las skills implicadas, propone un plan de misiones con criterios y dificultad, lo revisa por conversación y lo registra al aprobarlo. Prepara exámenes de bancos verificados y desafíos prácticos, recomienda recursos, analiza los diarios, detecta skills descuidadas y genera un informe semanal. |
| **SKILLS** | INTELLIGENCE, PHYSICAL, FINANCE, TECHNOLOGY, SOCIAL, EMOTIONAL, CULTURE y STRATEGY. Cada una tiene nivel, XP, subhabilidades con tiers, misiones, un diario descriptivo con campos propios, historial y análisis con gráficas. |
| **PROFILE** | Avatar, título, nivel, rango y escalera de rangos, Pruebas de Rango, 20 logros, historial de XP, configuración de THE SYSTEM, preferencias visuales y de sonido, ritmo de progresión, copia de seguridad en JSON validado y reinicio con confirmación escrita. |

## Reglas de progresión

- **El historial de XP es la única fuente de verdad.** Cada recompensa queda registrada con su origen, misión o
  registro, skill, cantidad, fecha y motivo, y tiene una clave única: no se puede cobrar dos veces. El nivel
  general, los niveles de las skills, los Skill Points y el rango se calculan a partir de ese historial.
- **Pulsar «completar» no da XP.** Para recibirla hay que aportar la evidencia mínima de la misión y superar su
  evaluación (nota mínima configurable, 70 por defecto).
- **No se puede acumular XP sin límite.**
  - El diario otorga 10 XP una vez por skill y día, solo en registros de hoy o de ayer, solo si demuestran
    aprendizaje y solo si no repiten uno reciente.
  - Repetir la misma misión en pocos días reduce su XP, y una misma evidencia no sirve para dos misiones.
  - Un examen suspendido obliga a esperar unas horas de repaso antes de reintentarlo.
- **La XP nunca se resta** por descansar ni por inactividad.
- **Rangos E → S.** Cada rango exige hitos (nivel, skills entrenadas, misiones completadas, BOSS o exámenes
  superados, días activos). Al cumplirlos, THE SYSTEM genera una **Prueba de Rango**: una misión BOSS con
  evidencia y evaluación. Solo superarla te asciende.
- El ritmo de progresión (relajado, estándar o exigente) cambia la XP que pide cada nivel; la XP acumulada no cambia.

## Puesta en marcha

Requisitos: Node.js 22.12 o superior.

```bash
npm install
npm run dev        # desarrollo en http://localhost:5173
npm run build      # comprobación de tipos y build de producción en dist/
npm run preview    # sirve la build (PWA instalable y sin conexión)
```

| Script | Qué hace |
|---|---|
| `npm test` | Pruebas unitarias y de integración (Vitest + IndexedDB simulada). |
| `npm run typecheck` | Comprobación de tipos de TypeScript. |
| `npm run e2e` | Recorridos completos en navegador real contra la build ([e2e/README.md](e2e/README.md)). |
| `npm run icons` | Regenera los iconos de la PWA. |
| `npm run proxy:build` · `npm run proxy` | Empaqueta y arranca el proxy de referencia de THE SYSTEM con Claude ([proxy/README.md](proxy/README.md)). |

La app usa rutas relativas y `HashRouter`, así que se puede servir desde cualquier carpeta de un hosting estático.

## Privacidad y datos

- Todo se guarda en IndexedDB, en tu dispositivo. Para conservar el progreso o pasarlo a otro dispositivo, usa
  **PROFILE → Datos y copia de seguridad**.
- Al importar una copia, cada registro se valida con los mismos esquemas que usa la app antes de escribir nada, y
  todo se reemplaza en una sola transacción: o se importa todo o nada. Por seguridad, THE SYSTEM vuelve a modo
  local tras importar.
- En modo remoto, la app solo habla con **tu** proxy. Ese proxy guarda la API key y valida las respuestas antes de
  que se conviertan en misiones. Consulta qué datos se envían y el protocolo en [docs/THE_SYSTEM.md](docs/THE_SYSTEM.md).

## Stack

React 19, TypeScript, Vite, Tailwind CSS 4, Framer Motion, Lucide, Recharts, Dexie (IndexedDB), React Hook Form,
Zod, vite-plugin-pwa y Vitest.

## Documentación

- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md): capas, modelo de datos, flujo de recompensas, THE SYSTEM, PWA y pruebas.
- [docs/THE_SYSTEM.md](docs/THE_SYSTEM.md): modos de THE SYSTEM y protocolo `life-rpg.system/1` para conectar un proveedor de IA.
- [proxy/README.md](proxy/README.md): proxy de referencia de THE SYSTEM con el SDK de Claude (puesta en marcha, configuración y seguridad).
- [e2e/README.md](e2e/README.md): pruebas en navegador real.
