# Plan: qué tomar de Adobe Firefly

Analizado el 2026-12-28 con las capturas de la cuenta del dueño, páginas de Adobe y el código de Geeper.
**Estado:** los ocho pasos están construidos (2026-12-28, `docs/DECISIONES.md` §150). La comparación de abajo es la de antes de empezar. Falta la prueba con la tarjeta.

## La conclusión

Geeper ya tiene casi todos los motores. Lo que Firefly hace mejor es **llevar de la mano**: tarjetas con un ejemplo a la
vista, que piden una foto y resuelven el resto. Geeper tiene 776 recetas en «Workflows» (315 corren en esta PC, 163 caben en
la tarjeta), pero se presentan por técnica y sólo 8 están listas sin bajar nada. Y «Descubrir», en «Crear una imagen», da ideas
de texto: ninguna parte de una foto de la persona.

Por eso el plan empieza por **acciones listas sobre lo ya instalado**, no por modelos nuevos.

## Comparación, sección por sección

✅ está · 🟡 está a medias o escondido · ❌ falta

| Firefly | Geeper hoy | | Qué falta o se mejora |
|---|---|---|---|
| Asistente de IA | Chat que hace cosas con el «sí» de la persona y las encadena (`src/lib/manos.ts`) | ✅ | Hecho: «Ver todo lo que puedo hacer» las muestra en tarjetas |
| Generaciones / Archivos | Biblioteca, En marcha, papelera | ✅ | «Elementos»: guardar una persona, un producto o un lugar para reusarlo |
| Imagen: generar | `/imagen`, 1, 2 o 4 a la vez, tres formas | ✅ | Partir de fotos de referencia y de un estilo (hoy sólo en «Tablero de ideas») |
| Imagen: editar con palabras | En la escena de un video, en el tablero y en Workflows | 🟡 | Un lugar directo: foto + «qué le cambio» |
| Quitar objeto, relleno, ampliar bordes | Sólo como recetas técnicas | 🟡 | Acciones propias, con pincel para marcar la zona |
| Mejorar imagen | «Más nítida y más grande» (SeedVR2) | ✅ | — |
| Cambiar la luz, limpiar la piel | Recetas técnicas; las de luz pesan ~31 GB | 🟡 | Acción de un clic con el modelo ya instalado |
| Video: generar | One-shot, Escena de acción, Video de modelo | ✅ | Primer y último cuadro elegidos por la persona |
| Video: crear una historia | «Nuevo video» desde un tema, con guion y voz | ✅ | Ver las escenas dibujadas **antes** de gastar en animarlas |
| Video: montar un corto | «Desde mi grabación», Clips | ✅ | — |
| Video multipista | FilmCraft | ✅ | — |
| Audio: voz, música, efectos | `/audio` y sonidos del video | ✅ | — |
| Audio: mejorar | Existe el filtro (`src/lib/voz-limpia.ts`), sólo en Clips y al clonar una voz | 🟡 | «Mejorar un audio» en `/audio`, para cualquier archivo; sin tarjeta |
| Diseño | Avnac, DesignCraft, FigCraft, VectorCraft | ✅ | — |
| Acciones rápidas | Ideas de texto en «Descubrir» | ❌ | **El hueco principal** (paso 1) |
| Tableros | `/tablero`, con notas y creación desde lo elegido | ✅ | Tableros de ejemplo para no empezar en blanco |
| Graph (nodos) | Editor de ComfyUI para quien sabe | ✅ | No hacer otro: guardar cadenas de acciones (paso 3) |
| Creador (webs, en lista de espera) | Webs y Juegos | ✅ | — |
| Modelos personalizados | No se entrena nada | ❌ | Primero «Elementos»; entrenar carga mucho la tarjeta |
| Producción (por lotes) | «Hazla toda» de Anuncios, clips en lote | 🟡 | Muchas fotos a la vez: fondo, recorte y color |
| Stock | Fotos, sonidos y música libres (`docs/DECISIONES.md` §149) | ✅ | — |
| Escaparate de modelos | Lista de modelos por tarea | 🟡 | El mismo pedido con dos modelos, lado a lado |
| Labs: mezclar dos ediciones | — | ❌ | Baja prioridad |

## Las plantillas de Firefly, convertidas en acciones de Geeper

«Ya instalado» = Qwen Image Edit, el mismo de «Ángulos» y «Tablero de ideas».

