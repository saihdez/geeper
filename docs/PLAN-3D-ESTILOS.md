# Plan: escenas 3D con estilo de juego antiguo y videos explicativos (2026-12-10)

Para el agente que lo implemente. Origen: cuatro capturas de videos (lista de herramientas para juegos,
«de cubos a escena de cine en 8 pasos» y un mapache explicador hecho en 3D de pocos polígonos). Antes de
empezar lee `CLAUDE.md` y `docs/DECISIONES.md` §26.

## Antes de tocar nada

Hay otros dos planes del mismo día: `docs/PLAN-VISUALaES.md` y `docs/PLAN-REPOS.md`. Éste **no los repite**.
`PLAN-VISUALES` (fases 3, 6 y 7) edita los mismos archivos que éste (`escena3d.py`,
`escenas3d-catalogo.ts`, `escenas3d.ts`): no pongas a dos agentes a la vez sobre ellos.

Ya cubierto allí, no lo hagas aquí: brillo y aberración en la vista previa (F1), efectos 2D animados como
fuego o lluvia en pixel art (F4), física (F6), fondos nuevos (F7).

## Qué se toma de las capturas

| Captura | Idea | Fase |
|---|---|---|
| Mapache: pocos polígonos, texturas de 64 px, 270×480, temblor y tramado | Aspecto «Juego antiguo» para las escenas 3D | E1 |
| Mapache con traje en un patio | Personaje y escenario nuevos | E2 |
| Cartel con la lista y «una pose en cada frase» | El personaje explica por puntos | E3 |
| «Ábrelo y rotula una parte» | Plantilla «Por dentro» | E4 |
| Escalera luz → niebla → lluvia → acabado | Ambiente de la escena | E5 |
| «De aquí a aquí» en 8 capas | Video «Cómo se arma» (opcional) | E6 |

De la lista de juegos **no se toma nada**: Terrain3D y Voxel Tools son para Godot y Recast es para que
caminen personajes de un juego; «Juegos» de Geeper es Phaser 2D. Jolt es física y ya está resuelta con
Blender (PLAN-VISUALES F6). Effekseer duplica la F4 de ese plan. Las «otras cinco» no se ven en la captura.

El mapache de la captura está hecho en three.js en un HTML. **No** se añade three.js: todo se hace con las
plantillas de Blender que ya existen. Es una referencia de estilo: el personaje y los textos son propios.

## Reglas

- US$0, sin dependencias nuevas, sin push. Textos en español con tuteo y sin jerga («pocos polígonos»,
  «tramado» o «shader» no salen en pantalla).
- Sin GPU. Se verifica con pruebas y con `scripts/previas-escenas3d.sh` o
  `GEEPER_BLENDER_DISPOSITIVO=cpu` y `GEEPER_BLENDER_ESCALA`.
- Campos nuevos de `Pedido3d` siempre con `default`: una escena guardada debe salir igual que antes.
- Semilla fija: dos corridas dan los mismos cuadros.
- Skills útiles: `geeper-blender`, `blender-stylized-npr`, `blender-geometry-nodes`,
  `blender-weather-fx`, `blender-time-of-day`, `blender-asset-qa`.
- Cada fase es un commit que funciona solo. Orden: E1, E2, E3. E4 a E6 son independientes entre sí.

## E1. Aspecto «Juego antiguo» (lo que más aporta, esfuerzo medio)

Campo `acabado: "normal" | "retro"` (por defecto `normal`). En pantalla: «Aspecto: Normal / Juego antiguo»,
con miniatura. Es distinto de `estilo` (el material). Vale para todas las plantillas.

En `py/blender/escena3d.py`, un paso que corre **después** de armar la plantilla, para no tocar cada una:

1. Caras planas (`use_smooth = False`) y menos segmentos en las formas redondas.
2. Texturas de 64×64 pintadas con código, interpolación `Closest`.
3. Resolución del 25 % (`escala` ya existe: 1080×1920 da 270×480) y `filter_size` mínimo para no suavizar.
4. Temblor: los vértices se ajustan a una rejilla en cada cuadro, con un modificador de Geometry Nodes para
   que también quede en el `.blend` de «Abrir en Blender». Comprueba que se vea en objetos que sólo se
   mueven como objeto (hay que ajustar en coordenadas del mundo).

En `src/servicios/escenas3d.ts` (`argsVideo3d` y `guardarSalidas3d`):

- Pocos colores con tramado (`palettegen` + `paletteuse=dither=bayer`) y **después** ampliar con
  `flags=neighbor` al tamaño normal. Así el video final mide lo mismo que hoy.
