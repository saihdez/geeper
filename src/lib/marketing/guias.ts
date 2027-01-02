/**
 * Adaptaciones de coreyhaines31/marketingskills (MIT, ver NOTICE y docs/MARKETINGSKILLS.md).
 * En los flujos cerrados conocemos la tarea. Sólo clasificamos texto libre en los asistentes y Webs.
 * No se leen archivos de otros negocios ni se interpolan datos en instrucciones de sistema.
 */
import type { Brief } from "../anuncios/esquema";
import { especialidades } from "./especialidades";

export const guias = {
  "product-marketing": "Parte del público, la necesidad y la alternativa que usa hoy. Respeta la voz de la marca y usa solo diferencias respaldadas por los datos.",
  "marketing-plan": "Vincula cada canal con una etapa y una meta medible. Prioriza el mayor obstáculo y define qué resultado justificaría continuar.",
  "content-strategy": "Alterna preguntas que el público buscaría, experiencias que compartiría y dudas que le impiden decidir. Evita repetir la misma intención.",
  "ad-creative": "Ajusta el gancho a lo que el público ya conoce. Prueba ángulos distintos como el problema, una demostración y una objeción. Conecta cada promesa con evidencia disponible y una sola acción.",
  video: "Abre con una escena o pregunta concreta, desarrolla una sola idea con un ejemplo y resuelve lo prometido antes de cerrar. Usa frases fáciles de decir en voz alta.",
  social: "Haz que la primera línea se entienda por sí sola. Adapta el enfoque a la red y aporta un detalle útil en lugar de resumir todo.",
  emails: "Da una razón distinta para leer cada mensaje. Aporta algo útil antes de pedir una sola acción. Cumple en el cuerpo lo que promete el asunto.",
  copywriting: "Explica qué cambia para quien lo usa con palabras de esa persona. Una idea por bloque. Sustituye elogios vagos por detalles verificables.",
  "copy-editing": "Revisa por separado claridad, coherencia de tono y respaldo de las promesas. Conserva el sentido original.",
  cro: "Aclara para quién es la oferta y qué obtiene. Prioriza una acción concreta, reduce pasos y resuelve la objeción más probable con pruebas reales. No inventes testimonios.",
  "seo-audit": "Identifica la intención de búsqueda. Usa un título descriptivo, encabezados claros y términos naturales. Distingue lo visible de lo que exige comprobar el sitio.",
  "reverse-engineer-marketing": "Separa lo observado de las hipótesis. Las vistas por sí solas no demuestran qué causó el resultado ni cuántas ventas hubo.",
  "marketing-council": "Distingue evidencia de supuestos. Señala qué dato podría cambiar tu conclusión y qué se puede comprobar primero.",
  "customer-research": "Busca el motivo de la compra, la alternativa actual y la objeción concreta en palabras del cliente. Trata las simulaciones como hipótesis.",
  launch: "Antes de lanzar, comprueba que se pueda cumplir la promesa. Separa preparación, lanzamiento y seguimiento con señales para decidir si avanzar.",
  offers: "Identifica qué reduce el valor percibido entre resultado, confianza, demora y esfuerzo. Aclara lo incluido sin inventar bonos, garantías ni urgencia.",
  pricing: "Relaciona el precio con la unidad de valor para el cliente y sus alternativas. Distingue hipótesis de datos de compra reales.",
  analytics: "Parte de la decisión que hay que tomar. Define el evento de éxito, su denominador y el período. No confundas datos ausentes con ceros ni atribución con causalidad.",
  "ab-testing": "Formula una hipótesis, cambia una sola variable y fija la métrica principal, los límites de riesgo y el tamaño de muestra antes de decidir. Admite resultados inconclusos.",
};

/** ads: la misma pieza no debe pedir simultáneamente una compra, una visita y un comentario. */
export const accionAnuncio: Record<Brief["objetivo"], string> = {
  reconocimiento: "Asocia la marca con una situación fácil de recordar. Cierra reforzando esa asociación sin presionar por una compra.",
  trafico: "Da un motivo concreto para visitar el destino y anticipa solo lo que se sabe que encontrará allí.",
  interaccion: "Cierra con una pregunta específica que el público pueda responder desde su experiencia.",
  clientes: "Explica qué duda puede resolver la persona al contactar y pide un solo paso para iniciar la consulta.",
  ventas: "Resuelve una objeción con datos de la oferta y cierra con el siguiente paso para comprar.",
  app: "Muestra el primer uso útil de la aplicación y conecta ese resultado con la invitación a instalarla.",
};

export const enfoqueRed = {
  youtube: "Pon en el título el tema que alguien buscaría y deja clara la duda que resuelve el video.",
  instagram: "Destaca en la descripción un detalle del video que valga la pena guardar o compartir.",
  tiktok: "Entra directamente en la situación con una frase breve que suene a conversación.",
};

