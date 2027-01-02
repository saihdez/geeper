# Plan: qué tomar de cinco herramientas para mejorar Geeper

> Encargo para otro agente (2026-12-10). Reglas del repo: `CLAUDE.md`. Reglas de la renovación:
> `docs/PLAN-RENOVACION.md` §0 (siguen valiendo: pocas opciones a la vista, sin jerga, tuteo).

## 0. Resumen

Ninguna de las cinco se integra como dependencia de Geeper. Tres dan ideas o un método que sí mejora la app.

| Herramienta | Qué es | Decisión | Fase |
|---|---|---|---|
| [Elephant-Goldfish](https://github.com/google/elephant-goldfish-model) (Apache-2.0) | Quien tiene el contexto escribe; quien no lo tiene revisa | **Copiar la idea al producto**: «Segunda mirada» del video. No instalar el plugin | F1 |
| [unslop](https://github.com/heydamir/unslop) (CC BY 4.0) | Skill que detecta y corrige interfaz con aspecto de hecha por IA | **Usarla para una pasada a la interfaz** | F2 |
| [Agent Reach](https://github.com/Panniantong/Agent-Reach) (MIT) | Deja a un agente leer YouTube, Reddit, X, etc. | **No instalar.** Reusar el radar de YouTube que Geeper ya tiene para proponer ideas | F3 |
| [Ponytail](https://github.com/DietrichGebert/ponytail) (MIT) | Reglas para que el agente escriba menos código | **No instalar** (sus hooks corren solos y `nano-coding` ya hace lo mismo). Su criterio va en `NANO` (`src/servicios/shady/texto.ts`) | todas |
| [Superpowers](https://github.com/obra/superpowers) (MIT), [Karpathy Skills](https://github.com/multica-ai/andrej-karpathy-skills) (sin archivo de licencia) | Método de trabajo para agentes | **No instalar** (2026-12-27): repiten las skills de Matt Pocock. De Superpowers, arreglar la causa y parar a los tres intentos va en `NANO` | todas |
| [OpenClaw](https://github.com/openclaw/openclaw), [Hermes Agent](https://github.com/NousResearch/hermes-agent), [Claw Code](https://github.com/ultraworkers/claw-code) | Asistentes y agentes completos | **No instalar** (2026-12-27): repiten al asistente de Geeper y a ShadyAI. Claw Code se presenta como pieza de museo | ninguna |
| [Claude Code Setup](https://claude.com/plugins/claude-code-setup) | Recomienda hooks, skills y MCP para un repo; solo lectura según su ficha | **Opcional**, con permiso del dueño | F4 |

Por qué no Agent Reach: copia sesiones del navegador para entrar a sitios con cuenta, rodea las medidas
antibots (riesgo de bloqueo de la cuenta), se instala haciendo que el agente siga instrucciones bajadas de
internet y envuelve herramientas de terceros. Nada de eso puede ir en una app que se reparte a otros.

## Reglas para quien implemente

- US$0, sin dependencias nuevas, sin push. No se prueba con GPU: typecheck, lint, pruebas y capturas con la
  instancia aislada (`CLAUDE.md`, «Probar sin tocar los datos reales»).
- Antes de instalar cualquier plugin o skill de terceros, o de cambiar `.claude/settings.json`, pide el «sí» del
  dueño. Lee los archivos antes de instalar. Ojo: hay copias de Elephant-Goldfish en otras cuentas; solo vale la
  de `google/`.
- Criterio de código (de Ponytail): reusa lo que ya existe y escribe solo lo que la tarea pide, sin quitar
  validaciones, manejo de errores ni accesibilidad.
- Otra sesión puede estar editando: `test -e` antes de crear y commitea solo lo tuyo.
- Orden: F1, F2, F3. Cada fase es un commit y se puede entregar sola.

## F1 · «Segunda mirada»: alguien que no sabe nada mira tu video

**Problema:** quien hace el video sabe de qué trata y no nota lo que falta. Hoy Geeper revisa la calidad
técnica (`qc.ts`) y las afirmaciones de anuncios (`anuncios/revision.ts`), pero no si el mensaje se entiende.

**Qué hace:** un botón en el asistente del proyecto, junto a «Sugiéreme 3». La IA recibe **solo** lo que se oye
y los textos en pantalla, y responde:

1. De qué trata.
2. Para quién es.
3. Qué te pide que hagas.
4. Hasta 3 cosas que no se entienden.

La persona compara con lo que quería decir. Geeper no pone nota ni cambia nada.

**Cómo:**
- `src/servicios/segunda-mirada.ts`: el pedido y un esquema Zod, con `pedirJson` (`llm-local.ts`). El pedido **no**
  lleva tema, nombre del proyecto, perfil del negocio ni ficha del producto: ese es el punto de la función.
- Los textos del video van delimitados y marcados como datos, no como instrucciones.
- `src/app/api/proyectos/[id]/segunda-mirada/route.ts`, copiando el patrón de `ganchos/route.ts` (el texto sale de
  `escenasEnLinea` + `textoADecir`; si la tarjeta está ocupada, lo dice y no espera).
- Elección de modelo con la misma pieza que las demás secciones (`modelos-ia-tareas.ts`, DECISIONES §41). La nube
  (Nemotron) solo si la persona la elige, y nunca con datos de personas reales (§38).
- Interfaz en `panel-asistente.tsx`, con el aviso de que usa la tarjeta unos segundos. Solo al pulsar.

**Pruebas** (`tests/segunda-mirada.test.ts`, con `ejecutar` y `candado` falsos): el pedido no contiene el tema ni
el perfil; un proyecto sin palabras da un error en palabras simples; una respuesta mal formada falla con claridad.

**Aceptación:** pruebas, `sin-jerga` y capturas a 1440 px y teléfono en verde. Anotar la decisión en
`docs/DECISIONES.md`.

## F2 · Pasada de interfaz con unslop

La interfaz está bastante sobria: no hay brillos de color y casi no hay degradados. Un conteo con `grep`
(sin mirar pantallas) encontró esto:

| Hallazgo | Dónde | Arreglo |
|---|---|---|
| ✨ delante de cada botón de IA, y 🎬 🎨 como adorno | `panel-asistente.tsx:161`, `panel-publicar.tsx:167`, `clips.tsx:262,683`, `chat-asistente.tsx:363`, `form-invitacion.tsx`, `invitacion-avnac.tsx:59` | Texto solo, o un icono de `iconos-secciones.tsx` |
| Texto de 10-11 px | `workflows.tsx:127-132,510`, `form-nuevo.tsx:177,181`, `galeria-efectos.tsx:158`, `editor-proyecto.tsx:202` | Mínimo 12 px (`text-xs`) |
| Degradado morado de muestra | `form-demo.tsx:16` | Colores del tema o del negocio |
| Paleta y letra genéricas | `src/app/globals.css` (`@theme`) | Lo decide la dirección de diseño (abajo) |

Si cambias el texto de «✨ Sugiéreme 3», cambia también la frase que lo cita en `chat-asistente.tsx:259`.

Pasos:
1. Capturas de antes con `scripts/ui/capturas.ts`.
2. Con permiso, clona unslop en una carpeta temporal, lee `SKILL.md` y `scripts/`, e instálala solo para este
   proyecto. No uses su generación de imágenes (es de pago).
3. Corre su auditoría y escribe la dirección en cinco líneas (producto, carácter, mundo, momentos, firma).
   **Para ahí y que el dueño la apruebe:** es una decisión de gusto.
4. Aplica por pasadas (espaciado, color, iconos, textos, letra, composición). Los textos siguen en español con
   tuteo. No quites el ✓ de lo elegido ni los anillos de foco de `globals.css`.
5. Capturas de después y comparación lado a lado para el dueño.

**Aceptación:** `pnpm test` (en especial `a11y-semantica` y `sin-jerga`) en verde, sin desborde en teléfono.
Si copias reglas de unslop al repo, atribúyelas a Damir Sokolovsky (CC BY 4.0).

## F3 · Ideas a partir de lo que se está viendo

**Ya existe:** `src/lib/tendencias.ts` (radar de YouTube con yt-dlp, sin cuenta ni clave), pero solo lo usa Clips
para elegir de qué video sacar clips.

**Qué falta:** en «Nuevo video», un enlace «No sé de qué hablar». Busca el tema o el rubro del negocio y la IA
propone 3 ideas **propias** a partir de los títulos que más se ven. Elegir una rellena el campo del tema.

**Cómo:**
- `radar(consulta, 168, 30)`. Ojo: el radar pide a YouTube los **más recientes** y recién después ordena por
  vistas por hora. Con pocos resultados saldrían videos recién subidos y casi sin vistas. Como hace una consulta
  por video, tarda: muestra que está buscando y deja seguir escribiendo.
- A la IA solo le llegan los títulos, delimitados como datos de terceros. Debe proponer, no copiar títulos.
- El enlace dice antes de pulsar que busca en YouTube y qué palabras envía. Nada se busca solo.
- Si falta el Python de «Clips» (`estudio.ts`), ofrece instalarlo o no muestres el enlace.
- Sin resultados o sin internet: «No pude mirar YouTube ahora», y el campo sigue funcionando.
- Revisa que no sume a la vista más de lo que permite `PLAN-RENOVACION.md` §0.

**Pruebas:** con el radar y la IA falsos (pedido solo con títulos, caso vacío, error de red).

## F4 · Opcional, solo con el «sí» del dueño

Correr Claude Code Setup en el repo y entregar sus recomendaciones **sin aplicarlas**. Compararlas con lo que ya
hay (`.claude/skills`, `.claude/agents/geeper-experto.md`, `.claude/settings.json`). Su código fuente no se revisó.

## Qué no se verificó

- No se leyeron los hooks de Ponytail, los scripts de unslop ni el código de los plugins.
- La tabla de F2 sale de buscar patrones en el código, no de mirar las pantallas.
- Nada se instaló ni se probó.
