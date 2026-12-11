/**
 * Catálogo de las escenas 3D (lo usan la página y el servidor; sin imports de Node). Cada plantilla está
 * hecha en py/blender/escena3d.py; aquí va lo que la persona ve y puede cambiar.
 */

export const PLANTILLAS_3D = ["texto", "personaje", "datos", "logo", "producto", "objeto", "fondo", "caja", "capas", "pantalla", "domino", "torre", "frasco"] as const;
export type Plantilla3d = (typeof PLANTILLAS_3D)[number];

export type Campo3d = "texto" | "logo" | "imagen" | "estilo" | "movimiento" | "estilo_fondo" | "colores_logo" | "datos" | "personaje" | "dialogo" | "superficie" | "adornos" | "objeto" | "capas" | "pantalla" | "aparato" | "porcentaje";

export interface InfoPlantilla3d {
  id: Plantilla3d;
  nombre: string;
  /** Una frase: para qué sirve. */
  para: string;
  campos: Campo3d[];
  /** Campos que hacen falta sí o sí. */
  obligatorios: Campo3d[];
  /** Qué colores usa y cómo se llaman para esta plantilla. */
  colores: { principal: string; acento: string | null };
  /** Texto de ejemplo para el campo «texto». */
  ejemploTexto?: string;
  etiquetaTexto?: string;
}

