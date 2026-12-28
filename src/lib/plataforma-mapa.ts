/**
 * El mapa de Geeper: qué hace cada parte, cuándo conviene, si usa la tarjeta de video y cuánto tarda. Es lo que
 * saben de la plataforma entera el chat del asistente, sus IAs, ShadyAI y los agentes (docs/PLATAFORMA.md sale
 * de aquí con `pnpm plataforma:mapa`). Puro y sin `node:`: lo puede usar también el navegador.
 *
 * Va tipado con las secciones del menú (`destinos.ts`): una sección nueva sin su entrada aquí no compila.
 * Las apps de Media (Craft) y los programas conectados se describen aparte (craft-wiki.ts y programas.ts);
 * conocimiento.ts junta todo para elegir.
 */
import type { IdDestino } from "./destinos";

/** Cuánto usa la tarjeta de video: «no», sólo al crear algo con IA («al crear»), o siempre («sí»). */
export type UsoTarjeta = "no" | "al crear" | "sí";

export interface ParteGeeper {
  /** El nombre que ve la persona (el mismo que «destinos.<id>.titulo» en mensajes/es.json). */
  nombre: string;
  /** Qué hace, en una frase simple. */
  que: string;
  /** Cuándo conviene usarla (y, si hace falta, cuándo otra cosa es mejor). */
  cuando: string;
  tarjeta: UsoTarjeta;
  /** Cuánto tarda lo típico, en palabras («1 a 3 min»). */
  tarda?: string;
}

