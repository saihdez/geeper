# Plan: modelos hiperrealistas y prompts para avatares (2026-12-18)

Para el agente que lo implemente. Origen: la persona quiere saber si vale la pena pagar US$17 por el curso de
HyperModels («El Sistema Paso a Paso Para Crear y Monetizar Influencers IA») o si basta con un plan propio,
y pide las dos cosas en un solo pedido: primero **todo lo que falta implementar en Geeper** para llegar a una
modelo hiperrealista, después los **prompts listos** (incluido el bloque adulto/sugerente) para avatares y video.
Antes de empezar lee `CLAUDE.md`.

## Objetivo

Que un retrato generado aquí se vea como una foto real (piel con poros, luz creíble, lente y cámara reales),
que esa misma cara aguante retoques, encuadres, hablar a cámara y acciones sin cambiar de persona, y que la
persona tenga los prompts escritos para copiar y pegar. Sin pagar nada y sin depender del curso.

## Reglas de este plan

- US$0 al mes: todo entra con Wan2GP y lo que ya está en esta PC. Ningún servicio nuevo, ninguna API paga.
- Nada de GPU para probar: pruebas unitarias y `wgp.py --dry-run` (`probarWan2gp`). La primera generación real
  necesita permiso de la persona (Windows se reinicia sin aviso).
- Todo apagado por defecto: un avatar ya guardado se regenera igual que antes. Los campos nuevos son opcionales.
- Textos en español con tuteo, palabras simples, sin nombres técnicos a la vista. Al modelo va el prompt en inglés.
- Cada fase es un commit (o varios) que funciona solo. Sin push: ShadyAI guarda los cambios.
- Otra sesión edita este repo a la vez: mira `git status` y `git log` antes de empezar, y `test -e` antes de crear
  un archivo.
- Los prompts nuevos salen del propio código (funciones puras), no de un texto pegado en la interfaz: así las
  pruebas los cubren y no se desincronizan.

Base revisada: rama `shady/aeac9b46be`, commit `99b7888`.

## Por qué esto cubre el curso (y qué no)

| Lo que promete la página | Aquí está hoy | Qué falta |
|---|---|---|
| «Crear a la modelo perfecta con guías plug-and-play» | Retrato desde descripción o foto, 4 tomas (`src/lib/avatares.ts`) | El estilo hiperrealista y el negativo (fase 1), elegir un modelo más realista (fase 2) |
| «Consistencia de la modelo» | Qwen Edit conserva la identidad; multi-referencia ya existe en `ajustesEdicion` pero no se usa | Kit de poses y varias referencias a la vista (fase 5) |
| «Contenido viral, estrategia, tráfico» | Geeper ya escribe y publica (`redes/`, plataforma-mapa) | No es del modelo: es calendario y métricas. Fuera de este plan |
| «Monetizar» | Publicar y medir está; cobrar no | Suscripciones/pagos: fuera de este plan |

El curso aporta curaduría y orden, no un motor. El riesgo económico son US$17; el riesgo real es comprarlo sin
haber hecho la prueba. Recomendación igual que en la conversación: 7–14 días con esto y 10–20 piezas publicadas
antes de decidir.

## Parte 1. Lo que falta implementar en Geeper

### Fase 1. Estilo «Hiperreal» con prompt negativo (esfuerzo bajo, sin GPU) — HECHO

Los retratos hoy no tienen prompt negativo: el aspecto de plástico («waxy skin», piel airbrushed) se pelea sólo
en positivo. Los videos sí lo hacen (`NEGATIVO_REALISTA` en `src/lib/setup-video.ts`, que además sabe quitar
«blurry» cuando se pide desenfoque). Este estilo sigue ese patrón.

- `src/lib/avatares.ts`: nuevo estilo `hiperreal` (nombre «Hiperreal», detalle «Se le ven los poros, como una foto real»)
  con `prompt` anti-plástico y su propia `luz`; exportar `NEGATIVO_RETRATO` y hacer que `ajustesRetratos` lo ponga
  en `negative_prompt`. En Z-Image el negativo sí se aplica (es la ruta de imagen, no la de Wan).
- `src/servicios/actuar.ts`: `estiloDe()` sólo reconoce «realista»; el estilo nuevo tiene que llegar igual a los prompts
  de pose y de composición.
- Claves nuevas en **los dos** `mensajes/{es,en}/frases/datos.json` (paridad obligada, una clave por línea).
- Pruebas en `tests/avatares.test.ts`; ayuda de estilos en `scripts/avatar.ts`.

