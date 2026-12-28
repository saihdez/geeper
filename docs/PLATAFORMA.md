# Geeper de un vistazo: qué usar para cada cosa

<!-- Generado por `pnpm plataforma:mapa` desde src/lib/plataforma-mapa.ts y src/lib/craft-web.ts. No editar a mano. -->

Es lo mismo que saben el chat del asistente, sus IAs y ShadyAI (`src/lib/conocimiento.ts`). Para elegir:
1. ¿Se hace en una **sección**? 2. ¿O **dentro de un video** abierto? 3. ¿O con una **app de Media** (Craft)? 4. ¿O con
un **programa conectado** (Programas, CLI-Anything)? Si hay opciones, prefiere lo que no usa la tarjeta de video y
lo que reutiliza algo ya hecho (Biblioteca). Para cómo se usa cada app de Media: `docs/craft-wiki/README.md`;
para hacer bien los flujos de ArtCraft (2D, 3D, imagen → objeto 3D): `docs/artcraft-tutoriales.md`.

Tarjeta: «no» no la usa; «al crear», sólo al crear algo con IA; «sí», la usa (un trabajo a la vez, por la cola).

## Secciones del menú

| Sección | Ruta | Qué hace | Cuándo conviene | Tarjeta |
| --- | --- | --- | --- | --- |
| Inicio | `/` | La portada: lo que conviene hacer hoy en tus videos y accesos para empezar a crear. | Para saber por dónde seguir o empezar algo nuevo. | no |
| Biblioteca | `/biblioteca` | Todo lo que hiciste en un solo lugar: videos, imágenes, audios, avatares, escenas 3D, webs, juegos, clips. Cada cosa se cambia a mano con «Abrir en…» (audios en SoundCraft, imágenes en PhotoCraft, videos en FilmCraft, 3D en Blender) y lo exportado vuelve como copia; se eligen varias para eliminarlas. «Abrir mi carpeta» muestra las copias de lo terminado, ordenadas por marca y tipo. | Para encontrar y reutilizar algo ya hecho en vez de crearlo de nuevo. | no |
| Apps | `/media` | Programas completos (las apps Craft y ArtCraft) para editar fotos, logos, video a mano, audio, música, documentos, PDF, 3D y más, más tus fuentes de letra. | Cuando quieres hacerlo tú a mano con un programa de verdad, o algo que Geeper no hace por sí solo. | no (instalar: 1 a 5 min (FontCraft se compila: ~10 min)) |
| ShadyAI | `/shady` | Un chat de uso general que además puede cambiar el código de Geeper y de los otros sistemas del dueño. En «Packs de skills» puedes instalar guías, destacar skills de Claude Code y Codex en el menú / y consultar los conectores configurados. En «Mapas de código» muestra cómo está armado cada repo (ciclos, funciones difíciles) y responde preguntas sobre él con un diagrama. En «Seguridad» avisa si un repo tiene claves guardadas por error, dependencias con fallos conocidos o código riesgoso, y deja listo el pedido para arreglarlo. También avisa si una skill de tus agentes cambió y ahora trae algo raro. En «Lo aprendido» están las reglas que corregiste una vez y que siguen todos los agentes: puedes confirmarlas, enseñar otras o retirarlas. | Para preguntas generales, para pedir un cambio en Geeper mismo, para saber si tus repos son seguros o para entender cómo funciona por dentro. | no |
| Nuevo video | `/nuevo` | Crea un video corto completo desde un tema (guion, voz, imágenes y subtítulos), desde una página web o desde material propio. «Desde mi grabación» edita sola un video donde hablas: quita lo que repetiste, los «eh» y las pausas, pone subtítulos, acercamientos y frases en grande, y puede copiar el ritmo de otro video. «Una escena de acción» muestra algo que pasa (un gato que corre y salta a la piscina) en video real, sin narrador; antes puedes ver un ensayo con formas simples y elegir la cámara, sin filmar. Acepta un lote: un tema por línea. | Para empezar un video desde cero. | sí (3 a 10 min por video) |
| Video de modelo | `/video-modelo` | Con un clic crea una modelo o un modelo con IA (puedes decir cómo es y elegirla entre varios retratos), le hace fotos en varias poses, elige las mejores, las anima y las une en un video corto con música. Quien posó queda en «Avatares» y puede volver a posar. | Para un video de moda sin grabar a nadie. Para que alguien hable, «Avatares»; para contar un tema, «Nuevo video». | sí (unos 45 min) |
| Tu foto en video | `/foto-a-video` | Dos caminos: «Tu producto en video» toma una foto del producto, lo muestra en un lugar bonito en tres tomas y las anima con música; «De una foto a otra» crea lo que pasa entre la foto del principio y la del final. Dice los pasos y el tiempo antes de empezar. | Para un anuncio corto de un producto, o para un antes y después (una obra, un plato, un cambio de lugar). Para una imagen inventada, «One-shot». | sí (unos 40 min el producto; unos 15 de una foto a otra) |
| One-shot | `/one-shot` | Con un clic crea una imagen con IA desde tu descripción y la anima en un solo clip continuo de 5 segundos a varios minutos, sin cortes, con música si quieres. Puede salir alguien de «Avatares» que no venga de una foto. | Para una toma corta y llamativa. Para una historia con voz, «Nuevo video»; para varias tomas de algo que pasa, «Una escena de acción». | sí (10 a 25 min; uno de 1 min, más de una hora; uno de 10 min, unas 14 horas) |
| Crear una imagen | `/imagen` | Escribe lo que quieres ver y salen una, dos o cuatro imágenes, cuadradas, horizontales o verticales. En «Descubrir → Con tu foto» hay acciones listas para una foto tuya: ponerla en un lugar bonito, tu logo en un objeto, un dibujo, otra luz, quitar o cambiar una parte pintándola, agrandar los bordes, arreglar una foto vieja, una portada, un anuncio o una tarjeta. | Para una imagen desde cero o para transformar una foto en un paso. Para combinar varias referencias con tus notas, «Tablero de ideas»; para otras recetas de IA, «Workflows». | sí (alrededor de un minuto; la primera vez baja el modelo) |
| Música y voz | `/audio` | Crea música con IA (también canciones con letra) y convierte texto en voz para narraciones. En «Mejorar» limpia una grabación tuya: quita el ruido de fondo y empareja el volumen, sin tarjeta. | Para una música o una locución propia; para cambiar la del video, usa «Voz» o «Música» dentro del video. | sí (1 a 5 min) |
| Clips | `/clips` | Saca los mejores momentos de un video largo (directo, VOD, grabación) como videos cortos con gancho y subtítulos: de a uno o los mejores de una vez. | Cuando ya tienes un video largo y quieres varios cortos de él. | no (transcribir: unos minutos) |
| Grabar la pantalla | `/grabar` | Graba la pantalla, una ventana o una pestaña desde el navegador, con tu voz y el sonido de lo que muestras. Al terminar la edita sola, la lleva a un video de demostración, a «Clips» o la descarga. En la app de escritorio se abre en el navegador. | Para mostrar cómo funciona un producto, una página o un programa tuyo; si es una página pública, «Nuevo video → Desde una página web» la recorre sola. | no |
| Avatares | `/avatares` | Crea un personaje que habla (de una foto o tu propia cara y voz) para presentar tus videos. Desde su tarjeta también lo llevas a «One-shot» y, si se creó ahí, a «Video de modelo», y lo haces en 3D: un modelo con esqueleto que saluda, habla con las manos, camina, baila y celebra, para verlo o descargarlo. | Para que alguien dé la cara en el video sin grabarte. | sí (crear: 10 a 30 min) |
| Escenas 3D | `/escenas-3d` | Títulos, logos, productos y personajes en 3D animados con Blender, desde plantillas. | Para una entrada, un logo o un producto que luzca en 3D. | sí (render: minutos) |
| Invitaciones | `/invitaciones/nueva` | Invitaciones interactivas para eventos (boda, cumpleaños) con confirmación y enlace para compartir. | Para un evento, no para un video. | al crear |
| Webs | `/webs/nueva` | Crea páginas a mano, con IA o desde una referencia. Webs y Sites comparten los borradores. Puedes duplicar una web o adaptar su diseño con un repositorio de ShadyAI y revisar el resultado antes de publicar. | Para tener una página de tu negocio o producto; luego se puede mostrar en un video con «Nuevo → Desde una página web». | al crear |
| Juegos | `/juegos` | Crea un juego para el navegador describiéndolo; se juega, se graba una partida y se publica. También tus juegos de consola. | Para un juego propio, un anuncio jugable o grabar gameplay. | sí (1 a 3 h por juego) |
| Tablero de ideas | `/tablero` | Un tablero para juntar referencias, notas e imágenes y armar la idea de un video. También arma uno solo con fotos libres de internet a partir de una idea escrita. | Antes de crear, para ordenar ideas. | no |
| Workflows | `/workflows` | Eliges qué quieres hacer (cambiar, animar o mejorar una foto, quitar el fondo, mejorar un video, crear música…) y Geeper muestra las recetas de IA (ComfyUI) que lo hacen, con la que mejor funciona en esta PC primero. Al abrir una sólo pide la foto o el texto que hace falta. | Para elegir una receta concreta o un clip suelto con más control que en el editor. Para una imagen sencilla, «Crear una imagen». | sí (segundos a varios minutos) |
| Editar una foto | `/editar/foto` | Muestra tus imágenes y abre la que elijas en PhotoCraft (como Photoshop) para retocar fotos y portadas con capas. | Para retocar a mano; para algo rápido con IA, «Imagen con IA» dentro del video. | no |
| Editar un video a mano | `/editar/video` | Muestra tus videos y abre el que elijas en FilmCraft (como Premiere) con línea de tiempo para cortar y unir a mano. | Para un montaje fino a mano; los cambios de texto, escenas y subtítulos se hacen más rápido en el editor de Geeper. | no |
| Quitar o cambiar el fondo | `/fondo` | Deja una foto sin fondo (transparente) o le pone otro: un color, otra foto o el que describas. | Para recortar a una persona u objeto, o ponerlo en otro lugar. | sí (segundos (foto) a minutos (video)) |
| Modelos 3D | `/modelos-3d` | Tus modelos 3D: girarlos, ver su malla, subir uno (GLB), hacer una versión liviana con pocas caras, descargarlos (GLB, FBX, OBJ, STL) y abrirlos en Blender para cambiarlos. | Para ver, aligerar, descargar o retocar un modelo 3D que ya tienes (para un juego, una web o imprimirlo). | no |
| Ángulos | `/angulos` | Desde una foto saca la misma cosa vista desde otro ángulo (perfil, desde arriba, desde atrás). | Para tener más tomas de un producto o persona con una sola foto. | sí (1 a 3 min) |
| Elementos | `/elementos` | Guarda una persona, un producto o un lugar con sus fotos (hasta tres) para que salga igual en todo lo que se crea. Los avatares aparecen solos. | Cuando el mismo producto, lugar o personaje va a salir en varias imágenes o videos. Se elige en «Crear una imagen», «One-shot», «Tu foto en video» y «Nuevo video». | no |
| Varias fotos | `/varias-fotos` | Le hace el mismo arreglo a muchas fotos de una vez (hasta 40): luz y color, fondo blanco o transparente y la medida de cada red, sin cortar a la persona o el producto. También saca una sola foto en todas las medidas. Se descargan juntas. | Para las fotos de un catálogo, o para publicar la misma foto en varias redes. | no (unos segundos por foto) |
| Fotos de un video | `/fotos-de-video` | Saca fotos (cuadros) de un video. | Para una portada o imágenes sueltas de algo ya grabado. | no |
| Diseñar una portada | `/editar/portada` | Muestra tus imágenes y abre Avnac Studio (como Canva) para armar portadas, pósters y piezas para redes a mano. | Para una pieza con textos y formas a tu gusto; para retocar una foto, «Editar una foto». | no |
| Animar textos | `/editar/textos` | Muestra tus videos e imágenes y abre el que elijas en EffectCraft (como After Effects) para gráficos y textos en movimiento. | Para animaciones a medida; para algo rápido, «Añadir efecto animado» dentro del video. | no |
| Anuncios | `/anuncios` | Campañas de anuncios: ideas, guiones, variantes para comparar, «Hazla toda» (hace todos los videos de una campaña en fila), un calendario con todo lo planeado y publicado por negocio, producto, red y campaña (Anuncios → Calendario), «Aprueba la semana» (Anuncios → Aprueba la semana: lo aprobado se publica solo a su hora) y una página para que el cliente revise la campaña (Exportar). | Para vender algo con publicidad, ver qué toca publicar y cuándo, o dejar que Geeper publique lo aprobado. | al crear |
| Diagnóstico | `/diagnostico` | Revisa una página web, una tienda, un canal de YouTube o un perfil de red social (también LinkedIn): si Google y los asistentes de IA (ChatGPT, Claude, Perplexity) la encuentran y la pueden leer, le pone nota, dice por dónde se pierde la gente, qué arreglar en orden y cómo. Con «Dame ideas» reescribe los textos y propone videos. Las páginas de tus negocios se revisan solas cada semana y avisa si algo se daña. En «Clientes posibles» busca negocios de una zona a los que venderles, con qué le falta a cada uno y un mensaje listo para mandar tú. En «Qué pregunta la gente» ves qué se busca, qué dudas hay y qué videos crecen sobre un tema, y lo vuelve a mirar solo cada semana. | Para salir en Google o en ChatGPT, encontrar clientes nuevos, saber qué mejorar antes de gastar en anuncios, qué video hacer después según lo que la gente pregunta, o para mostrarle a un cliente qué le falla. | no (1 a 2 min) |
| Cuentas | `/cuentas` | Conecta tus redes (YouTube, TikTok, Instagram, Facebook) con su inicio de sesión oficial, con un clic. Cada negocio tiene sus propias cuentas: eliges el negocio arriba y lo que conectes queda en él; al publicar salen primero las del negocio del video. | Una vez por negocio, antes de publicar por primera vez, o para sumar otra cuenta a un negocio. | no |
| Resultados | `/resultados` | Cómo les fue a tus videos publicados: vistas, me gusta, comentarios, y si vas por encima o por debajo de lo normal en cada red. | Para ver qué funciona y repetirlo. | no |
| Qué funciona | `/que-funciona` | Sigue hasta 8 cuentas de tu rubro (YouTube, TikTok, Instagram) por marca y dice qué tienen en común los videos que destacan: cómo empiezan, cuánto duran y qué piden. Separa lo que conviene hacer, lo que ya hacen todos y lo que conviene dejar; muestra los que más se salieron de lo normal, qué pregunta la gente en los comentarios y a qué se parece un comienzo tuyo. Se lee solo cada semana y lo aprendido se usa en los guiones, los ganchos, los temas y los anuncios de esa marca. | Antes de decidir qué video hacer o cómo empezarlo, sobre todo si todavía no tienes videos publicados. Para analizar el gancho exacto de unos pocos videos, «Mira qué le funciona a otros» en Anuncios. | no (1 a 2 min la primera vez) |
| Mi negocio | `/negocios` | Tus marcas (propias o de clientes): lo que Geeper sabe de cada una y su imagen (logo, colores, letra, subtítulos, cierre y portadas), para que lo que crea suene y se vea como ella. Una empresa puede tener productos, cada uno con su propia identidad o con la de la empresa (varias marcas pueden compartir colores, letra y aspecto, cada una con su nombre, su logo y lo que ofrece). También guarda si la marca tiene página y cómo se ve, para que una web nueva se le parezca. Abajo, «Identidades»: las que no son de una sola marca. Cada negocio tiene su «Marketing»: qué vende con su precio (se escribe o se trae de su página con «Sacar catálogo de una web», que también baja el Excel para cargarlo en Farol o Booka) y lo que se puede decir, cuánto publicar y dónde, metas del mes, sus cuentas y su web (publicable con un botón), más «Crear la campaña del mes» y el reporte «Cómo le va». | Al empezar, cuando cambie algo de un negocio, o para que Geeper le arme y mida las campañas del mes. | no |
| Ayuda | `/ayuda` | Por dónde empezar, tutoriales, novedades, preguntas frecuentes y dónde contar un problema. | Cuando no sabes cómo se hace algo o algo salió mal. | no |
| Mis videos | `/videos` | La lista de tus proyectos de video, para abrirlos, ordenarlos o borrarlos. | Para volver a un video que ya empezaste. | no |
| Conectar otros programas | `/programas` | Maneja con palabras otros programas instalados (Kdenlive, GIMP, Inkscape, Audacity, LibreOffice, draw.io, n8n, Blender…). | Cuando lo que quieres lo hace un programa de tu computadora que no está en Apps. | no |
| De foto a 3D | `/foto-a-3d` | Convierte una foto de cualquier cosa (un producto, una persona, un animal) en un modelo 3D que se gira, con sus colores o sólo la forma. | Cuando tienes una foto y quieres la cosa en 3D para un video, una web, ArtCraft o Blender. Para un título o logo en 3D, «Escenas 3D». | sí (unos minutos; la primera vez baja de 7 a 10 GB) |
| Un lugar en 3D | `/lugar-3d` | Convierte la foto de un lugar (o una panorámica 360°) en un espacio en 3D con profundidad, para mover la cámara. | Para mover la cámara dentro de una foto de un paisaje, una calle o un cuarto. Sólo existe lo que se ve en la foto. | sí (alrededor de un minuto) |
| Configuración | `/configuracion` | Ajustes de Geeper: apariencia, idioma, espacio en disco, actualizaciones, modo avanzado. | Para cambiar cómo se ve o se comporta Geeper. | no |
| Sistema | `/sistema` | Revisa qué falta en el equipo y cómo arreglarlo. En «En línea» vigila las páginas de la persona y avisa en la campana si una deja de abrir o si su certificado está por vencer. En «Teléfono» convierte un iPhone o un Android en el panel de Geeper: ahí llegan los avisos y se contesta lo que necesita permiso. | Cuando algo no funciona, para saber si tu página está caída o para seguir Geeper desde el teléfono. | no |
| Canales en vivo | `/tv` | Los canales de tu lista .m3u se ven aquí mismo, pegando el link o eligiendo el archivo. La lista se guarda en este navegador y no hace falta instalar nada. | Para ver un canal en vivo desde el teléfono, la tablet o la PC sin Android. | no |
| En marcha | `/trabajos` | Lo que se está creando ahora y lo que espera turno, con su avance. | Para ver cuánto falta o por qué algo se detuvo. | no |

