---
name: geeper-blender
description: Trabajo 3D en Geeper con Blender — plantillas de Escenas 3D (py/blender/escena3d.py), Cámara 3D, personajes que hablan, «Todo en 3D», el .blend de una escena («Abrir en Blender» / «Poner mis cambios»), escenas armadas en vivo con el MCP `blender`, scripts bpy y objetos nuevos modelados con Sculta. Fija las reglas de Geeper (Blender 5.2.5, GPU sólo por la cola, US$0) y dice qué skill blender-* cargar para cada cosa. Úsala antes de tocar Blender o bpy en este repo.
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
letrero), modélalo con **Sculta** (carga la skill `sculta` para el lenguaje; MCP `sculta` o CLI
`sculta`) y pásalo a Blender, que pone materiales finales, luz, animación, cámara y render. Sculta no
anima, no tiene rigs ni render real: nada de eso se le pide.

Receta probada (Sculta 0.4.6 → Blender 5.2.5, pasa `qa_check.py`):

```
units("mm")                                   # medidas reales; Blender lo recibe en metros (80 mm → 0,08)
_asa = torus(22, 5) | rot(90,0,0) | move(...)  # piezas auxiliares con _ (no se exportan sueltas)
taza = cyl(40, 95) | shell(4, open_top=true) | add(_asa) | align_z0(0) | smooth(angle=35) | unwrap(angle=45) | mat("ceramica", color=(0.9,0.35,0.2), roughness=0.3)
```

- **Una pieza por cosa que se mueve.** Lo que va pegado, únelo con `add` (si quedan dos piezas que se
  meten una en otra, `--critique` avisa `PART_INTERSECTION` y en el render se ve la costura).
- **`align_z0(0)`**: Sculta centra en el origen; así queda apoyado en el suelo.
- **`unwrap()` siempre** que vaya a llevar textura (Poly Haven o una foto): sin él llega sin mapa UV y
  `qa_check` falla. `smooth()` para lo curvo.
- Exporta y mira: `sculta eval --scene --critique --out pieza.glb --render pieza.png --view iso pieza.sculta`
  (~0,1 s, sólo CPU). Prefiere GLB: el `.blend` de Sculta trae lo mismo.
- En Blender: `bpy.ops.import_scene.gltf(filepath=..., merge_vertices=True)`, con escala 1 y el
  material como Principled BSDF. Los «duplicate verts» que quedan en `qa_check` son las costuras de
  la UV: son normales, no los unas.
- Es GPL-3.0: la app lo usa como programa aparte (igual que Blender), nunca importado ni dentro del
  instalador. La plantilla «Un objeto en 3D» ya lo hace (`src/lib/sculta.ts`, `src/lib/objetos3d.ts`,
  `plantilla_objeto` en `py/blender/escena3d.py`): para sumar un objeto al catálogo, agrega su forma en
  `objetos3d.ts`, su entrada en `OBJETOS_3D` y su miniatura (`scripts/previas-escenas3d.sh objeto-<id>`).

El montaje del video final lo hace Geeper (Hyperframes), no el VSE de Blender: no armes ediciones
en el secuenciador para entregar.

## Antes de decir que terminaste

1. Si cambió geometría: `blender-asset-qa` (`qa_check.py`) y una vista con `look` o `review_shots.py`.
2. Cifras, no adjetivos: objetos, triángulos, cuadros, tamaño de los archivos que escribiste.
3. Si tocaste la app: `pnpm typecheck && pnpm lint` y `pnpm exec vitest run tests/escenas3d.test.ts
   tests/camara3d.test.ts tests/blender-editar.test.ts tests/director3d.test.ts`.
4. Deja al dueño qué probar él con la tarjeta (pasos cortos en la app) y lo que no pudiste comprobar.