Hecho cuando: pasan `tests/avatares.test.ts`, `tests/actuar.test.ts` e `tests/idiomas.test.ts`.

### Fase 2. Elegir el modelo de retrato (esfuerzo medio, sin GPU) — HECHO

El retrato está fijado a Z-Image Turbo (`MODELO_RETRATO`). El catálogo de imagen ya tiene una opción más
realista: `qwen2512` («Qwen Image 2512», Apache-2.0, LoRA Lightning de 8 pasos, ~45 s por imagen, 21 GB).

- `src/lib/avatares.ts`: campo opcional `modelo` en `Pedido`, validado con `esModeloImagen` de
  `src/lib/modelos-imagen.ts`. `ajustesRetratos(p, cantidad)` pasa a usar `ajustesImagen(id, prompt, formato, semilla)`
  cuando hay modelo; sin él, el comportamiento de hoy (Z-Image, 4 tomas). Guardar el modelo elegido en `avatar.json`
  para que «regenerar» no cambie la cara de otra forma.
- Ojo con lo que cambia: otros tamaños (`928x1664` en 9:16), 8 pasos, sin `batch_size` (un pedido por toma) y
  licencia distinta → actualizar el texto de licencia del avatar.
- UI: selector dentro de `<SoloAvanzado>` en `src/components/avatares.tsx`, alimentado por el GET de
  `src/app/api/avatares/route.ts` con los modelos del grupo «realistas» (`nombreOpcionImagen`). Terminal: `--modelo`.
- Regenerar el mapa visible: `pnpm plataforma:mapa`.

Hecho cuando: una prueba muestra que sin modelo se generan 4 tomas en Z-Image y que con `qwen2512` sale un solo
pedido con sus pasos y su resolución; `--dry-run` valida los dos casos.

Notas de lo hecho (se desvía un poco del plan, a propósito):

- La lista la da `modelosRetrato()` (`src/lib/modelos-imagen.ts`, función pura): sólo las realistas y de esta PC,
  del más rápido al más lento. El selector es el `<SelectorModelo tarea="retrato" />` que ya estaba en la página;
  `TAREAS_IA.retrato` pasa de «fijo» a «imagen», así no hace falta un GET nuevo ni claves nuevas.
- Con modelo salen **4 pedidos** (uno por toma, semillas distintas), no uno solo: esos perfiles dibujan una imagen
  por llamada. Van como lote (`generarImagenesLote`); sin modelo sigue el pedido único con `batch_size`.
- Sin prompt negativo en esa ruta (los perfiles no lo aplican; `ACABADO_IMAGEN` ya quita letras y marcas).
- El modelo se lee en el servidor desde la elección guardada (`imagenElegida("retrato")`), no del formulario: así
  «Hacer otras 4» no cambia de modelo. Con foto manda Qwen Edit.
- `pnpm plataforma:mapa` no hizo falta: `plataforma-mapa.ts` y `PLATAFORMA.md` no cambian (`tests/conocimiento.test.ts`).
- Falta probar en la PC: generación real con permiso de GPU y capturas de la página.

### Fase 3. Ampliar y detallar el rostro aquí (esfuerzo medio, sin GPU) — HECHO

Hoy Geeper no amplía ni detallado rostros: un retrato de 832×1216 se estira en el video y `qc.ts` avisa cuando
se pasa de 2× (`AMPLIACION_MAX`). Wan2GP ya trae los pasos, sólo hay que usarlos.

- **Lanczos** (`postprocessing/lanczos/wgp_bridge.py`, método `lanczos`, multiplicadores 1.0–4.0): ampliar la
  imagen en CPU, sin VRAM ni descargas → US$0 inmediato. Va por el modo `edit_postprocessing` de Wan2GP
  (`wgp.py --process archivo.json`).
- **H3 Face Refiner** (`h3facerefine`, `media: ("video",)`, `face_strength` 0–1): sólo video; reutiliza H3 si ya
  está cargado o baja el modelo. Es la pasada que da detalle de piel en primer plano del avatar que habla.
- **TaoMate-FVSR Face Refiner** (`taomatefvsr`): más detalle, pero baja sus propios pesos → se propone con su costo
  de descarga y no entra por defecto (regla de US$0).
- `src/lib/wan2gp.ts`: helpers puros para armar el JSON de post-proceso (`spatial_upsampling`, `temporal_upsampling`,
  `spatial_postprocessing_parameters`) y una función de prueba con `probarWan2gp`. Recordar que Wan2GP exige al
  menos un método de post-proceso en ese modo.
