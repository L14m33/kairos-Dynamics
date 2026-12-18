# Proxy de referencia de THE SYSTEM

Servidor Node pequeño que conecta THE SYSTEM con Claude mediante el SDK oficial (`@anthropic-ai/sdk`). Implementa el protocolo [`life-rpg.system/1`](../docs/THE_SYSTEM.md). Las credenciales de Anthropic se quedan **en el servidor**: la app solo conoce la URL del proxy.

- **Mismos esquemas que la app.** Cada tarea usa como salida estructurada (`output_config.format`) el esquema Zod que luego valida la app (`src/system/contract.ts`). El proxy vuelve a validar la respuesta antes de enviarla y la app lo hace una tercera vez, junto con sus reglas de diseño de misiones.
- **Modelo:** `claude-opus-5-5` por defecto, con `effort` configurable (`medium` por defecto). El pensamiento adaptativo es el comportamiento por defecto de este modelo.
- **Rechazos:** se comprueba `stop_reason` antes de leer la respuesta. Con `fallbacks: "default"` (beta `server-side-fallback-2026-07-01`, activo por defecto) la API reintenta en el servidor con el modelo de respaldo que recomienda Anthropic. Si toda la cadena rechaza, la app recibe `{ "error": …, "refused": true }` y responde en modo local diciéndolo.
- **Sin coste en `ping`:** «Probar conexión» consulta el modelo (`GET /v1/models/{id}`) para comprobar credenciales y acceso, sin generar tokens.
- **Privacidad:** los registros del proxy guardan solo metadatos (tarea, estado, duración, modelo y tokens). Nunca guardan el contexto, la entrada ni la respuesta.

## Puesta en marcha

Necesitas Node 22.12+ y una cuenta de la Claude Console (distinta de claude.ai).

```bash
npm install
ant auth login              # inicio de sesión en el navegador; o bien define ANTHROPIC_API_KEY
npm run proxy:build         # empaqueta proxy/ con los esquemas de la app → dist-proxy/server.js
npm run proxy               # escucha en http://127.0.0.1:8787
```

Si prefieres una API key, ponla en `proxy/.env`, que está ignorado por git (parte de `proxy/.env.example`), o en el entorno del servidor. **Nunca** la pongas en la app ni en la URL del proxy.

Después, en la app: **Profile → THE SYSTEM → Proxy de IA propio**. Escribe `http://127.0.0.1:8787/`, pulsa «Probar conexión» y guarda. Sube el tiempo de espera a 90–120 s: generar un plan completo puede tardar más de los 30 s por defecto.

## Configuración (variables de entorno)

| Variable | Por defecto | Qué hace |
|---|---|---|
| `ANTHROPIC_API_KEY` | — | Clave de la API. Opcional si usas `ant auth login`. |
| `HOST` | `127.0.0.1` | Interfaz de escucha. |
| `PORT` | `8787` | Puerto. |
| `LIFE_RPG_ALLOWED_ORIGINS` | `http://localhost:5173,http://localhost:4173` | Orígenes exactos de la app, separados por comas. Para la app publicada, añade su origen (p. ej. `https://tu-usuario.github.io`). No se admite `*`. |
| `LIFE_RPG_MODEL` | `claude-opus-5-5` | Modelo. |
| `LIFE_RPG_EFFORT` | `medium` | `low`, `medium`, `high`, `xhigh` o `max`. Más alto implica respuestas más cuidadas, más lentas y más caras. |
| `LIFE_RPG_FALLBACKS` | `default` | `off` desactiva el respaldo en el servidor ante rechazos. |
| `LIFE_RPG_MAX_TOKENS` | `16000` | Tope de tokens de salida por respuesta (1024–64000). |
| `LIFE_RPG_RATE_LIMIT` | `30` | Peticiones permitidas por dirección cada 10 minutos. |

## Seguridad

- **CORS** solo autoriza los orígenes de la lista. Una petición sin cabecera `Origin` (curl, scripts) solo se acepta desde la propia máquina.
- CORS protege frente a otras webs, **no** frente a otros programas. Si expones el proxy fuera de `localhost`, ponlo detrás de HTTPS y de un control de acceso: una red privada (VPN o tailnet) o un acceso con inicio de sesión delante del proxy. Si no, cualquiera que conozca la URL podría gastar tu cuota.
- Antes de llamar al modelo se valida todo: protocolo, tarea, `input` y contexto. También hay un límite de tamaño (256 KB) y un límite de peticiones.
- La XP nunca viene del modelo, y los exámenes que genera nunca son «verificados» (`verified` se fuerza a `false`).

## Pruebas

```bash
npm test                    # incluye proxy/__tests__ (cliente del SDK simulado)
npm run build && npm run e2e -- remote
```

Las pruebas sustituyen el cliente del SDK por uno simulado, porque no pueden usar una clave real. Comprueban:

- que la petición lleva el modelo, el `effort`, la salida estructurada y los fallbacks;
- el manejo de rechazos, de `max_tokens` y de JSON o esquemas inválidos;
- los errores del SDK, CORS, el límite de peticiones y la configuración;
- la integración real `RemoteProvider` (app) ↔ servidor del proxy por HTTP.

El recorrido e2e `remote` hace lo mismo en Chromium: CORS, prueba de conexión, un plan etiquetado como IA que se acepta y un rechazo que vuelve a modo local. Ninguna de estas pruebas llama a la API real de Anthropic.

## Piezas

```
proxy/server.ts    Configuración por entorno y servidor node:http
proxy/handler.ts   Protocolo: CORS, límites y validación de la petición
proxy/claude.ts    Llamada a Claude (streaming + finalMessage), rechazos y errores tipados del SDK
proxy/tasks.ts     Tareas: esquema de entrada, esquema de salida (el de la app) e instrucciones
proxy/prompt.ts    Instrucciones de sistema de THE SYSTEM (fijas, sin datos del jugador)
```