export const INFO_PLANTILLAS: Record<Plantilla3d, InfoPlantilla3d> = {
  texto: {
    id: "texto", nombre: "Título en 3D", para: "Una frase grande en 3D que entra con movimiento. Para abrir un video o anunciar algo.",
    campos: ["texto", "estilo", "movimiento"], obligatorios: ["texto"], colores: { principal: "Color de las letras", acento: null },
    ejemploTexto: "¡Oferta del día!", etiquetaTexto: "¿Qué dice?",
  },
  personaje: {
    id: "personaje", nombre: "Personaje que habla", para: "Un personaje 3D dice lo que escribas con la voz que elijas: mueve la boca, parpadea y hace gestos.",
    campos: ["personaje", "dialogo"], obligatorios: ["dialogo"], colores: { principal: "Color del personaje", acento: "Color de los detalles" },
  },
  datos: {
    id: "datos", nombre: "Gráfico con tus datos", para: "Barras, un anillo o un número grande que se arman solos con tus cifras. Para explicar algo con números.",
    campos: ["datos", "texto", "estilo"], obligatorios: ["datos"], colores: { principal: "Color de las barras", acento: "Color para resaltar" },
    ejemploTexto: "Ventas por mes", etiquetaTexto: "Título del gráfico (opcional)",
  },
  logo: {
    id: "logo", nombre: "Tu logo en 3D", para: "Tu logo gira, entra y le pasa un brillo. Para el inicio o el cierre.",
    campos: ["logo", "estilo", "colores_logo"], obligatorios: ["logo"], colores: { principal: "Color del logo (si no usas los suyos)", acento: null },
  },
  producto: {
    id: "producto", nombre: "Tu producto en un pedestal", para: "La foto de tu producto flota sobre un pedestal que gira, con su precio arriba.",
    campos: ["imagen", "texto", "estilo", "superficie", "adornos"], obligatorios: ["imagen"], colores: { principal: "Color del pedestal", acento: "Color del precio y del aro" },
    ejemploTexto: "$19.99", etiquetaTexto: "Precio o frase corta (opcional)",
  },
  objeto: {
    id: "objeto", nombre: "Un objeto en 3D", para: "Elige un objeto (taza, trofeo, moneda, letrero…), ponle tus colores y tu texto, y entra en escena girando.",
    campos: ["objeto", "texto", "estilo", "movimiento"], obligatorios: [], colores: { principal: "Color del objeto", acento: "Color de los detalles" },
    ejemploTexto: "¡Campeón!", etiquetaTexto: "¿Qué dice? (opcional)",
  },
  fondo: {
    id: "fondo", nombre: "Fondo en movimiento", para: "Formas que flotan sin parar (se repite sin cortes). Para poner detrás de textos.",
    campos: ["estilo_fondo"], obligatorios: [], colores: { principal: "Color 1", acento: "Color 2" },
  },
  caja: {
    id: "caja", nombre: "Caja sorpresa", para: "Una caja de regalo se sacude, se abre con confeti y aparece tu mensaje o tu foto.",
    campos: ["texto", "imagen", "estilo"], obligatorios: [], colores: { principal: "Color de la caja", acento: "Color de la cinta y del mensaje" },
    ejemploTexto: "¡Nuevo!", etiquetaTexto: "¿Qué aparece? (o sube una foto)",
  },
  capas: {
    id: "capas", nombre: "Por dentro", para: "Un esquema que se abre y nombra cada capa: un pastel, un colchón, una hamburguesa, un filtro.",
    campos: ["capas", "texto", "estilo"], obligatorios: ["capas"], colores: { principal: "Color de la parte de afuera", acento: null },
    ejemploTexto: "Así es nuestro pastel", etiquetaTexto: "Título (opcional)",
  },
  pantalla: {
    id: "pantalla", nombre: "Tu pantalla en un aparato", para: "Tu captura o tu video se ve en un teléfono, una computadora o un reloj en 3D. Para mostrar una app o una página.",
    campos: ["pantalla", "aparato", "texto", "estilo"], obligatorios: ["pantalla"], colores: { principal: "Color del aparato", acento: "Color del título" },
    ejemploTexto: "Pide en 1 minuto", etiquetaTexto: "Frase arriba (opcional)",
  },
  domino: {
    id: "domino", nombre: "Dominó con tus palabras", para: "Fichas con tus letras caen una tras otra y al final aparece tu mensaje en grande.",
    campos: ["texto", "estilo"], obligatorios: ["texto"], colores: { principal: "Color de las fichas", acento: "Segundo color y mensaje" },
    ejemploTexto: "Ya abrimos", etiquetaTexto: "Tu mensaje",
  },
  torre: {
    id: "torre", nombre: "La torre se cae", para: "Una bola derriba una torre de bloques y aparece tu mensaje. Para anunciar un cambio o una oferta.",
    campos: ["texto", "estilo"], obligatorios: ["texto"], colores: { principal: "Color de los bloques", acento: "Segundo color y mensaje" },
    ejemploTexto: "¡Precios por el suelo!", etiquetaTexto: "Tu mensaje",
  },
  frasco: {
    id: "frasco", nombre: "Frasco que se llena", para: "Caen bolitas en un frasco: una por cada punto de tu porcentaje, con el número a la vista.",
    campos: ["porcentaje", "texto", "estilo"], obligatorios: [], colores: { principal: "Color de las bolitas", acento: "Segundo color y número" },
    ejemploTexto: "ya está vendido", etiquetaTexto: "¿Qué significa? (opcional)",
  },
};

export const MAX_CAPAS_3D = 5;
export const COLORES_CAPAS_3D = ["#e8b04b", "#f4e3c1", "#c8452d", "#6fae4f", "#7a4a2b"] as const;
export const CORTES_3D = [
  { id: "bloque", titulo: "Capas que se separan", texto: "Como un pastel abierto en el aire." },
  { id: "objeto", titulo: "Un objeto cortado", texto: "Se parte por la mitad y deja ver las capas." },
] as const;
export type Corte3d = (typeof CORTES_3D)[number]["id"];

export const ESTILOS_3D = [
  { id: "brillante", titulo: "Brillante", texto: "Como plástico pulido: colores vivos." },
  { id: "metal", titulo: "Metal", texto: "Refleja la luz como metal." },
  { id: "mate", titulo: "Mate", texto: "Suave, sin brillos." },
] as const;
export type Estilo3d = (typeof ESTILOS_3D)[number]["id"];