type Guia = keyof typeof guias;
const web: [RegExp, Guia][] = [
  [/\b(seo|posicionamiento web|buscadores|posicionar en google)\b/, "seo-audit"],
  [/\b(conversiones|(?:tasa de |mejorar? (?:la )?|aumentar? (?:la )?)conversion|convertir visitas|landing(?: page)?|pagina de ventas|llamad[oa] a la accion|cta|captar clientes)\b/, "cro"],
  [/\b(copywriting|copy (?:de|para)|texto de venta|propuesta de valor|(?:redacta|reescribe) (?:el |un |los |la )?(?:texto|titulo|portada|descripcion|copy)|mejora\w* (?:el |los |mi )?(?:titulo|textos?|mensaje))\b/, "copywriting"],
];
const intenciones: [RegExp, Guia][] = [
  [/\b(posicionamiento de marca|publico objetivo|voz de marca|perfil de producto)\b/, "product-marketing"],
  [/\b(revisar? (?:el |mi )?(?:copy|texto de venta)|editar copy)\b/, "copy-editing"],
  [/\b(evaluar? (?:mi |esta )?idea de negocio|consejo de marketing)\b/, "marketing-council"],
  [/\b((prueba|test|experimento)s? a\s*\/\s*b|a\/b testing)\b/, "ab-testing"],
  [/\b(medir conversiones|tasa de conversion|roas|atribucion de ventas|analiza\w* (?:las |mis )?(?:metricas|resultados)|utm)\b/, "analytics"],
  [/\b(analiza\w* (?:a )?(?:la |mi )?competencia|analisis de competidores)\b/, "reverse-engineer-marketing"],
  [/\b(estrategia de precios|pricing|cuanto cobrar|fijar precios?)\b/, "pricing"],
  [/\b(mejorar? (?:mi |la )?oferta|oferta comercial)\b/, "offers"],
  [/\b(entrevistas? a clientes|investigacion de clientes|objeciones de compra)\b/, "customer-research"],
  [/\b(lanzamiento (?:de|del) (?:un |una |mi )?(?:producto|negocio|app|marca|servicio)|lanzar (?:mi|un|el|una) (?:producto|negocio|app|marca))\b/, "launch"],
  [/\b(plan de marketing|estrategia de marketing|campana de marketing)\b/, "marketing-plan"],
  [/\b(calendario (?:editorial|de contenidos?)|estrategia de contenidos?|ideas (?:de|para) (?:videos|contenidos?))\b/, "content-strategy"],
  [/\b(email marketing|newsletter|(?:secuencia|campana) de (?:emails?|correos?)|(?:correo|email) (?:comercial|de ventas|promocional))\b/, "emails"],
  [/\b(anuncios? (?:de|para|en|publicitarios?)|(?:crea|escribe|haz|redacta) (?:un |mi )?anuncio|publicidad|meta ads|google ads|campana publicitaria)\b/, "ad-creative"],
  [/\b(posts?|publicaciones?|reels?|contenido|caption) (?:para|de|en) (?:mis )?(?:instagram|tiktok|youtube|facebook|redes|linkedin)\b/, "social"],
  [/\b(guion (?:de|para) (?:un |mi |el )?(?:video|reel|short|anuncio)|video (?:promocional|de ventas|de producto))\b/, "video"],
  ...web,
];

const normalizar = (pedido: string) => pedido.trim().toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").replace(/\s+/g, " ");

const especialistas = Object.values(especialidades);
const paraWeb = especialistas.filter((e) => "web" in e && e.web);

/** Sólo el pedido actual. Las instrucciones explícitas o técnicas tienen prioridad. */
export function guiaDelPedido(pedido: string, soloWeb = false): string {
  const t = normalizar(pedido);
  if (!t || t.startsWith("/")) return "";
  if (/\b(?:color|tamano|fuente|margen|fondo|alineacion) (?:de |del |de la )(?:formulario|pop[ -]?up|modal|pagina|landing|cta|boton)\b/.test(t)) return "";
  if (/\b(conversion(?:es)? (?:de |a )(?:archivos?|videos?|audio|imagenes?|mp4|mov|webm))\b/.test(t)) return "";
  if (/\b(sin marketing|sin publicidad|sin optimizar|no quiero marketing|no cambies el texto|sin cambiar el texto|solo el estilo|no (?:uses|apliques) marketing|traduce|traducir|transcribe|transcribir|depura|debug|bug|error|arregla|instala|desinstala|compila|refactoriza|tests? unitarios)\b/.test(t)) return "";
  // Una intención específica (p. ej. SEO programático) tiene prioridad sobre el tema general.
  const elegidas: string[] = [];
  for (const e of soloWeb ? paraWeb : especialistas) {
    if (e.patron.test(t)) elegidas.push(e.guia);
    if (elegidas.length === 2) break;
  }
  for (const [patron, id] of soloWeb ? web : intenciones) {
    if (elegidas.length === 2) break;
    if (patron.test(t)) elegidas.push(guias[id]);
  }
  if (!elegidas.length) return "";
  return "Solo si ayuda al pedido, sin ampliar su alcance ni inventar datos: " + elegidas.join(" ");
}