- Recorte por la cara: `py/caras.py` (OpenCV YuNet, MIT) ya detecta caras en CPU; usarlo para recortar el retrato
  antes de ampliar y comprobar después que la cara sigue dentro del cuadro.

Hecho cuando: una prueba unitaria arma el JSON correcto para «ampliar ×2 con Lanczos» y otra lo hace para
«detallar el rostro al 70 %»; `--dry-run` valida las dos; la persona comprueba en su PC que un retrato ampliado no
se ve blando en el video.

Notas de lo hecho (se desvía un poco del plan, a propósito):

- Los helpers puros viven en `src/lib/wan2gp.ts`: `ajustesPostproceso` arma el JSON (`mode: "edit_postprocessing"`,
  `image_mode`, `spatial_upsampling` como «método×escala» con punto —tal cual lo lee Wan2GP—, y la fuerza de la cara en
  `spatial_postprocessing_parameters.face_strength`). Las listas visibles son `METODOS_POSTPROCESO`,
  `AMPLIACIONES_LANCZOS`, `FUERZA_ROSTRO` y el prompt por método (`PROMPT_POSTPROCESO`). Se valida lo que Wan2GP diría
  que no: refiner de cara sólo en video, factores de la lista, fuerza entre 0 y 1 en pasos de 0,05.
- `correrPostproceso` corre `wgp.py --process ajustes.json --output-dir <corrida>/out`. **No toma la GPU** (ni candado
  ni gpu-solo): Lanczos amplía en CPU y los refinadores son unos cuadros; no tiene sentido frenar a quien está viendo
  algo. Sí revisa el disco, como cualquier corrida.
- La ruta del resultado se busca con ancla en la carpeta `out` + marca por semilla (`seed<semilla>_`) y una vía alterna
  de éxito: si el texto del hijo no alcanza a leerse pero salió con 0 sin señal y quedó un archivo mejorado, vale. Hizo
  falta porque en este sandbox los hijos escriben en un socket y al padre no le llega nada (ver «Aviso técnico»).
- El recorte por la cara (`py/caras.py`, YuNet) **no entró**: hoy el JSON de caras de Wan2GP no trae la caja, así que no
  hay dónde recortar. Queda para cuando se pida en la PC real.
- TaoMate-FVSR queda como opción pero baja sus propios pesos: se ofrece, no entra por defecto (regla de US$0).
- Falta probar: conectar esta pasada al retrato del avatar (`src/lib/avatares.ts` / `scripts/avatar.ts`) para ofrecerla
  después de generar, y comprobar en la PC que un ×2 con Lanczos se nota. La GPU no se toca sin permiso. Por qué
  corre sin tomar la GPU y cómo se elige la ruta del resultado: decisión 83 de `docs/DECISIONES.md`.

### Fase 3b. Ofrecer la mejora desde la aplicación (hecho; falta probarlo en la PC con la tarjeta)

Se pidió poder mejorar un retrato desde la propia página, sin escribir comandos ni tocar archivos a mano.

- `src/lib/avatares.ts`: `PedidoMejoraZ` (un solo esquema para la API y el worker), `mejoraDePayload` y `mejorarAvatar`,
  que arma los ajustes con `ajustesPostproceso`, corre `correrPostproceso` en la fila de CPU y deja el resultado como una
  opción más, igual que un retoque: nada cambia hasta que se elige mirando. Sólo amplía; los refinadores de cara son para
  videos (lo rechaza con un mensaje claro).
- `src/app/api/avatares/[id]/route.ts`: campo opcional «mejorar» en el mismo endpoint de los retoques, para no crear otro.
- `worker/ejecutores.ts`: trabajo nuevo «avatar.mejorar», con su etapa y sus palabras (`mensajes/es/voces.json`).
- `src/components/avatares.tsx`: botón «Mejorar» en la tarjeta del avatar, con ×1,5 o ×2 a elegir.

Hecho cuando: los 5 casos de «post-proceso» siguen verdes, `npx tsc --noEmit` y `npx eslint .` limpios, y la persona
comprueba en su PC que «Mejorar» deja el retrato más nítido sin cambiarle la cara.

Falta probar: que la pasada corra de verdad con Wan2GP instalado (aquí sólo se prueba contra el wgp.py falso), y que un
×2 sobre el retrato del avatar se note en el video hablado. La GPU no se toca sin permiso.