export const MAPA: Record<IdDestino, ParteGeeper> = {
  inicio: { nombre: "Inicio", que: "La portada: lo que conviene hacer hoy en tus videos y accesos para empezar a crear.", cuando: "Para saber por dónde seguir o empezar algo nuevo.", tarjeta: "no" },
  biblioteca: { nombre: "Biblioteca", que: "Todo lo que hiciste en un solo lugar: videos, imágenes, audios, avatares, escenas 3D, webs, juegos, clips. Cada cosa se cambia a mano con «Abrir en…» (audios en SoundCraft, imágenes en PhotoCraft, videos en FilmCraft, 3D en Blender) y lo exportado vuelve como copia; se eligen varias para eliminarlas. «Abrir mi carpeta» muestra las copias de lo terminado, ordenadas por marca y tipo.", cuando: "Para encontrar y reutilizar algo ya hecho en vez de crearlo de nuevo.", tarjeta: "no" },
  videos: { nombre: "Mis videos", que: "La lista de tus proyectos de video, para abrirlos, ordenarlos o borrarlos.", cuando: "Para volver a un video que ya empezaste.", tarjeta: "no" },
  apps: { nombre: "Apps", que: "Programas completos (las apps Craft y ArtCraft) para editar fotos, logos, video a mano, audio, música, documentos, PDF, 3D y más, más tus fuentes de letra.", cuando: "Cuando quieres hacerlo tú a mano con un programa de verdad, o algo que Geeper no hace por sí solo.", tarjeta: "no", tarda: "instalar: 1 a 5 min (FontCraft se compila: ~10 min)" },
  shady: { nombre: "ShadyAI", que: "Un chat de uso general que además puede cambiar el código de Geeper y de los otros sistemas del dueño. En «Packs de skills» puedes instalar guías, destacar skills de Claude Code y Codex en el menú / y consultar los conectores configurados. En «Mapas de código» muestra cómo está armado cada repo (ciclos, funciones difíciles) y responde preguntas sobre él con un diagrama. En «Seguridad» avisa si un repo tiene claves guardadas por error, dependencias con fallos conocidos o código riesgoso, y deja listo el pedido para arreglarlo. También avisa si una skill de tus agentes cambió y ahora trae algo raro. En «Lo aprendido» están las reglas que corregiste una vez y que siguen todos los agentes: puedes confirmarlas, enseñar otras o retirarlas.", cuando: "Para preguntas generales, para pedir un cambio en Geeper mismo, para saber si tus repos son seguros o para entender cómo funciona por dentro.", tarjeta: "no" },
  nuevo: { nombre: "Nuevo video", que: "Crea un video corto completo desde un tema (guion, voz, imágenes y subtítulos), desde una página web o desde material propio. «Una escena de acción» muestra algo que pasa (un gato que corre y salta a la piscina) en video real, sin narrador; antes puedes ver un ensayo con formas simples y elegir la cámara, sin filmar. Acepta un lote: un tema por línea.", cuando: "Para empezar un video desde cero.", tarjeta: "sí", tarda: "3 a 10 min por video" },
  videoModelo: { nombre: "Video de modelo", que: "Con un clic crea una modelo o un modelo con IA (puedes decir cómo es y elegirla entre varios retratos), le hace fotos en varias poses, elige las mejores, las anima y las une en un video corto con música. Quien posó queda en «Avatares» y puede volver a posar.", cuando: "Para un video de moda sin grabar a nadie. Para que alguien hable, «Avatares»; para contar un tema, «Nuevo video».", tarjeta: "sí", tarda: "unos 45 min" },
  oneShot: { nombre: "One-shot", que: "Con un clic crea una imagen con IA desde tu descripción y la anima en un solo clip continuo de 5 segundos a varios minutos, sin cortes, con música si quieres. Puede salir alguien de «Avatares» que no venga de una foto.", cuando: "Para una toma corta y llamativa. Para una historia con voz, «Nuevo video»; para varias tomas de algo que pasa, «Una escena de acción».", tarjeta: "sí", tarda: "10 a 25 min; uno de 1 min, más de una hora; uno de 10 min, unas 14 horas" },
  crearImagen: { nombre: "Crear una imagen", que: "Escribe lo que quieres ver y salen una, dos o cuatro imágenes, cuadradas, horizontales o verticales. Guarda las que hiciste y trae ideas por tema.", cuando: "Para una imagen suelta desde cero. Para partir de fotos tuyas, «Tablero de ideas»; para otras recetas de IA, «Workflows».", tarjeta: "sí", tarda: "alrededor de un minuto; la primera vez baja el modelo" },
  imagenes: { nombre: "Workflows", que: "Eliges qué quieres hacer (cambiar, animar o mejorar una foto, quitar el fondo, mejorar un video, crear música…) y Geeper muestra las recetas de IA (ComfyUI) que lo hacen, con la que mejor funciona en esta PC primero. Al abrir una sólo pide la foto o el texto que hace falta.", cuando: "Para elegir una receta concreta o un clip suelto con más control que en el editor. Para una imagen sencilla, «Crear una imagen».", tarjeta: "sí", tarda: "segundos a varios minutos" },
  audio: { nombre: "Música y voz", que: "Crea música con IA (también canciones con letra) y convierte texto en voz para narraciones.", cuando: "Para una música o una locución propia; para cambiar la del video, usa «Voz» o «Música» dentro del video.", tarjeta: "sí", tarda: "1 a 5 min" },
  clips: { nombre: "Clips", que: "Saca los mejores momentos de un video largo (directo, VOD, grabación) como videos cortos con gancho y subtítulos: de a uno o los mejores de una vez.", cuando: "Cuando ya tienes un video largo y quieres varios cortos de él.", tarjeta: "no", tarda: "transcribir: unos minutos" },
  grabar: { nombre: "Grabar la pantalla", que: "Graba la pantalla, una ventana o una pestaña desde el navegador, con tu voz y el sonido de lo que muestras. Al terminar la lleva a un video de demostración, a «Clips» o la descarga. En la app de escritorio se abre en el navegador.", cuando: "Para mostrar cómo funciona un producto, una página o un programa tuyo; si es una página pública, «Nuevo video → Desde una página web» la recorre sola.", tarjeta: "no" },
  avatares: { nombre: "Avatares", que: "Crea un personaje que habla (de una foto o tu propia cara y voz) para presentar tus videos. Desde su tarjeta también lo llevas a «One-shot» y, si se creó ahí, a «Video de modelo», y lo haces en 3D: un modelo con esqueleto que saluda, habla con las manos, camina, baila y celebra, para verlo o descargarlo.", cuando: "Para que alguien dé la cara en el video sin grabarte.", tarjeta: "sí", tarda: "crear: 10 a 30 min" },
  escenas3d: { nombre: "Escenas 3D", que: "Títulos, logos, productos y personajes en 3D animados con Blender, desde plantillas.", cuando: "Para una entrada, un logo o un producto que luzca en 3D.", tarjeta: "sí", tarda: "render: minutos" },
  fotoA3d: { nombre: "De foto a 3D", que: "Convierte una foto de cualquier cosa (un producto, una persona, un animal) en un modelo 3D que se gira, con sus colores o sólo la forma.", cuando: "Cuando tienes una foto y quieres la cosa en 3D para un video, una web, ArtCraft o Blender. Para un título o logo en 3D, «Escenas 3D».", tarjeta: "sí", tarda: "unos minutos; la primera vez baja de 7 a 10 GB" },
  lugar3d: { nombre: "Un lugar en 3D", que: "Convierte la foto de un lugar (o una panorámica 360°) en un espacio en 3D con profundidad, para mover la cámara.", cuando: "Para mover la cámara dentro de una foto de un paisaje, una calle o un cuarto. Sólo existe lo que se ve en la foto.", tarjeta: "sí", tarda: "alrededor de un minuto" },
  editarFoto: { nombre: "Editar una foto", que: "Muestra tus imágenes y abre la que elijas en PhotoCraft (como Photoshop) para retocar fotos y portadas con capas.", cuando: "Para retocar a mano; para algo rápido con IA, «Imagen con IA» dentro del video.", tarjeta: "no" },
  editarVideo: { nombre: "Editar un video a mano", que: "Muestra tus videos y abre el que elijas en FilmCraft (como Premiere) con línea de tiempo para cortar y unir a mano.", cuando: "Para un montaje fino a mano; los cambios de texto, escenas y subtítulos se hacen más rápido en el editor de Geeper.", tarjeta: "no" },
  quitarFondo: { nombre: "Quitar o cambiar el fondo", que: "Deja una foto sin fondo (transparente) o le pone otro: un color, otra foto o el que describas.", cuando: "Para recortar a una persona u objeto, o ponerlo en otro lugar.", tarjeta: "sí", tarda: "segundos (foto) a minutos (video)" },
  modelos3d: { nombre: "Modelos 3D", que: "Tus modelos 3D: girarlos, ver su malla, subir uno (GLB), hacer una versión liviana con pocas caras, descargarlos (GLB, FBX, OBJ, STL) y abrirlos en Blender para cambiarlos.", cuando: "Para ver, aligerar, descargar o retocar un modelo 3D que ya tienes (para un juego, una web o imprimirlo).", tarjeta: "no" },
  angulos: { nombre: "Ángulos", que: "Desde una foto saca la misma cosa vista desde otro ángulo (perfil, desde arriba, desde atrás).", cuando: "Para tener más tomas de un producto o persona con una sola foto.", tarjeta: "sí", tarda: "1 a 3 min" },
  fotosDeVideo: { nombre: "Fotos de un video", que: "Saca fotos (cuadros) de un video.", cuando: "Para una portada o imágenes sueltas de algo ya grabado.", tarjeta: "no" },
  portada: { nombre: "Diseñar una portada", que: "Muestra tus imágenes y abre Avnac Studio (como Canva) para armar portadas, pósters y piezas para redes a mano.", cuando: "Para una pieza con textos y formas a tu gusto; para retocar una foto, «Editar una foto».", tarjeta: "no" },
  animarTextos: { nombre: "Animar textos", que: "Muestra tus videos e imágenes y abre el que elijas en EffectCraft (como After Effects) para gráficos y textos en movimiento.", cuando: "Para animaciones a medida; para algo rápido, «Añadir efecto animado» dentro del video.", tarjeta: "no" },
  tablero: { nombre: "Tablero de ideas", que: "Un tablero para juntar referencias, notas e imágenes y armar la idea de un video.", cuando: "Antes de crear, para ordenar ideas.", tarjeta: "no" },
  invitaciones: { nombre: "Invitaciones", que: "Invitaciones interactivas para eventos (boda, cumpleaños) con confirmación y enlace para compartir.", cuando: "Para un evento, no para un video.", tarjeta: "al crear" },
  webs: { nombre: "Webs", que: "Crea páginas a mano, con IA o desde una referencia. Webs y Sites comparten los borradores. Puedes duplicar una web o adaptar su diseño con un repositorio de ShadyAI y revisar el resultado antes de publicar.", cuando: "Para tener una página de tu negocio o producto; luego se puede mostrar en un video con «Nuevo → Desde una página web».", tarjeta: "al crear" },
  juegos: { nombre: "Juegos", que: "Crea un juego para el navegador describiéndolo; se juega, se graba una partida y se publica. También tus juegos de consola.", cuando: "Para un juego propio, un anuncio jugable o grabar gameplay.", tarjeta: "sí", tarda: "1 a 3 h por juego" },
  tv: { nombre: "Canales en vivo", que: "Los canales de tu lista .m3u se ven aquí mismo, pegando el link o eligiendo el archivo. La lista se guarda en este navegador y no hace falta instalar nada.", cuando: "Para ver un canal en vivo desde el teléfono, la tablet o la PC sin Android.", tarjeta: "no" },
  anuncios: { nombre: "Anuncios", que: "Campañas de anuncios: ideas, guiones, variantes para comparar, «Hazla toda» (hace todos los videos de una campaña en fila), un calendario con todo lo planeado y publicado por negocio, producto, red y campaña (Anuncios → Calendario), «Aprueba la semana» (Anuncios → Aprueba la semana: lo aprobado se publica solo a su hora) y una página para que el cliente revise la campaña (Exportar).", cuando: "Para vender algo con publicidad, ver qué toca publicar y cuándo, o dejar que Geeper publique lo aprobado.", tarjeta: "al crear" },
  diagnostico: { nombre: "Diagnóstico", que: "Revisa una página web, una tienda, un canal de YouTube o un perfil de red social (también LinkedIn): si Google y los asistentes de IA (ChatGPT, Claude, Perplexity) la encuentran y la pueden leer, le pone nota, dice por dónde se pierde la gente, qué arreglar en orden y cómo. Con «Dame ideas» reescribe los textos y propone videos. Las páginas de tus negocios se revisan solas cada semana y avisa si algo se daña. En «Clientes posibles» busca negocios de una zona a los que venderles, con qué le falta a cada uno y un mensaje listo para mandar tú.", cuando: "Para salir en Google o en ChatGPT, encontrar clientes nuevos, saber qué mejorar antes de gastar en anuncios, qué video hacer después, o para mostrarle a un cliente qué le falla.", tarjeta: "no", tarda: "1 a 2 min" },
  cuentas: { nombre: "Cuentas", que: "Conecta tus redes (YouTube, TikTok, Instagram, Facebook) con su inicio de sesión oficial, con un clic. Cada negocio tiene sus propias cuentas: eliges el negocio arriba y lo que conectes queda en él; al publicar salen primero las del negocio del video.", cuando: "Una vez por negocio, antes de publicar por primera vez, o para sumar otra cuenta a un negocio.", tarjeta: "no" },
  resultados: { nombre: "Resultados", que: "Cómo les fue a tus videos publicados: vistas, me gusta, comentarios.", cuando: "Para ver qué funciona y repetirlo.", tarjeta: "no" },
  queFunciona: { nombre: "Qué funciona", que: "Sigue hasta 8 cuentas de tu rubro (YouTube, TikTok, Instagram) por marca y dice qué tienen en común los videos que destacan: cómo empiezan, cuánto duran y qué piden. Separa lo que conviene hacer, lo que ya hacen todos y lo que conviene dejar; muestra los que más se salieron de lo normal, qué pregunta la gente en los comentarios y a qué se parece un comienzo tuyo. Se lee solo cada semana y lo aprendido se usa en los guiones, los ganchos, los temas y los anuncios de esa marca.", cuando: "Antes de decidir qué video hacer o cómo empezarlo, sobre todo si todavía no tienes videos publicados. Para analizar el gancho exacto de unos pocos videos, «Mira qué le funciona a otros» en Anuncios.", tarjeta: "no", tarda: "1 a 2 min la primera vez" },
  negocio: { nombre: "Mi negocio", que: "Tus marcas (propias o de clientes): lo que Geeper sabe de cada una y su imagen (logo, colores, letra, subtítulos, cierre y portadas), para que lo que crea suene y se vea como ella. Una empresa puede tener productos, cada uno con su propia identidad o con la de la empresa (varias marcas pueden compartir colores, letra y aspecto, cada una con su nombre, su logo y lo que ofrece). También guarda si la marca tiene página y cómo se ve, para que una web nueva se le parezca. Abajo, «Identidades»: las que no son de una sola marca. Cada negocio tiene su «Marketing»: qué vende con su precio (se escribe o se trae de su página con «Sacar catálogo de una web», que también baja el Excel para cargarlo en Farol o Booka) y lo que se puede decir, cuánto publicar y dónde, metas del mes, sus cuentas y su web (publicable con un botón), más «Crear la campaña del mes» y el reporte «Cómo le va».", cuando: "Al empezar, cuando cambie algo de un negocio, o para que Geeper le arme y mida las campañas del mes.", tarjeta: "no" },
  trabajos: { nombre: "En marcha", que: "Lo que se está creando ahora y lo que espera turno, con su avance.", cuando: "Para ver cuánto falta o por qué algo se detuvo.", tarjeta: "no" },
  programas: { nombre: "Conectar otros programas", que: "Maneja con palabras otros programas instalados (Kdenlive, GIMP, Inkscape, Audacity, LibreOffice, draw.io, n8n, Blender…).", cuando: "Cuando lo que quieres lo hace un programa de tu computadora que no está en Apps.", tarjeta: "no" },
  ayuda: { nombre: "Ayuda", que: "Por dónde empezar, tutoriales, novedades, preguntas frecuentes y dónde contar un problema.", cuando: "Cuando no sabes cómo se hace algo o algo salió mal.", tarjeta: "no" },
  configuracion: { nombre: "Configuración", que: "Ajustes de Geeper: apariencia, idioma, espacio en disco, actualizaciones, modo avanzado.", cuando: "Para cambiar cómo se ve o se comporta Geeper.", tarjeta: "no" },
  sistema: { nombre: "Sistema", que: "Revisa qué falta en el equipo y cómo arreglarlo. En «En línea» vigila las páginas de la persona y avisa en la campana si una deja de abrir o si su certificado está por vencer. En «Teléfono» convierte un iPhone o un Android en el panel de Geeper: ahí llegan los avisos y se contesta lo que necesita permiso.", cuando: "Cuando algo no funciona, para saber si tu página está caída o para seguir Geeper desde el teléfono.", tarjeta: "no" },
};

