# Pruebas e2e (navegador real)

Recorridos completos de LIFE RPG en Chromium contra la **build de producción** (`vite preview`), con
la base de datos real (IndexedDB) y el service worker activo. Cada recorrido falla también si aparece
cualquier error o aviso inesperado en la consola.

| Recorrido | Qué comprueba |
|---|---|
| `quests` | Objetivo → misión → aceptar → evidencia (texto, enlace, imagen comprimida, registro) → entregar → evaluar con rúbrica → XP → nivel → HOME → persistencia; evaluación suspendida y reintento con evidencia nueva; 360 px. |
| `system` | THE SYSTEM en modo local: objetivo «inglés B2» → plan → revisión → aceptar; informes, skills descuidadas, análisis de diarios, exámenes de banco verificado (y negativa a inventar preguntas), desafíos, recursos; proxy remoto caído → respaldo local claramente etiquetado. |
| `weekly-report` | El informe semanal automático se genera una sola vez por semana. |
| `ranks` | Con los hitos del rango D cumplidos, la Prueba de Rango aparece al arrancar (overlay con trampa de foco, aviso en THE SYSTEM, sin duplicados), se acepta, se entrega con evidencia, se evalúa → RANK UP; historial de XP y filtros. |
| `backup` | Restaurar en un dispositivo nuevo desde el despertar, rechazo de archivos manipulados, exportar, reiniciar con confirmación escrita, importar reemplazando datos (THE SYSTEM vuelve a modo local). |
| `remote` | THE SYSTEM contra el proxy de referencia (`dist-proxy`, se empaqueta solo): CORS, «Probar conexión», plan generado por el proveedor, validado y etiquetado como IA, aceptar el plan, un rechazo del modelo que vuelve a modo local diciéndolo, y ninguna credencial en las peticiones del navegador. Solo el cliente de la API de Anthropic está simulado, dentro de la prueba. |

## Requisitos

Playwright está en `devDependencies`. El navegador Chromium se instala una sola vez:

```bash
npm install
npx playwright install chromium
```

Si el entorno ya trae Chromium (p. ej. una imagen con Playwright preinstalado), el paso de `install` no hace falta.

## Ejecutar

```bash
npm run build
npm run e2e                 # todos
npm run e2e -- ranks backup # solo algunos
E2E_BASE=http://localhost:4173/ npm run e2e   # reutiliza un servidor ya en marcha
```

`run-all.cjs` genera primero los datos de prueba (`npm run e2e:fixtures`): una copia de seguridad
realista creada con los **servicios reales** de la app (misiones completadas con evidencia y
evaluación, registros del diario en días distintos), en el mismo formato que «Exportar copia».

Las capturas de cada paso y de cada fallo quedan en `e2e/output/` (ignorado por git).