### Fase 4. Fluidez y calidad medible del avatar (esfuerzo medio, sin GPU)

- El avatar que habla sale a 25 cuadros por segundo (`FPS_HABLAR`) y Geeper ya tiene interpolación RIFE ×2
  (`FLUIDO_X2` en `src/lib/lightning.ts`) pero sólo la usa en escenas (`setup-video.ts`, `rehacer.ts`). Medir si
  conviene al avatar: si el motor de habla ya da movimiento suave, RIFE sólo duplica cuadros sin ganar nada.
- Las cuatro calidades ya existen y son elegibles por código (`CALIDADES`: normal 480p, alta 720p ~9 min, natural
  LongCat 480p, vidu 1080p NVFP4), pero `PROMPT_HABLAR` es un texto fijo y no hay negativo en ninguna de ellas.
- Añadir al plan del presentador: prompt negativo para las calidades que lo aceptan (Wan2GP avisa «negative_prompt
  not applicable in the inference» en la ruta de Wan → comprobar con `--dry-run` antes de prometerlo) y un aviso
  claro de minutos estimados por calidad.

Hecho cuando: una prueba fija los cuadros y el negativo por calidad, y el aviso de tiempo aparece al elegir «alta».

### Fase 5. Consistencia de la persona (esfuerzo alto, sin GPU para probar)

- La identidad se entrena sólo con LoRAs aceleradoras; no hay un perfil entrenado por personaje. Un LoRA propio
  necesita decenas de imágenes y varias horas de GPU: propuesta aparte con su costo de tiempo, no por defecto.
- `ajustesEdicion` ya acepta varias referencias (`image_refs`, la primera es el sujeto) pero la interfaz y la
  terminal pasan una sola. Exponer «usa estas dos fotos» en `src/components/avatares.tsx` y `scripts/avatar.ts`.
- Kit de poses: generar de una vez cara/medio/completo (`ENCUADRES` en `actuar.ts`) sobre fondo neutro y verde, y
  guardarlas junto al retrato como versiones. Hoy cada pose se regenera suelta y la cara puede cambiar.

Hecho cuando: se puede pedir «genera mi kit de poses» desde la interfaz y las imágenes quedan guardadas con el avatar.

### Fase 6. Medir sin GPU (esfuerzo bajo, sin GPU)

Cada fase anterior necesita una comprobación que no dependa de la tarjeta: `probarWan2gp` (`--dry-run`, espera
«Validation complete. N/N task»). Añadirlo a los caminos nuevos y anotar en `docs/ESTUDIO.md` lo medido cuando la
persona sí encienda la GPU (tiempo por imagen, VRAM pico, aspecto antes/después del refiner).

## Parte 2. Prompts listos para copiar y pegar

Formato: **lo que va al modelo** en inglés (los modelos responden mejor así) + **en español** qué hace cada parte.
Están escritos como los arma el código (`promptRetrato`, `promptRetoque`, `promptPose`, `PROMPT_HABLAR`), para que
lo que se pega aquí sea lo mismo que genera la aplicación.

### 2.1 Retrato hiperrealista (base)

Al modelo:

```
ultra-realistic portrait photograph, real skin texture with visible pores and fine lines, subtle natural blemishes,
peach fuzz, slight asymmetry, no retouching, shot on a full-frame digital cinema camera, premium modern prime lens
85mm, shallow depth of field, soft window light from the side. head and shoulders portrait, centered, facing the
camera, looking straight at the viewer, mouth closed and relaxed, neutral friendly expression, both eyes visible,
face fully visible and unobstructed, no hands near the face, no text, no watermark. plain softly blurred neutral
background
```

Negativo (sólo imagen; en la ruta de video Wan lo ignora):

```
plastic skin, waxy skin, airbrushed, oversmoothed, CGI, 3D render, video game look, cartoon, illustration, painting,
overexposed, oversaturated, glowing, symmetrical face, extra fingers, deformed hands, distorted face, watermark, text
```

En español: piel real con poros y líneas finas, imperfecciones leves, vello fino, algo de asimetría, sin retoque;
cámara full frame, lente fijo 85 mm, poca profundidad de campo, luz suave de ventana de lado; cara de frente al
centro, boca cerrada y relajada (lo que exige InfiniteTalk para que la boca se mueva bien); fondo liso desenfocado.

### 2.2 Retoque conservando la persona