## Dentro de un video (editor del proyecto)

| Herramienta | Dónde | Qué hace | Cuándo conviene | Tarjeta |
| --- | --- | --- | --- | --- |
| Asistente del video | en el video | Lo que mejoraría el video, cada cosa con un botón «Hacerlo» y «Deshacer». | Siempre antes de publicar. | no |
| Editar lo que se dice | en el video | Cambiar el texto, los subtítulos, quitar palabras o silencios y reordenar escenas. | Para corregir o acortar sin rehacer el video. | no (al momento; crear el video de nuevo ~1 min) |
| Voz del video | en el video | Elegir otra voz escuchándola, clonar la tuya o diseñar una nueva. | Si la voz no convence. | al crear |
| Música | en el video | Elegir o crear música, ajustar su volumen y que los cortes sigan el ritmo. | Para darle energía al video. | al crear |
| Efectos de sonido | en el video | Casi 400 sonidos listos (puertas, animales, lluvia, cocina, golpes…) que se buscan escribiendo, o puestos solos en los cambios de escena, los textos y lo que nombra la voz. | Para remarcar momentos y dar ambiente. | al crear |
| Fotos reales | en el video | Cambia las escenas hechas con IA por fotos libres de internet, todas de una vez o una por una («Foto de internet»). El crédito, si hace falta, queda listo para la descripción. | Si el tema es algo que existe (un lugar, un oficio, una comida) y se quiere ver de verdad. | no (unos minutos) |
| Imagen con IA | en el video | Retocar con una instrucción la imagen de una escena o dibujar una nueva. | Si una imagen no encaja. | sí (~1 min) |
| Añadir efecto animado | en el video | Efectos en movimiento (flechas, brillos, marcos) elegidos viéndolos. | Para destacar algo sin abrir otro programa. | no |
| Planos de lanzamiento | en el video | Pantallas listas (precio, características, llamada a la acción) para poner sobre una escena. | En videos de producto o lanzamiento. | no |
| Cámara 3D | en el video | Una foto gana profundidad y la cámara se mueve delante de ella. | Para que una foto fija se vea viva. | sí |
| Escena 3D en el video | en el video | Poner en una escena una escena 3D ya hecha o crear una nueva. | Para un logo o producto en 3D dentro del video. | sí |
| Presentador / Tu avatar | en el video | Que un avatar presente el video o aparezca en una burbuja. | Para dar la cara sin grabarte. | sí (minutos por escena) |
| Onda de la voz | en el video | Una línea que se mueve con la voz. | En podcasts o videos de voz sola. | no |
| Rehacer la toma | en el video | Cambiar a la persona o la toma de una escena con IA. | Si una toma grabada salió mal. | sí |
| Portada del video | en el video | Elegir o crear la imagen de portada (miniatura). | Antes de publicar. | al crear |
| Versión en otro idioma | en el video | Crea una copia traducida, con voz y subtítulos en otro idioma. | Para llegar a otro público. | sí |
| Editar a mano en FilmCraft | en el video | «Abrir en FilmCraft», arriba en la página del video: lo abre ya cargado en una línea de tiempo. También da el paquete para Resolve. | Si quieres terminarlo a mano en un editor de video. | no |
| Publicar | en el video | Sube el video a tus redes con título, descripción y créditos: ahora, a la hora que elijas o a buena hora (Geeper la propone por cuenta). Para LinkedIn escribe el texto y tú lo copias y lo publicas. | Al final, con las cuentas ya conectadas. | no |

