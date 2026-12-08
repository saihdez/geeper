# Código de terceros en py/

## Bodila51/gtavi-claudecode (commit dd95d39)

- `py/facecam.py`: copia de `scripts/facecam.py` (sólo cambia cómo se encuentra el modelo).
- `py/reencuadre.py`: el layout react y `game_offset` vienen de `scripts/cut.py`.
- `src/lib/momentos.ts`: puntaje de momentos portado a TypeScript desde `scripts/moments.py`.

```
MIT License

Copyright (c) 2026 Bodila51

Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
```

## YuNet (opencv_zoo, `face_detection_yunet_2023mar.onnx`)

MIT (OpenCV Zoo). Se descarga una vez a `~/.cache/geeper/modelos` y se verifica por sha256.

## Blender (escenas 3D, `py/blender/`)

`py/blender/escena3d.py` es código propio que corre dentro de Blender (GPL-2.0-or-later). Blender no viaja
con Geeper: se baja de blender.org al instalarlo y corre como programa aparte. Los videos que produce son de
quien los hace (la licencia de Blender no alcanza a lo que se crea con él).

## Poly Haven: «Studio Small 09» (Sergej Majboroda)

CC0. HDRI de 1k para la luz y los reflejos de las escenas 3D; se baja al instalar Blender y se verifica por
sha256 (`src/lib/blender.ts`). `py/blender/muestras/` (frasco y logo de ejemplo) son propios.

## Poly Haven: lugares, fotos, texturas y modelos

CC0, cada uno de su autor (el de los lugares se muestra al elegirlo). No viajan con Geeper: se bajan de la
API pública de Poly Haven sólo cuando la persona elige uno (lugar en 360° de 4k, ~25 MB; foto ~12 MB;
textura de 1k ~0,5 MB; modelo glTF de 1k entre 0,5 y 3 MB), se verifican por md5 y quedan en
`<datos>/polyhaven/` (`src/lib/polyhaven.ts`). Las condiciones de su API piden nombrar a Poly Haven donde
se elige: lo hace `CREDITO_POLYHAVEN`.

## Depth Anything V2 Small (cámara 3D)

Apache-2.0 (Lihe Yang y otros; ONNX de `onnx-community/depth-anything-v2-small`, revisión fijada). Lo corre
`py/profundidad.py` con onnxruntime (MIT, Microsoft) en CPU; se baja una vez a la carpeta de modelos y se verifica
por SHA-256 (`src/lib/profundidad.ts`). Sólo la versión Small: Base y Large no permiten uso comercial.


## Jakeschincariol/console-skill (commit a508929)

MIT (Jake Schincariol, texto en `py/consola/LICENSE`). `py/consola/iso.py`, `tim2.py` y `vag.py` son copias sin
cambios de `console-reverse/iso.py`, `console-graphics/tim2.py` y `console-sound/vag.py`: leen la imagen del disco
de un juego de PS2 propio, pasan sus texturas TIM2 a PNG y su audio VAG a WAV, y de vuelta. Sólo biblioteca
estándar de Python. Las usa `py/recursos_consola.py` («Juegos» → «Tus juegos de consola»).