```
<tu instrucción>. Keep the same character, face, identity, art style, colors and proportions. Keep the exact same
framing, zoom level, position and camera angle. Output one single clean image of the character. Keep the mouth closed
and relaxed, facing the camera.
```

En español: lo que pidas («ponle lentes», «fondo de oficina») y alrededor, lo que se conserva. Todo en positivo a
propósito: con 4 pasos y guía 1 el negativo no ayuda, y nombrar un defecto tiende a provocarlo (por eso «sin doble
imagen» se quita). Si la instrucción toca la boca («que sonría»), se omite «boca cerrada».

### 2.3 Encuadres (cara, medio cuerpo, cuerpo completo)

```
head and shoulders shot, the face fills most of the frame
medium shot from the waist up, both arms and hands visible
full body shot, the whole person visible from head to feet, shoes visible
```

Se usan así: `Show the same person from the image as a <encuadre>. standing naturally, relaxed posture, facing the
camera. keep exactly the same face, identity, hairstyle, skin tone and clothing style; invent coherent clothing below
if it was not visible. ultra-realistic portrait photograph…, same art style as the reference. Background: plain light
gray seamless studio background, soft even light`.

En español: misma persona de la imagen, de pie y relajada, mirando a cámara; se conserva cara, identidad, pelo, tono
de piel y ropa; si falta ropa abajo, se inventa coherente. El fondo verde (#00FF00) sirve para recortar y poner al
avatar en cualquier lugar después.

### 2.4 Hablar a cámara (el avatar que presenta)

```
The character talks to the camera naturally, with subtle head movements, natural blinking and expressive lips, steady
camera
```

Con actitud propia se antepone tu texto: `<lo que pida la persona>. The person talks to the camera like a real person
presenting, natural hand gestures that follow the words, relaxed shoulders, small natural weight shifts, expressive
face`. En el encuadre «solo la cara» en vez de manos: `talks to the camera with natural facial expressions`.

En español: habla sola a cámara, con movimientos sutiles de cabeza, parpadeos y labios que siguen la voz; cámara
fija. El audio se le pasa aparte (`audio_guide`), así que el prompt no describe lo que dice.

### 2.5 Acción (Wan 2.2 I2V)

```
The person <qué hace>. Natural, realistic human motion, consistent face and identity, medium shot from the waist up,
both arms and hands visible, steady cinematic camera.
```

Ejemplos que funcionan (se escriben en español, se pasan tal cual): «camina hacia la cámara sonriendo», «toma un café
y mira por la ventana», «levanta el producto y lo muestra a la cámara», «señala algo a su derecha, sorprendida».

En español: describe una sola acción física simple. Varias acciones en la misma toma derivan la cara.

### 2.6 Luz, lente y look (para no repetir siempre lo mismo)

Luz: ventana (`soft window light`), hora dorada (`golden-hour backlight`), mediodía duro, hora azul
(`blue-hour practical lights`), estudio parejo, neón. Look: cine cálido, ciencia ficción fría, documental natural,
noir de alto contraste, colores vivos. Cámara y lente: full frame con prime moderno para retrato serio; 35 mm clásico
para algo más cálido; anamórfico compacto para un aire de video musical. Todos vienen de `prompt-camara.ts`, que a su
vez está adaptado de Cinema Studio (Open-Generative-AI, MIT) y Cinematic Studio (Comfy Org, MIT).

En español: la luz es lo que más cambia el realismo. Para «foto real», ventana o hora dorada; el neón y el mediodía
duro se alejan del hiperrealismo salvo que se busque eso a propósito.

### 2.7 Bloque adulto / sugerente

Cómo pedirlo sin salirse del realismo (y sabiendo que las plataformas lo filtran):

```
sensual portrait, bare shoulders, subtle body language, suggestive pose, natural skin texture, tasteful and elegant,
soft window light, shot on a full-frame camera with an 85mm lens
```

Variantes por nivel: «retrato de hombros descubiertos» → «buzón escotado, postura relajada» → «bodycon / lencería»,
siempre con `natural skin texture` y luz suave. Para video, añadir al prompt de hablar algo como
`sitting relaxed, subtle confident body language`, nunca varias acciones a la vez.

En español: se pide **sugerencia**, no desnudo explícito. «Tasteful and elegant», «subtle» y «soft light» dan el aire
del curso sin que el modelo derive a plástico. Lo explícito funciona mejor en imagen que en video, y en video con
movimiento suele romperse la piel.

Cumplimiento por plataforma (lo que hay que comprobar antes de publicar):

- Instagram: el texto sugerente pasa; la imagen muy explícita puede limitarse. Etiquetas y menciones máximas: 30 y 20.
- TikTok: más permisivo con lo sugerente, estricto con lo explícito; título hasta 2200 unidades UTF-16.
- YouTube: lo más estricto (título 100 caracteres, descripción 5000 bytes); el contenido sexual fuerte pasa a
  «restringido» y afecta monetización.
- Facebook: parecido a Instagram; los anuncios son la parte más estricta.
- Pagos (suscripciones, propinas): casi todas las pasarelas piden declarar el contenido para adultos. Eso es un dato
  del proyecto, no algo que se arregle con prompts.

Límite acordado en esta sesión: estética adulta, sugerente y no explícita; nada de deepfakes de personas reales,
nada con menores, todo consentido (el consentimiento de la foto ya queda escrito en `avatar.json`).

### 2.8 Receta de prueba de 14 días (US$0)

1. Un personaje: nombre, edad, estilo de ropa, un nicho. Se escribe en `docs/` o en el proyecto, no en el chat.
2. Fase 1 + 2 aplicadas: 4 tomas del retrato con la luz de ventana. Elegir una y guardarla como avatar.
3. Kit de poses (fase 5) sobre fondo neutro y verde.
4. Retocar dos versiones (una con lentes, otra en oficina) para comprobar que la identidad aguanta.
5. Un video de 20–30 s hablando a cámara en calidad «normal», medir el tiempo real.
6. Publicar 10–20 piezas y anotar métricas. Si no hay tracción, el curso tampoco la va a dar.

### 2.9 Paso a paso con prompts: video «super hot» para OnlyFans (US$0)

Pedida el 2026-12-19. Es la receta de 2.8 llevada al extremo sugerente: imagen → kit de poses → hablar a cámara →
corte final, con los prompts ya escritos. Todo sale de las funciones del código (`promptRetrato`, `promptPose`,
`PROMPT_HABLAR`, `promptAccion`, `correrPostproceso`), así que lo que se pega aquí es lo que genera la aplicación.
Nada de GPU hasta pedir permiso; el post-proceso (ampliar y detallar rostro) corre en CPU sin candado.

Regla del nivel: se pide **sugerencia**, no desnudo explícito («tasteful», «subtle»). Lo explícito funciona mejor
en imagen que en video, y en movimiento la piel tiende a romperse. Cada pieza es un paso; si uno sale mal, se
vuelve a ese paso con otra semilla, no se cambia todo el prompt.

**Paso 1 — Retrato base (la cara que debe aguantar todo).** En Avatares: estilo «realista», luz de ventana, fondo
liso. Descripción del personaje (aquí sí vale decir la edad adulta y la figura):

```
ultra-realistic portrait photograph of a stunning 24-year-old woman with an hourglass figure, long wavy dark hair,
warm brown eyes, real skin texture with visible pores and fine lines, subtle natural blemishes, peach fuzz, slight
asymmetry, no retouching, shot on a full-frame digital cinema camera, premium modern prime lens 85mm, shallow depth
of field, soft window light from the side. head and shoulders portrait, centered, facing the camera, looking straight
at the viewer, mouth closed and relaxed, neutral friendly expression, both eyes visible, face fully visible and
unobstructed, no hands near the face, no text, no watermark. plain softly blurred neutral background
```

Negativo (sólo imagen): el de 2.1 tal cual. Elegir una toma y guardarla como avatar: esa cara es la marca.

**Paso 2 — Kit de poses «super hot» (Qwen Edit sobre el retrato).** Se usa `promptPose` con la descripción en medio;
los dos fondos (neutro y verde) para poder recortar después. Nivel 1 (hombros descubiertos):

```
Show the same person from the image as a medium shot from the waist up, both arms and hands visible. standing
naturally, relaxed posture, facing the camera, bare shoulders, subtle confident body language, slight smile, tasteful
and elegant. keep exactly the same face, identity, hairstyle, skin tone; natural skin texture with visible pores.
soft window light. Background: plain light gray seamless studio background, soft even light
```

Nivel 2 (postura marcada): sustituir «bare shoulders…» por `wearing a bodycon dress, hand running through her hair,
relaxed hips, subtle alluring gaze`. Nivel 3 (lencería): `in elegant black lace lingerie, tasteful and suggestive,
soft window light`. Siempre conservar: misma cara, piel con poros (`natural skin texture`), luz suave. Prohibido
pedir varias acciones en la misma pieza.

**Paso 3 — Imagen a video (Wan 2.2 I2V) con actitud.** Se parte de la mejor pose del paso 2. Para hablar a cámara
(`promptAccion` + `PROMPT_HABLAR`) o para una toma sin voz:

```
The person talks to the camera like a real person presenting, natural hand gestures that follow the words, relaxed
shoulders, small natural weight shifts, expressive face. The character talks to the camera naturally, with subtle head
movements, natural blinking and expressive lips, steady camera
```

Versión sin voz (toma «mirada»): `The person looks at the camera seductively, tilts her head slightly, runs her hand
slowly through her hair. Natural, realistic human motion, consistent face and identity, medium shot from the waist up,
both arms and hands visible, steady cinematic camera.` El audio se le pasa aparte (`audio_guide`); el prompt no
describe lo que dice. Una sola acción por toma: dos acciones derivan la cara.

**Paso 4 — Corte final en la PC (sin GPU).** Post-proceso de `correrPostproceso`: ampliar ×1,5 con Lanczos y pasar
H3 Face Refiner al 60–70 % (`face_strength`) para que la piel se lea real en el video final. Si la cara cambia de
persona, bajar el refiner a 40 % o dejarlo fuera: la identidad manda sobre el detalle.

**Paso 5 — Publicar.** El cumplimiento es por plataforma (2.7): Instagram y TikTok pasan lo sugerente; YouTube es el
más estricto y marcar «restringido» afecta monetización; las pasarelas de pago piden declarar contenido para adultos.
Ese dato se declara en la plataforma, no se arregla con prompts.

**Ritmo recomendado:** 3 retratos (semillas distintas) → elegir 1 cara → 4–6 poses por nivel → 2 tomas habladas y 2
sin voz por pose buena → post-proceso sólo a lo que se va a publicar. Con eso sale un lote de 8–10 piezas sin pagar
nada, que es la prueba real antes del curso (US$17) o de cualquier upsell.

## Descartado

- **Comprar el curso antes de probar**: US$17 con garantía de 30 días; se pospone hasta terminar la prueba de 14 días.
- **Krea 2 Turbo y FLUX 3 Klein para retratos**: `krea2` es mejor estética pero su licencia es propia (no comercial
  claro) y `flux3` es «uso personal, no comercial»; para una modelo que se monetiza hay que revisar la letra antes.
- **TaoMate-FVSR Face Refiner por defecto**: baja sus propios pesos; se ofrece como mejora opcional, no como paso.
- **LoRA entrenado por personaje en esta fase**: son horas de GPU y datos; primero lo que ya está en el catálogo.
- **Prompt negativo en los pasos de video**: Wan2GP lo ignora en la ruta de Wan («negative_prompt not applicable in
  the inference»); sólo imagen y post-proceso. No se promete donde no se cumple.
- **Un segundo motor de imágenes** (ComfyUI aparte): duplicaría 30 GB de pesos que Wan2GP ya tiene.

## Al terminar cada fase

1. `pnpm typecheck && pnpm lint`, más las pruebas del área (`tests/avatares.test.ts`, `tests/actuar.test.ts`,
   `tests/presentador.test.ts`, `tests/modelos-orden.test.ts`, `tests/idiomas.test.ts`).
2. Capturas de la página Avatares a 1440 px y en teléfono: el estilo nuevo tiene que caber en la cuadrícula sin cortar
   el texto, y en español e inglés.
3. Si se cambia algo visible del mapa de código o de la plataforma: `pnpm plataforma:mapa`.
4. Anotar las decisiones en `docs/DECISIONES.md` con el número que sigue (el último es 80), comprobando el final del
   archivo antes de escribir.
5. Dejar a la persona 3–4 pasos concretos para probar con la tarjeta, y pedir permiso antes de la primera generación.

## Falta probar (no depende de este repo)

- Generación real: tiempo por imagen en Z-Image vs `qwen2512`, VRAM pico, y si el negativo cambia el aspecto.
- Si Lanczos ×2 sobre un retrato se nota en el video final o sólo en el archivo.
- Si H3 Face Refiner mejora la piel del avatar que habla sin cambiar su cara.
- Si RIFE al avatar aporta algo (los 25 cuadros por segundo ya son fluidos de base).
- Límites reales de cada red con el contenido sugerente: se comprueba publicando, no leyendo prompts.

### Aviso técnico para las fases 2–6 (comprobado el 2026-12-18)

Las fases que se apoyan en `probarWan2gp` (`src/lib/wan2gp.ts`) todavía no se pueden validar aquí. De los tres motivos
que se midieron, uno ya está arreglado y dos son del entorno:

1. (Arreglado el 2026-12-18) El regex de `src/lib/wan2gp.ts:555` exigía `/task/`, así que nunca casaba con «Validation
   complete. 1/1 task(s) valid.», lo que imprime el wgp.py real y el fixture `tests/fixtures-wan2gp/wgp.py`. Ahora es
   `/Validation complete\.\s*(\d+)\/(\d+) task(?:\(s\))?/` y sí casa. Los ajustes de Fase 2 se comprobaron con una
   prueba real sobre una copia de la base: automático sale un pedido Z-Image (832x1216, 4 tomas) y `qwen2512` sale cuatro
   pedidos de 928x1664 con semillas distintas; el dry-run de ambos sólo muere por la GPU.
2. (Del entorno, medido otra vez el 2026-12-18) Los hijos de node creados desde este sandbox **sí arrancan pero su texto
   no llega al padre**: los tres descriptores del hijo son sockets válidos (no tuberías), `spawn(process.execPath,
   ["-p","7+7"])` sale con código 0 y stdout vacío (`--version` sí imprime; `/usr/bin/python3 -c "print(7+7)"` también,
   incluso desde node). Lo que **sí** llega es el código de salida, la señal y los archivos que el hijo escribe. Por eso
   las pruebas que usan «node como python» ven `""` y caen en `colaLog("") || "Salió con código 0"`: son 5 casos viejos
   de `tests/wan2gp.test.ts`, dos de ellos por caducar esperando el `hijo.pid`. No lo causan estos cambios. Por eso la
   pasada de post-proceso (Fase 3) tiene una vía alterna de éxito: si salió con 0 y quedó un archivo mejorado, vale, sin
   depender del texto. Ojo además con la fixture vieja `tests/fixtures-wan2gp/wgp.py`: guarda en su propia carpeta porque
   antes no se le pasaba `--output-dir`; la nueva `wgp-postproceso.py` sí lo respeta.
3. (Del entorno) No hay GPU disponible: faltan `/dev/nvidia*` y `/dev/dxg`, `nvidia-smi -L` dice «Failed to initialize
   NVML», y con el venv real `torch.cuda.is_available()` es False. wgp.py muere antes de validar (`Found no NVIDIA
   driver`), así que cualquier `--dry-run` real falla.

Aparte, `tests/imagen-escena.test.ts > "--dry-run valida sin generar"` falla también antes de estos cambios: la prueba fija
`GEEPER_WAN2GP` y `GEEPER_WAN2GP_PYTHON` con `vi.hoisted`, pero `src/servicios/imagen-escena.ts:19` importa `./almacen` →
`./db` → el cliente de Prisma, y eso evalúa `src/lib/rutas.ts` (constantes `WAN2GP_DIR`, `WAN2GP_PYTHON`) antes del
hoisted. Resultado: el directorio es el del fixture pero el Python sigue siendo el del Wan2GP real, y
`faltaEnInstalacion()` responde «No está el Python de Wan2GP». Arreglo posible: `vi.mock("@/lib/rutas")` en la prueba,
o que `db.ts` no arrastre Prisma en pruebas.

Aparte, en una pasada completa de la suite el caso «cancelar mata wgp.py y sus hijos» se cuelga hasta su `testTimeout`
de 60 s (medido: con un candado propio y aislado también se queda esperando, más de 5 min), así que su
`candado.liberar()` no llega a borrar el archivo y cualquier caso posterior ve `GPU_LOCK` todavía puesto. Es del
entorno, no de estos cambios: en este sandbox los hijos arrancan pero su texto no llega al padre, y sin ese texto la
cancelación nunca termina; afuera (con GPU) sí llega. Dos cosas lo mitigan: cada pasada usa un nombre de candado único
(PID + marca de tiempo + aleatorio), así que ya no se pisa el de una pasada muerta, y el caso nuevo del post-proceso se
comprueba por su cuenta (`npx vitest run tests/wan2gp.test.ts -t "post-proceso"`). No se tocó `src/lib/gpu.ts` ni ese
caso: quedan fuera del alcance de la Fase 3.

Conclusión práctica: lo que manda Geeper está comprobado; para las fases 2–6 hay que medir con la GPU real (pidiendo
permiso) en lugar de fiarse del dry-run.