## Apps de Media

| App | Para qué | Se parece a | Cómo se instala |
| --- | --- | --- | --- |
| PhotoCraft | Editar una foto. Editor de fotos con capas, máscaras, filtros y archivos PSD. | Photoshop | versión web |
| LightCraft | Mejorar el color de fotos. Revelado de fotos sin dañar el original: luz, color, recortes. | Lightroom | versión web |
| VectorCraft | Dibujar un logo. Dibujo vectorial: logos, íconos, ilustraciones; abre .ai, .pdf y .eps. | Illustrator | versión web |
| DesignCraft | Armar un folleto o afiche. Maquetación de páginas: revistas, folletos, afiches. | InDesign | versión web |
| FigCraft | Diseñar pantallas. Diseño de interfaces y prototipos. | Figma | versión web |
| FilmCraft | Editar un video a mano. Editor de video no lineal con línea de tiempo. | Premiere o DaVinci Resolve | versión web |
| EffectCraft | Animar textos y gráficos. Gráficos en movimiento y composición por capas. | After Effects | versión web |
| SoundCraft | Grabar y mezclar audio. Estudio de audio multipista: grabar, cortar, mezclar. | Audition o Reaper | versión web |
| LoopCraft | Hacer una base musical. Estudio de música por patrones: ritmos, bucles y canciones con instrumentos incluidos. Todavía en pruebas. | FL Studio | programa (compilación nocturna) |
| AniCraft | Hacer dibujos animados. Animación 2D cuadro a cuadro. | Animate | programa de escritorio |
| DeckCraft | Hacer una presentación. Presentaciones y diapositivas. | PowerPoint o Keynote | versión web |
| PdfCraft | Hacer o editar un PDF. Leer, anotar y editar PDF. | Acrobat | versión web |
| WordCraft | Escribir un documento. Procesador de textos. | Word | versión web |
| GridCraft | Hacer una hoja de cálculo. Hoja de cálculo. | Excel | versión web |
| MailCraft | Leer tu correo y tu agenda. Correo, calendario, contactos y tareas en un solo programa (Microsoft 365, Outlook.com o IMAP). | Outlook | versión web |
| NoteCraft | Tomar notas. Cuadernos, secciones y páginas para escribir y dibujar, sin cuenta ni nube. Importa cuadernos de OneNote (.one). Todavía en pruebas: guarda una copia de lo importante. | OneNote | programa de escritorio |
| CADCraft | Dibujar un plano. Dibujo técnico y CAD. | AutoCAD | versión web |
| FontCraft | Ordenar y activar tus fuentes. Organiza tus fuentes en colecciones, mira cómo se ven y actívalas para usarlas en todos tus programas. Todavía en pruebas. | FontBase o Suitcase | se compila (Linux con Rust) |
| StencilCraft | Preparar un diseño para cortar. Prepara diseños para cortar en vinilo, esténcil o láser: contornos, puentes y etiquetas. Todavía en pruebas. | Cricut Design Space | programa (compilación nocturna) |
| SolidCraft | Diseñar una pieza en 3D. CAD 3D paramétrico: bocetos y sólidos que se pueden cambiar después. | SolidWorks o Fusion 360 | versión web |
| MaterialCraft | Crear materiales 3D. Materiales 3D con nodos. | Substance Designer | versión web |
| TextureCraft | Pintar un objeto 3D. Pintar texturas sobre modelos 3D. | Substance Painter | versión web |
| Craft Anything | Copiar la idea de una web o un juego. Mira cómo está hecho un sitio web, una app o un juego y arma tu propia versión con ayuda de la IA. Para construir necesita Claude Code instalado y con tu sesión iniciada. | un taller de sitios y apps | programa de escritorio |
| ArtCraft | Crear imágenes, video, música o voces con IA | Adobe Firefly | programa (usa la tarjeta) |

