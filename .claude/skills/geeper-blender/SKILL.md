---
name: geeper-blender
description: Trabajo 3D en Geeper con Blender — plantillas de Escenas 3D (py/blender/escena3d.py), Cámara 3D, personajes que hablan, «Todo en 3D», el .blend de una escena («Abrir en Blender» / «Poner mis cambios»), escenas armadas en vivo con el MCP `blender` y scripts bpy. Fija las reglas de Geeper (Blender 5.2.5, GPU sólo por la cola, US$0) y dice qué skill blender-* cargar para cada cosa. Úsala antes de tocar Blender o bpy en este repo.
---

# Blender en Geeper

Las skills `blender-*` (colección MIT de el4cteo, más `blender-motion-state-inspection` de ECC) están
instaladas para el usuario en `~/.claude/skills`. Esta skill las conecta con Geeper: **carga primero
`blender-core`** y después la del tema (tabla de abajo). Cuando una regla de ellas choca con las de
aquí, **mandan las de Geeper**.

## Reglas de Geeper que mandan sobre las skills blender-*

1. **Blender 5.2.5 LTS, versión fija.** Es el `blender` del PATH (`~/dev/video-tools/blender/actual`);
   `run_in_blender.py` lo encuentra solo. Las skills hablan de 5.3: lo que es sólo de 5.3 (pila de
   efectos del compositor, VSE `RIPPLE`, opciones de imagen comprimida del glTF) no existe aquí.
   Ante la duda, mira `bpy.app.version`. No subas la versión de Blender sin el dueño (`src/lib/blender.ts`).
2. **La GPU no se usa para probar.** Nada de `render_batch.py`, `scene.cycles.device = "GPU"` ni
   renders de EEVEE a mano. Para probar:
   - `CUDA_VISIBLE_DEVICES= python3 ~/.claude/skills/blender-core/scripts/run_in_blender.py ...`
     (también para `env_report.py`, que lista las GPU).
   - Cycles en CPU o Workbench, resolución chica y pocos cuadros. `review_shots.py` ya usa Workbench.
   - En la app: `GEEPER_BLENDER_DISPOSITIVO=cpu GEEPER_BLENDER_ESCALA=25` y el candado falso
     (`GPU_LOCK=/tmp/gpu-falso.lock`, ver CLAUDE.md «Probar»). Muestras: `scripts/previas-escenas3d.sh` (CPU).
   - El render de verdad va por la cola (`escena3d.crear`, `camara3d.generar`, `blender.rehacer`) o
     por `blender-video`, que pasa por `gpu-lock`. Lo lanza la persona; tú no.
3. **El código de la app no importa nada de `~/.claude/skills`.** Esas skills no viajan con Geeper ni
   están en Windows/macOS. Si un patrón sirve para la app, escríbelo en `py/blender/` (con un
   comentario de origen si copias código: MIT, el4cteo/blender-skills) y pruébalo en `tests/`.
   Geeper corre Blender sólo en modo fondo con `--factory-startup` (sin complementos).
4. **US$0.** Del MCP `blender`: sí `execute_blender_code`, `get_scene_info`, `look` y Poly Haven
   (`search_assets`/`import_asset`). **No** `generate_3d` ni `generate_gaussian_world` (Meshy, Tripo,
   Rodin, World Labs, Hunyuan: gastan créditos). Sketchfab sólo si el dueño puso su clave y lo pide.
5. **Datos reales intocables.** No abras ni guardes `.blend` de `~/geeper-data/`. Copia el archivo a
   la carpeta de pruebas (o usa `GEEPER_DATA=/tmp/geeper-prueba`) y trabaja sobre la copia.
6. **Sesión en vivo = la Blender de la persona.** El puente del MCP sólo existe con la ventana
   abierta (`blender`); no abras ventanas tú. No borres lo que no creaste; guarda una copia antes de
   cambios grandes (`save_as_mainfile(copy=True)`).

## Qué skill cargar

| En Geeper vas a… | Skills |
|---|---|
| Crear o mejorar una plantilla de Escenas 3D (`py/blender/escena3d.py`, `escenas3d-catalogo.ts`) | `blender-core` → `blender-lighting-lookdev`, `blender-pbr-materials`, `blender-animation` |
| Título o logo en 3D (texto, SVG importado, biseles) | `blender-hardsurface-modeling`, `blender-pbr-materials` |
| Producto en un pedestal o en un lugar real (HDRI de Poly Haven) | `blender-workflow-recipes` (turntable de producto), `blender-lighting-lookdev` |
| Personajes que hablan (`py/blender/personaje3d.py`, Rhubarb) | `blender-facial-shapekeys` (visemas), `blender-character-rigging`, `blender-motion-state-inspection` |
| Fondos en movimiento, partículas, confeti | `blender-geometry-nodes`, `blender-weather-fx`, `blender-simulation` |
| Estilo dibujado o de caricatura | `blender-stylized-npr` |
| Ambiente: atardecer, noche, niebla | `blender-time-of-day` |
| Cámara 3D sobre fotos (`py/blender/camara3d.py`) o seguir la cámara de un video | `blender-video-editing` (tracking), `blender-lighting-lookdev` (lentes, desenfoque) |
| Render y salida (motor, muestras, color AgX, MP4/PNG con alfa) | `blender-rendering`, con la regla 2 |
| Redibujar un `.blend` editado (`py/blender/render_blend.py`) | `blender-pipeline-automation`, `blender-scene-setup` |
| Modelo bajado o importado que llega mal | `blender-asset-qa`, `blender-retopology-uv`, `blender-game-optimization` |
| Exportar a web (GLB) | `blender-export-pipelines` |

## Objetos nuevos: Sculta modela, Blender hace el resto

Si la escena necesita un objeto rígido que no está en Poly Haven (taza, caja, pieza, engranaje,
letrero), modélalo con **Sculta** (MCP `sculta` o CLI `sculta`; `sculta spec` da el lenguaje) y
pásalo a Blender, que pone materiales finales, luz, animación, cámara y render. Sculta no anima,
no tiene rigs ni render real: nada de eso se le pide.

- `units("mm")` y medidas reales; Blender lo recibe en metros (80 mm → 0,08).
- Nombra las piezas intermedias con `_` (`_asa = …`) o `--scene` también las exporta sueltas.
- Exporta GLB (`sculta eval --scene --out pieza.glb pieza.sculta`) o `.blend`, mira la vista previa
  (`--render pieza.png --view iso`) e impórtalo con `bpy.ops.import_scene.gltf`.
- Es GPL-3.0: sirve como herramienta del agente; **no** se empaqueta ni se llama desde la app.

El montaje del video final lo hace Geeper (Hyperframes), no el VSE de Blender: no armes ediciones
en el secuenciador para entregar.

## Antes de decir que terminaste

1. Si cambió geometría: `blender-asset-qa` (`qa_check.py`) y una vista con `look` o `review_shots.py`.
2. Cifras, no adjetivos: objetos, triángulos, cuadros, tamaño de los archivos que escribiste.
3. Si tocaste la app: `pnpm typecheck && pnpm lint` y `pnpm exec vitest run tests/escenas3d.test.ts
   tests/camara3d.test.ts tests/blender-editar.test.ts tests/director3d.test.ts`.
4. Deja al dueño qué probar él con la tarjeta (pasos cortos en la app) y lo que no pudiste comprobar.