export const MOVIMIENTOS_3D = [
  { id: "entra", titulo: "Entra girando", texto: "Aparece de lejos dando media vuelta." },
  { id: "rebota", titulo: "Cae y rebota", texto: "Cae desde arriba y rebota." },
  { id: "gira", titulo: "Se balancea", texto: "Ya está en su lugar y se mueve suave." },
] as const;
export type Movimiento3d = (typeof MOVIMIENTOS_3D)[number]["id"];

export const FONDOS_3D = [
  { id: "burbujas", titulo: "Burbujas", texto: "Gotas grandes que se juntan y se separan." },
  { id: "particulas", titulo: "Partículas de luz", texto: "Puntitos que suben brillando." },
  { id: "atardecer", titulo: "Atardecer retro", texto: "Un sol a franjas y un piso de líneas que avanza." },
] as const;
export type EstiloFondo3d = (typeof FONDOS_3D)[number]["id"];

/**
 * Los objetos de «Un objeto en 3D»: la forma la arma Sculta (objetos3d.ts) y Blender le pone material,
 * luz y movimiento. `conTexto`: tiene un lugar para escribir (la placa del trofeo, la cara de la moneda…).
 */
export const OBJETOS_3D = [
  { id: "taza", titulo: "Taza", texto: "Para café, una marca o un día especial.", conTexto: false },
  { id: "botella", titulo: "Botella", texto: "Con tapa y etiqueta de tus colores.", conTexto: false },
  { id: "trofeo", titulo: "Trofeo", texto: "Copa con asas y una placa con tu texto.", conTexto: true },
  { id: "moneda", titulo: "Moneda", texto: "Una moneda con tu número o palabra.", conTexto: true },
  { id: "letrero", titulo: "Letrero", texto: "Un cartel con tu mensaje.", conTexto: true },
  { id: "estrella", titulo: "Estrella", texto: "Para premios, logros o lo mejor del día.", conTexto: false },
  { id: "corazon", titulo: "Corazón", texto: "Para San Valentín, gracias o «me gusta».", conTexto: false },
  { id: "engranaje", titulo: "Engranaje", texto: "Para trabajo, ajustes o algo que funciona.", conTexto: false },
] as const;
export type Objeto3d = (typeof OBJETOS_3D)[number]["id"];

export const PERSONAJES_3D = [
  { id: "bolita", titulo: "Bolita", texto: "Una mascota redonda y simpática, con ojos grandes." },
  { id: "robot", titulo: "Robot", texto: "Un robot con pantalla por cara y luces." },
  { id: "mapache", titulo: "Mapache", texto: "Con traje, antifaz y cola a rayas. Bueno para explicar." },
] as const;
export type Personaje3d = (typeof PERSONAJES_3D)[number]["id"];
/** Lo que dice el personaje: hasta 600 letras (cerca de 40 segundos de voz). */
export const MAX_DIALOGO = 600;
export const MAX_SEGUNDOS_PERSONAJE = 60;
export const MAX_PUNTOS_3D = 6;

/** «Tu pantalla en un aparato»: en cuál se ve. */
export const APARATOS_3D = [
  { id: "telefono", titulo: "Teléfono", texto: "Para apps y páginas en el celular." },
  { id: "portatil", titulo: "Computadora portátil", texto: "Para páginas y programas. Se abre al empezar." },
  { id: "reloj", titulo: "Reloj", texto: "Para avisos y cosas cortas." },
] as const;
export type Aparato3d = (typeof APARATOS_3D)[number]["id"];

/** De qué son las pilas del gráfico. */
export const PILAS_3D = [
  { id: "billetes", titulo: "Fajos de billetes", texto: "Para dinero. Son billetes inventados." },
  { id: "monedas", titulo: "Monedas", texto: "Doradas. Para ahorros, puntos o ventas." },
] as const;
export type Pila3d = (typeof PILAS_3D)[number]["id"];
/** Piezas de la pila más alta: como mucho. */
export const MAX_PIEZAS_PILA = 24;