## Lo que el asistente hace por ti (manos)

El chat del asistente no sólo dice dónde ir: estas acciones las hace él, desde cualquier página, después del «sí»
de la persona (`src/lib/manos.ts`; las ejecuta `src/app/api/asistente/manos-servidor.ts` con las mismas rutas de la API que los
botones). Se pueden encadenar: «crea un video sobre X, tradúcelo al inglés y publícalo en YouTube».

| Acción | Id | Dónde vive | Qué hace | Tarjeta |
| --- | --- | --- | --- | --- |
| Crear un one-shot | `oneshot.crear` | One-shot | Crea una imagen con IA y la anima en un solo clip continuo, sin cortes, con música si quieres. | sí |
| Tu producto en video | `producto.video` | Tu foto en video | De una foto de tu producto hace tres tomas en un lugar bonito, las anima y les pone música. | sí |
| Crear un video de modelo | `modelo.crear` | Video de modelo | Crea una modelo o un modelo con IA que posa en un video corto de moda con música. | sí |
| Crear un avatar | `avatar.crear` | Avatares | Crea un presentador virtual (un retrato que luego habla en tus videos) desde una descripción o desde una foto tuya. | sí |
| Crear una escena 3D | `escena3d.crear` | Escenas 3D | Arma una animación 3D a partir de lo que describas (tu logo girando, un gráfico, un producto, un personaje que habla…). | sí |
| Crear una invitación | `invitacion.crear` | Invitaciones | Crea una invitación digital para una fiesta o evento (boda, XV, cumpleaños…) con fecha, lugar, mapa y confirmación por WhatsApp. | no |
| Copiar una voz | `voz.clonar` | Música y voz | Copia una voz (la tuya o la de alguien que te dio permiso) a partir de una grabación, para que diga tus guiones. | sí |
| Diseñar una voz | `voz.disenar` | Música y voz | Inventa una voz nueva a partir de una descripción («mujer joven, cálida, que hable despacio») para usarla en tus videos. | sí |
| Quitar el fondo de una foto | `imagen.fondo` | Quitar o cambiar el fondo | Le quita el fondo a una imagen y deja sólo a la persona u objeto (PNG transparente, en la biblioteca). | sí |
| Pasar una foto a 3D | `imagen.a3d` | De foto a 3D | Convierte la foto de una cosa, una persona o un animal en un modelo 3D con sus colores, que se gira y se puede abrir en Blender. | sí |
| Ver una foto desde otro ángulo | `imagen.angulo` | Ángulos | Crea otra versión de una imagen como si la cámara estuviera en otro lugar (de lado, de perfil, desde arriba…). | sí |
| Conectar una cuenta | `cuenta.conectar` | Cuentas | Conecta tu cuenta de YouTube, TikTok, Instagram o Facebook para publicar desde Geeper (te lleva a la página de la red para dar permiso). | no |
| Crear un video | `video.crear` | Nuevo video | Crea un video corto completo sobre un tema (guion, voz, imágenes, música y el video terminado) con el estilo de tu negocio. | sí |
| Terminar el video | `video.armar` | en el video | Arma la versión final del video abierto para verla, descargarla o publicarla. | sí |
| Hacer otra versión en otro idioma | `video.traducir` | en el video | Crea una copia del video en otro idioma (inglés, portugués, francés, italiano o español) con la voz y los subtítulos traducidos. | sí |
| Crear música nueva para el video | `video.musica` | en el video | Compone música original para el video con el ánimo que pidas (alegre, tranquila, épica…) y la pone debajo. | sí |
| Poner efectos de sonido en el video | `video.sonidos` | en el video | Pone sonidos solos (cambios de escena, textos y lo que nombra la voz) o uno en particular (lluvia, puerta, aplausos…) en el segundo que digas. | no |
| Poner fotos reales en el video | `video.fotos` | en el video | Cambia las escenas hechas con IA por fotos libres de internet de lo que cuenta cada una. No toca las fotos ni los videos propios. | no |
| Rehacer la voz | `video.voz` | en el video | Vuelve a grabar la voz del video con el guion actual (sirve después de cambiar el texto). | sí |
| Publicar el video | `video.publicar` | Cuentas | Sube la versión final aprobada del video a una red conectada (YouTube, TikTok, Instagram…), con su nombre de título. | no |
| Sacar clips de un video largo | `clips.buscar` | Clips | Busca los mejores momentos de un video largo (enlace de YouTube, Twitch… o un archivo) para convertirlos en clips cortos. | sí |
| Buscar ideas de videos | `ideas.video` | Nuevo video | Busca ideas de videos sobre un tema con lo que está funcionando ahora en YouTube. | no |
| Crear una web parecida a otra | `web.desdeOtra` | Webs | Mira otra página web como un visitante (con el replicador de Craft Anything) y crea una web de tu negocio que se le parece: colores, letras y el orden de sus partes, lista para cambiar a mano. Sus textos sólo se copian si la web es tuya. | no |
| Revisar una página | `pagina.revisar` | Diagnóstico | Revisa una web, una tienda o un canal de YouTube: si Google y los asistentes de IA (ChatGPT, Claude, Perplexity) la encuentran, qué falla y qué arreglar primero. | no |
| Buscar clientes posibles | `clientes.buscar` | Diagnóstico | Busca negocios de una zona a los que venderles, dice qué le falta a cada uno y deja un mensaje listo. No le escribe a nadie. | no |
| Aprender de otra cuenta | `cuenta.seguir` | Qué funciona | Sigue una cuenta pública de YouTube, TikTok o Instagram en «Qué funciona» para saber qué tienen en común sus videos que destacan. | no |
| Ver qué pregunta la gente | `gente.pregunta` | Diagnóstico | Mira qué busca, qué pregunta y qué videos ve la gente sobre un tema, para saber de qué hacer el próximo video. | no |
| Crear una página web | `web.crear` | Webs | Crea la página web de tu negocio lista para publicar (con WhatsApp, horarios, productos…), que luego ajustas a mano. | no |
| Crear una campaña de anuncios | `campana.crear` | Anuncios | Abre una campaña de anuncios nueva con su nombre; dentro la completas con el asistente de creación. | no |
| Crear un juego | `juego.crear` | Juegos | Crea un juego para el navegador a partir de lo que cuentes (qué haces, contra qué, cómo se gana). | sí |
| Instalar una app | `app.instalar` | Apps | Instala (o actualiza) una app de Media: VectorCraft, FilmCraft, PhotoCraft y las demás. | no |
| Abrir una app | `app.abrir` | Apps | Abre una app de Media instalada en su propia ventana. | no |
| Pedírselo a una app | `app.pedir` | Apps | Le pasa el pedido al asistente que maneja una app de Media por dentro (dibujar un logo en VectorCraft, editar en FilmCraft…). | sí |
| Hacerlo con un programa | `programa.pedir` | Conectar otros programas | Le pasa el pedido a «Programas», que propone la orden exacta en un programa instalado (GIMP, Inkscape, Kdenlive, LibreOffice…) y la corre si dices que sí. | no |
| Pedírselo a ShadyAI | `shady.pedir` | ShadyAI | Le pasa el pedido a ShadyAI: un chat de uso general que también puede cambiar el código de Geeper (sumar un botón, arreglar algo, una función nueva). | no |
| Crear una canción o música | `audio.musica` | Música y voz | Compone una pieza de música suelta (instrumental o con letra), que queda en la biblioteca para usarla donde quieras. | sí |
| Grabar una voz que diga un texto | `audio.voz` | Música y voz | Convierte un texto en audio con una de tus voces (locución, mensaje, narración), que queda en la biblioteca. | no |
| Hacerle algo a una foto | `imagen.accion` | Crear una imagen | Transforma una foto de la persona con una acción lista: tu producto en un lugar bonito, foto de catálogo, tu logo en un objeto, alguien muestra tu producto, tu plato, para el menú, portada llamativa, un anuncio con tu producto, foto profesional tuya, hazme un dibujo, foto con movimiento, agrandar los bordes, cambiar la luz, arreglar una foto vieja, que se vea más nítida, redecorar un cuarto, ponle ambiente de fiesta, tarjeta para felicitar. | sí |
| Crear una imagen | `imagen.crear` | Crear una imagen | Crea imágenes nuevas a partir de una descripción (hasta 4 a la vez), que quedan en la biblioteca. | sí |
| Crear un tablero de ideas | `tablero.crear` | Tablero de ideas | Abre un tablero nuevo para juntar imágenes de referencia y crear a partir de ellas. | no |
| Crear una identidad | `estilo.crear` | Mi negocio | Crea una identidad nueva (colores, letras, voz y forma de los videos) para un canal o para varias marcas. | no |
| Agregar un negocio | `negocio.crear` | Mi negocio | Suma un negocio a «Mi negocio» para que los videos, webs y anuncios usen sus datos. | no |