/** Lo que se hace dentro de un video abierto (en el editor del proyecto), no en una sección del menú. */
export interface HerramientaVideo extends ParteGeeper {
  id: string;
  /** Palabras con las que alguien lo pediría (además del nombre y la descripción). */
  palabras: string;
}

export const DENTRO_DEL_VIDEO: HerramientaVideo[] = [
  { id: "asistente", nombre: "Asistente del video", que: "Lo que mejoraría el video, cada cosa con un botón «Hacerlo» y «Deshacer».", cuando: "Siempre antes de publicar.", tarjeta: "no", palabras: "mejorar revisar que falta consejo recomendaciones gancho" },
  { id: "texto", nombre: "Editar lo que se dice", que: "Cambiar el texto, los subtítulos, quitar palabras o silencios y reordenar escenas.", cuando: "Para corregir o acortar sin rehacer el video.", tarjeta: "no", tarda: "al momento; crear el video de nuevo ~1 min", palabras: "subtitulos texto silencios cortar palabras escenas orden quitar corregir" },
  { id: "voz", nombre: "Voz del video", que: "Elegir otra voz escuchándola, clonar la tuya o diseñar una nueva.", cuando: "Si la voz no convence.", tarjeta: "al crear", palabras: "voz narrador locucion clonar cambiar voz" },
  { id: "musica", nombre: "Música", que: "Elegir o crear música, ajustar su volumen y que los cortes sigan el ritmo.", cuando: "Para darle energía al video.", tarjeta: "al crear", palabras: "musica cancion ritmo fondo volumen" },
  { id: "efectosSonido", nombre: "Efectos de sonido", que: "Agregar sonidos (incluidos, ya creados o descritos con palabras) en un momento exacto.", cuando: "Para remarcar momentos.", tarjeta: "al crear", palabras: "sonido efecto whoosh golpe sfx" },
  { id: "imagenEscena", nombre: "Imagen con IA", que: "Retocar con una instrucción la imagen de una escena o dibujar una nueva.", cuando: "Si una imagen no encaja.", tarjeta: "sí", tarda: "~1 min", palabras: "imagen foto escena retocar cambiar imagen dibujar" },
  { id: "animados", nombre: "Añadir efecto animado", que: "Efectos en movimiento (flechas, brillos, marcos) elegidos viéndolos.", cuando: "Para destacar algo sin abrir otro programa.", tarjeta: "no", palabras: "efecto animado flecha brillo resaltar sticker" },
  { id: "planos", nombre: "Planos de lanzamiento", que: "Pantallas listas (precio, características, llamada a la acción) para poner sobre una escena.", cuando: "En videos de producto o lanzamiento.", tarjeta: "no", palabras: "precio caracteristicas llamada accion lanzamiento producto" },
  { id: "camara3d", nombre: "Cámara 3D", que: "Una foto gana profundidad y la cámara se mueve delante de ella.", cuando: "Para que una foto fija se vea viva.", tarjeta: "sí", palabras: "camara movimiento profundidad foto 3d parallax" },
  { id: "escena3d", nombre: "Escena 3D en el video", que: "Poner en una escena una escena 3D ya hecha o crear una nueva.", cuando: "Para un logo o producto en 3D dentro del video.", tarjeta: "sí", palabras: "3d logo producto escena" },
  { id: "presentador", nombre: "Presentador / Tu avatar", que: "Que un avatar presente el video o aparezca en una burbuja.", cuando: "Para dar la cara sin grabarte.", tarjeta: "sí", tarda: "minutos por escena", palabras: "avatar presentador persona cara habla" },
  { id: "onda", nombre: "Onda de la voz", que: "Una línea que se mueve con la voz.", cuando: "En podcasts o videos de voz sola.", tarjeta: "no", palabras: "onda podcast audio forma de onda" },
  { id: "rehacer", nombre: "Rehacer la toma", que: "Cambiar a la persona o la toma de una escena con IA.", cuando: "Si una toma grabada salió mal.", tarjeta: "sí", palabras: "rehacer toma cambiar persona reshoot" },
  { id: "portada", nombre: "Portada del video", que: "Elegir o crear la imagen de portada (miniatura).", cuando: "Antes de publicar.", tarjeta: "al crear", palabras: "portada miniatura thumbnail" },
  { id: "traducir", nombre: "Versión en otro idioma", que: "Crea una copia traducida, con voz y subtítulos en otro idioma.", cuando: "Para llegar a otro público.", tarjeta: "sí", palabras: "traducir idioma ingles doblaje otro idioma" },
  { id: "otroEditor", nombre: "Editar a mano en FilmCraft", que: "«Abrir en FilmCraft», arriba en la página del video: lo abre ya cargado en una línea de tiempo. También da el paquete para Resolve.", cuando: "Si quieres terminarlo a mano en un editor de video.", tarjeta: "no", palabras: "premiere resolve davinci otio exportar editor" },
  { id: "publicar", nombre: "Publicar", que: "Sube el video a tus redes con título, descripción y créditos. Para LinkedIn escribe el texto y tú lo copias y lo publicas.", cuando: "Al final, con las cuentas ya conectadas.", tarjeta: "no", palabras: "publicar subir youtube tiktok instagram linkedin redes" },
];

const TARJETA: Record<UsoTarjeta, string> = { no: "no usa la tarjeta", "al crear": "usa la tarjeta sólo al crear con IA", sí: "usa la tarjeta" };

/** Una línea por parte, para dar el mapa entero a una IA. */
export function lineaParte(p: ParteGeeper, donde: string): string {
  return `- ${p.nombre} (${donde}): ${p.que} Conviene: ${p.cuando} (${TARJETA[p.tarjeta]}${p.tarda ? `; tarda ${p.tarda}` : ""}).`;
}

/** Rutas de las secciones (sin depender del registro, para que esto siga siendo puro y chico). */
export function textoMapa(rutas: Partial<Record<IdDestino, string>>): string {
  return [
    "Secciones de Geeper (menú):",
    ...(Object.keys(MAPA) as IdDestino[]).map((id) => lineaParte(MAPA[id], rutas[id] ?? id)),
    "",
    "Dentro de un video abierto (editor del proyecto):",
    ...DENTRO_DEL_VIDEO.map((h) => lineaParte(h, "en el video")),
  ].join("\n");
}