- Igual para la portada y la imagen fija. Prueba con CRF y `-tune animation` que H.264 no borre el tramado.
- Fondo transparente: sólo ampliar, sin tramado.

Cuidado: a 270 px de ancho las letras chicas no se leen. En `retro`, fija un alto mínimo de letra
(unos 14 px del cuadro chico) y revisa con las plantillas de texto, datos y producto.

Hecho cuando: `tests/escenas3d.test.ts` cubre el campo y los argumentos de ffmpeg (con `normal` quedan
idénticos), y hay muestras retro en CPU de `personaje`, `texto` y `datos` revisadas a ojo.

## E2. Personaje «Mapache» y escenario «Patio» (esfuerzo medio)

- `PERSONAJES_3D` y `personaje3d.py`: `mapache` (antifaz, orejas, cola, traje del color de detalle). Debe
  cumplir lo mismo que usan `animar` y `boca_en`: `cabeza`, `ojos`, `pupilas`, `brazos` y boca con las
  nueve formas de Rhubarb. Unos pocos cientos de triángulos.
- Campo `escenario: "liso" | "patio"` (por defecto `liso`): cerca, pasto y cielo hechos con código.
- Miniaturas nuevas con `scripts/previas-escenas3d.sh`.

Hecho cuando: el mapache habla en una muestra en CPU, sin piezas sueltas ni caras que parpadeen
(`blender-asset-qa`).

## E3. Explica por puntos: cartel y una pose por frase (esfuerzo medio)

- Campo `puntos`: hasta 6 líneas cortas. Salen en un cartel y se resalta la que se está diciendo.
- Los tiempos salen de las frases: con voz de Kokoro, sintetiza frase por frase y une los audios (tiempos
  exactos); con grabación subida, usa los silencios de las formas de boca (`X` de 0,25 s o más).
- `animar`: una pose distinta por frase (señalar el cartel, brazos abiertos, mano en el mentón, celebrar),
  sin repetir la anterior y volviendo suave a reposo. Sin `puntos` ni frases, se anima como hoy.
- En vertical, el cartel arriba y el personaje abajo; que no queden bajo los botones de las redes.

Hecho cuando: una prueba pura calcula los tiempos de cada frase y hay una muestra con 3 puntos.

## E4. Plantilla «Por dentro» (esfuerzo medio)

La persona escribe de 2 a 5 capas (nombre y color): pastel, colchón, hamburguesa, filtro. El bloque se
abre en vista separada y cada capa recibe su rótulo, una por una. Segunda variante: cortar por la mitad un
objeto de «Un objeto en 3D». La interfaz dice que es un **esquema**, no el producto real. Nada se inventa.

Hecho cuando: `tests/escenas3d.test.ts` cubre la plantilla, los rótulos no se pisan con 5 capas y nombres
largos, y hay muestra en CPU.

## E5. Ambiente (esfuerzo medio)

Campo `ambiente: "ninguno" | "atardecer" | "noche" | "niebla" | "lluvia"` para `personaje`, `producto`,
`objeto` y `texto`. Luz y cielo primero; lluvia en bucle y suelo mojado después. La niebla con volumen es
cara en Cycles: mide en CPU y, si dobla el tiempo, usa planos translúcidos. El resplandor y la viñeta se
hacen con ffmpeg, no con el compositor de Blender. Actualiza `minutosEstimados` si cambia el tiempo.

Hecho cuando: hay una muestra por ambiente, el texto se lee en todas y el tiempo en CPU queda anotado.

## E6. Opcional: video «Cómo se arma»

La misma escena en etapas (forma gris, color, textura, sombras, luz, niebla, lluvia, acabado), con la
lista al costado y la etapa actual resaltada. Se dibuja cada tramo de cuadros con sus ajustes y la cámara
no cambia. Hazlo sólo después de E1 y E5, y pregunta al dueño si lo quiere.

## Al terminar cada fase

`pnpm typecheck && pnpm lint && pnpm test`; capturas a 1440 px y teléfono; anota en `docs/DECISIONES.md`
(comprueba el último número: los otros planes también agregan secciones) y deja al dueño en 3 o 4 pasos qué
probar con la tarjeta, incluido cuánto tarda una escena retro comparada con una normal.

## Sin verificar

Nada de esto se ejecutó. No se midió cuánto tarda el aspecto retro ni el ambiente, ni se probó el temblor
con Geometry Nodes en Blender 5.2.5, ni cómo queda el tramado después de H.264.