| Plantilla de Firefly | En Geeper | Con qué |
|---|---|---|
| Crear maquetas, Maqueta de logotipo | «Tu logo en una taza, bolsa, camiseta o letrero» | Ya instalado |
| Visualización de la promoción de la marca | «Tu producto en un lugar bonito» | Ya instalado |
| Generador de miniaturas | «Portada que llama la atención» | Ya instalado + texto puesto por Geeper |
| Generador de dibujos animados | «Hazme dibujo» (varios estilos) | Ya instalado |
| Versión festiva | «Navidad, San Valentín, Día de la Madre…» según la fecha | Ya instalado |
| Retocar retratos | «Retrato limpio y natural» | Ya instalado |
| Quitar objeto, Editar imagen | «Quita esto», «Cámbiale algo» | Ya instalado; pincel en el paso 4 |
| Ampliar imagen | «Más fondo a los lados» | Ya instalado; si altera la foto, Flux Fill (10 GB) |
| Mejorar imagen | «Más nítida y grande» | SeedVR2 |
| Generación coherente de personajes | «La misma persona de frente, de perfil y de espalda» | Ya instalado (Ángulos) |
| Componer y fusionar capas | «Junta estas fotos en una» | Ya instalado (Tablero) |
| Segmentar una imagen | «Separa a la persona o la cosa» | BiRefNet (listo) o SAM3 (1,7 GB) |
| Desenfoque fantasma | «Foto con movimiento» | Ya instalado |
| De texto a guion gráfico | «Mira tu video en dibujos antes de crearlo» | Modelo de imagen actual |
| Variaciones para redes | «La misma pieza en todas las medidas» | Recorte sin tarjeta + ampliar bordes |
| Editar fotos por lotes | «Arregla todas mis fotos» | Fondo, recorte y color: sin tarjeta |
| Crear un kit de marca | «Mi negocio» ya guarda logo, colores y letra | Hecho: «Hoja de tu marca», en PDF o imagen |
| Crear un tablero de tendencias | «Arma un tablero de mi idea» | Fotos libres + tablero |
| Vídeo corto y Movimiento de producto, Reel de anuncio | «Tu producto en video» | Foto → escena → animar → música |
| Clips de estilo influencer | «Alguien muestra tu producto» | Hecho: «Tu foto en video» → «Alguien lo muestra», con aviso |
| VFX de tiempo bala | «La cámara gira alrededor» | Hecho: «Tu foto en video» → «La cámara gira alrededor»; hay que probar la calidad |

## Los pasos, en orden

Esfuerzo: **S** = cambio chico · **M** = función con pantalla · **L** = varias piezas.

| # | Qué | Esf. | Tarjeta |
|---|---|---|---|
| 1 ✔ | **Acciones listas.** Galería con ejemplo de antes y después, buscador y temas (Redes, Producto, Retratos, Arreglar, Fiestas). Cada una pide una foto y, si acaso, una frase. Unas 15 para empezar. Va en «Descubrir», no en otra sección; también desde la Biblioteca («Hacer algo con esta foto») y el asistente | M | Al usarla |
| 2 ✔ | **Mejorar un audio** y **Arregla todas mis fotos** | S | No |
| 3 ✔ | **Habilidades encadenadas:** «Tu producto en video», «La misma pieza en todas las medidas», «Arma un tablero de mi idea». Muestran sus pasos y tiempo antes de empezar | M | Según la habilidad |
| 4 ✔ | **Pincel** para quitar o cambiar una zona, y ampliar bordes | M | Al usarla |
| 5 ✔ | **Elementos:** guardar persona, producto o lugar con sus fotos y elegirlo al crear imágenes, one-shots y videos. Los avatares entran solos | L | Al usarla |
| 6 ✔ | **Ver el video en dibujos antes de crearlo**, y aprobar o cambiar cada escena | M | Poca |
| 7 ✔ | **Puente con Firefly:** pedido listo para copiar, abre la página correcta (`/image`, `/video`, `/audio`) y recibe lo descargado. Para lo que esta PC no logra: tomas largas o difíciles con Kling 4.0, Seedance 2.5 o Gemini Omni | M | No |
| 8 ✔ | **Primer y último cuadro** («De una foto a otra») y **comparar dos modelos** en «Crear una imagen» | M | Al usarlos. No hizo falta otro modelo: Wan 2.2, que ya estaba, acepta la foto del final |

## Qué no hacer

- Un editor de nodos propio (ComfyUI ya lo tiene) ni otro creador de webs.
- Entrenar modelos por ahora: horas de tarjeta; «Elementos» debería resolver la mayoría de los casos. Se revisa después del paso 5.
- Copiar imágenes, textos o plantillas de Adobe. Se toma la idea; los ejemplos se hacen con Geeper y fotos libres.
- Manejar la cuenta de Adobe con un robot: sus condiciones no lo permiten.

## Reglas y pruebas

- US$0 y todo funciona sin Adobe. Cambios de esquema: sólo sumar. Un trabajo de tarjeta a la vez, por la cola.
- Cada acción es un dato (título, qué pide, instrucción, motor, ejemplo), no una pantalla nueva.
- Una acción sale sólo si su ejemplo quedó bien. Hacer los ejemplos usa la tarjeta: los lanza el dueño, o da permiso.
- Personas reales: sólo fotos propias o con permiso.

## Sin comprobar

- La calidad de cada acción con Qwen Image Edit: sólo se confirmó que el motor está y ya se usa.
- Qué plan y cuántos créditos tiene la cuenta: no se ve en las capturas.
- «Cápsulas» y la lista completa de acciones rápidas: Adobe no dejó leer esas páginas de ayuda.