/** Cuánto vale cada fajo o moneda: un número redondo (1, 2, 2.5 o 5) con el que la pila más alta no pasa de MAX_PIEZAS_PILA (función pura; 0 si no hay cifras mayores que cero). */
export function valorPorPieza(valores: number[]): number {
  const maximo = Math.max(0, ...valores);
  if (!maximo) return 0;
  const minimo = maximo / MAX_PIEZAS_PILA;
  const escala = 10 ** Math.floor(Math.log10(minimo));
  const paso = [1, 2, 2.5, 5, 10].find((p) => p * escala >= minimo * (1 - 1e-9))!;
  return Number((paso * escala).toPrecision(3));
}

export const TIPOS_DATOS_3D = [
  { id: "barras", titulo: "Barras", texto: "Para comparar cosas (meses, productos, países)." },
  { id: "numero", titulo: "Un número grande", texto: "Un dato que impacta. Con «%» se llena un aro." },
  { id: "pastel", titulo: "Anillo por partes", texto: "Cómo se reparte un todo (porcentajes)." },
  { id: "pilas", titulo: "Pilas", texto: "Billetes o monedas apilados: se ve cuánto es más." },
] as const;
export type TipoDatos3d = (typeof TIPOS_DATOS_3D)[number]["id"];
export const MAX_DATOS_3D = 6;

/** Video o una imagen fija (portada, publicación, foto de producto). */
export const SALIDAS_3D = [
  { id: "video", titulo: "Video", texto: "Con movimiento." },
  { id: "imagen", titulo: "Imagen", texto: "Una foto fija: portada, publicación o foto de producto." },
] as const;
export type Salida3d = (typeof SALIDAS_3D)[number]["id"];

/**
 * Detrás de la escena: el color elegido, una foto tuya, un lugar en 360° de Poly Haven (polyhaven-catalogo.ts)
 * o nada (para ponerla encima de otro video).
 */
export const FONDOS_SALIDA_3D = [
  { id: "color", titulo: "Color", texto: "Los colores que elegiste." },
  { id: "foto", titulo: "Una foto", texto: "Lo 3D aparece delante de una foto tuya o de un lugar real." },
  { id: "lugar", titulo: "Un lugar real", texto: "Dentro de un lugar de verdad, con su luz y el fondo desenfocado." },
  { id: "transparente", titulo: "Transparente", texto: "Sin fondo: para ponerlo encima de otro video o imagen." },
] as const;
export type FondoSalida3d = (typeof FONDOS_SALIDA_3D)[number]["id"];

export const COLORES_LOGO = [
  { id: "originales", titulo: "Los colores de tu logo", texto: "Sólo con un logo SVG." },
  { id: "principal", titulo: "Un solo color", texto: "Todo el logo del color que elijas." },
] as const;

/** El aspecto de toda la escena (distinto del material): normal o como un juego de los años 90. */
export const ACABADOS_3D = [
  { id: "normal", titulo: "Normal", texto: "Liso y con detalle." },
  { id: "retro", titulo: "Juego antiguo", texto: "Cuadriculado y tembloroso." },
] as const;
export type Acabado3d = (typeof ACABADOS_3D)[number]["id"];

/** Dónde está parado el personaje. */
export const ESCENARIOS_3D = [
  { id: "liso", titulo: "Fondo liso", texto: "Sólo tus colores." },
  { id: "patio", titulo: "En un patio", texto: "Con pasto, cerca y cielo." },
] as const;
export type Escenario3d = (typeof ESCENARIOS_3D)[number]["id"];

/** La hora y el tiempo de la escena (cielo, luz, bruma o lluvia). Sólo en las plantillas de `CON_AMBIENTE_3D`. */
export const AMBIENTES_3D = [
  { id: "ninguno", titulo: "Estudio", texto: "Luz pareja y tus colores." },
  { id: "atardecer", titulo: "Atardecer", texto: "Luz cálida y cielo naranja." },
  { id: "noche", titulo: "Noche", texto: "Oscuro, con luz azul." },
  { id: "niebla", titulo: "Niebla", texto: "Suave y misterioso." },
  { id: "lluvia", titulo: "Lluvia", texto: "Gotas y piso mojado." },
] as const;
export type Ambiente3d = (typeof AMBIENTES_3D)[number]["id"];
export const CON_AMBIENTE_3D: readonly Plantilla3d[] = ["texto", "personaje", "producto", "objeto"];

export interface Colores3d {
  fondo: string;
  fondo2: string | null;
  principal: string;
  acento: string;
}

/** Combinaciones listas, para no tener que elegir cuatro colores. */
export const PALETAS_3D: { id: string; nombre: string; colores: Colores3d }[] = [
  { id: "noche", nombre: "Noche dorada", colores: { fondo: "#14213d", fondo2: "#05070d", principal: "#fca311", acento: "#ffffff" } },
  { id: "neon", nombre: "Neón", colores: { fondo: "#1a0b2e", fondo2: "#05010a", principal: "#ff2e88", acento: "#2ef2ff" } },
  { id: "fresco", nombre: "Fresco", colores: { fondo: "#e9f5f2", fondo2: "#b9e4dc", principal: "#0f8b8d", acento: "#ec9a29" } },
  { id: "pastel", nombre: "Pastel", colores: { fondo: "#fff1f3", fondo2: "#ffd6e0", principal: "#ff8fab", acento: "#6c63ff" } },
  { id: "fuego", nombre: "Fuego", colores: { fondo: "#2b0a0a", fondo2: "#000000", principal: "#ff4d00", acento: "#ffd166" } },
  { id: "limpio", nombre: "Limpio", colores: { fondo: "#f4f4f4", fondo2: null, principal: "#111111", acento: "#e63946" } },
];

export const CALIDADES_3D = [
  { id: "rapida", titulo: "Rápida", texto: "Para probar. Un poco de grano en sombras.", minutosPor5s: 1 },
  { id: "normal", titulo: "Normal", texto: "Lista para publicar.", minutosPor5s: 3 },
  { id: "alta", titulo: "Alta", texto: "La más limpia, con desenfoque de movimiento.", minutosPor5s: 8 },
] as const;
export type Calidad3d = (typeof CALIDADES_3D)[number]["id"];

export const FORMATOS_3D = [
  { id: "9:16", titulo: "Vertical", texto: "TikTok, Reels, Shorts" },
  { id: "1:1", titulo: "Cuadrado", texto: "Publicación de Instagram" },
  { id: "16:9", titulo: "Horizontal", texto: "YouTube" },
] as const;
export type Formato3d = (typeof FORMATOS_3D)[number]["id"];
/** Píxeles de cada formato (los mismos de escena3d.py). */
export const FORMATOS_PX_3D: Record<Formato3d, { ancho: number; alto: number }> = {
  "9:16": { ancho: 1080, alto: 1920 }, "1:1": { ancho: 1080, alto: 1080 }, "16:9": { ancho: 1920, alto: 1080 },
};

export const DURACION_3D = { min: 3, max: 15, porDefecto: 5 } as const;

/** Minutos estimados en la tarjeta de video (función pura; sin tarjeta, unas 10 veces más). Una imagen es un solo cuadro. */
export function minutosEstimados(calidad: Calidad3d, segundos: number, conGpu = true, salida: Salida3d = "video", ambiente: Ambiente3d = "ninguno"): number {
  if (salida === "imagen") return conGpu ? 1 : 3;
  const base = CALIDADES_3D.find((c) => c.id === calidad)?.minutosPor5s ?? 3;
  // La bruma son planos translúcidos uno detrás de otro: en CPU tarda ~1,6 veces lo normal.
  return Math.max(1, Math.round((base * segundos) / 5 * (conGpu ? 1 : 10) * (ambiente === "niebla" ? 1.6 : 1)));
}
