/**
 * Cronograma (itinerario) de la invitación: qué pasa a cada hora. Lo llena la persona, lo trae la respuesta
 * de Google Forms (una línea por momento) o lo propone la IA: «Sugerir» arma uno típico del tipo de evento y
 * «Mejorar» ordena, pule los títulos y elige los íconos sin cambiar las horas. Si la IA no puede, lo mismo
 * sale de las reglas de este archivo: la persona nunca se queda sin cronograma.
 */
import { z } from "zod";
import { TIPOS_INFO } from "./catalogo";
import { ICONOS_MOMENTO, IconoMomento, type Momento, type Tipo } from "./esquema";

export const MAX_MOMENTOS = 16;

/** Nombre de cada ícono para la persona (selector del formulario) y para la IA. */
export const NOMBRE_ICONO: Record<IconoMomento, string> = {
  llegada: "Llegada / recepción",
  ceremonia: "Ceremonia (anillos)",
  iglesia: "Misa / iglesia",
  civil: "Firma / civil",
  coctel: "Cóctel",
  fotos: "Fotos",
  entrada: "Entrada especial",
  vals: "Vals",
  brindis: "Brindis",
  cena: "Cena / comida",
  baile: "Baile / fiesta",
  pastel: "Pastel",
  sorpresa: "Sorpresa / show",
  despedida: "Despedida / cierre",
};

/** Palabras → ícono (el primero que aparezca en el título o el detalle). */
const PALABRAS: [RegExp, IconoMomento][] = [
  [/\b(misa|iglesia|parroquia|templo|bendici[oó]n|bautismo)\b/i, "iglesia"],
  [/\b(civil|firma|acta|juez)\b/i, "civil"],
  [/\b(ceremonia|votos|anillos|boda)\b/i, "ceremonia"],
  [/\b(c[oó]ctel|coctel|bocadillos|aperitivo|canap[eé]s)\b/i, "coctel"],
  [/\b(fotos?|sesi[oó]n|photo)\b/i, "fotos"],
  [/\b(entrada|presentaci[oó]n|desfile|llegada de (la|los|el))\b/i, "entrada"],
  [/\b(vals|primer baile)\b/i, "vals"],
  [/\b(brindis|champ[aá]n|toast)\b/i, "brindis"],
  [/\b(cena|comida|banquete|almuerzo|desayuno|buffet|taquiza|sopa|tacos|antojitos|salida caliente|men[uú])\b/i, "cena"],
  [/\b(pastel|torta|tarta|pastel[ií]n|cake)\b/i, "pastel"],
  [/\b(sorpresa|show|mariachi|hora loca|espect[aá]culo|pi[ñn]ata|juegos|comparsa|batucada|personajes|coreograf[ií]a)\b/i, "sorpresa"],
  [/\b(baile|bailar|fiesta|pista|dj|m[uú]sica)\b/i, "baile"],
  [/\b(recepci[oó]n|bienvenida|llegada|registro|puertas|ingreso|sal[oó]n|pasamos)\b/i, "llegada"],
  [/\b(despedida|cierre|fin|tornafiesta)\b/i, "despedida"],
];

export function iconoPorPalabras(texto: string): IconoMomento | undefined {
  return PALABRAS.find(([re]) => re.test(texto))?.[1];
}

const aMin = (h: string) => Number(h.slice(0, 2)) * 60 + Number(h.slice(3, 5));
const aHora = (m: number) => {
  const x = ((Math.round(m) % 1440) + 1440) % 1440;
  return `${String(Math.floor(x / 60)).padStart(2, "0")}:${String(x % 60).padStart(2, "0")}`;
};

/**
 * Orden por hora contando la madrugada después de la noche: lo que pasa más de 3 horas antes del inicio se
 * toma como del día siguiente («01:00 · Tornafiesta» va al final de una fiesta que empieza a las 20:00).
 */
export function ordenarMomentos<T extends { hora: string }>(momentos: T[], inicio: string): T[] {
  const base = aMin(inicio);
  const clave = (h: string) => {
    const m = aMin(h);
    return m < base - 180 ? m + 1440 : m;
  };
  return momentos.map((m, i) => ({ m, i })).sort((a, b) => clave(a.m.hora) - clave(b.m.hora) || a.i - b.i).map((x) => x.m);
}

const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Limpia un cronograma: sin vacíos ni repetidos, en orden de hora, con íconos y a lo más 16 momentos. */
export function normalizarCronograma(momentos: Partial<Momento>[], inicio: string): Momento[] {
  const vistos = new Set<string>();
  const limpios: Momento[] = [];
  for (const m of momentos) {
    const hora = typeof m.hora === "string" ? horaDeTexto(m.hora) : undefined;
    const titulo = capital((m.titulo ?? "").replace(/\s+/g, " ").trim()).slice(0, 60);
    if (!hora || !titulo) continue;
    const clave = `${hora}|${titulo.toLowerCase()}`;
    if (vistos.has(clave)) continue;
    vistos.add(clave);
    const d = m.detalle?.replace(/\s+/g, " ").trim();
    const detalle = d ? (d.length > MAX_DETALLE ? `${d.slice(0, MAX_DETALLE - 1).trimEnd()}…` : d) : undefined;
    const icono = m.icono && (ICONOS_MOMENTO as readonly string[]).includes(m.icono) ? m.icono : (iconoPorPalabras(titulo) ?? iconoPorPalabras(detalle ?? ""));
    limpios.push({ hora, titulo, detalle, icono });
  }
  return ordenarMomentos(limpios, inicio).slice(0, MAX_MOMENTOS);
}

/** «7:30 pm», «19.30», «19 h», «7 p. m.» → «19:30». */
export function horaDeTexto(v: string): string | undefined {
  const m = /^\s*(\d{1,2})(?:[:.h](\d{2}))?\s*(?:h(?:rs?)?\.?)?\s*([ap])?\.?\s*(?:m\.?)?\s*$/i.exec(v) ?? /(\d{1,2})[:.](\d{2})\s*([ap])?/i.exec(v);
  if (!m) return undefined;
  let h = Number(m[1]);
  const min = m[2] ? Number(m[2]) : 0;
  const ap = m[3]?.toLowerCase();
  if (ap === "p" && h < 12) h += 12;
  if (ap === "a" && h === 12) h = 0;
  if (h > 23 || min > 59) return undefined;
  return aHora(h * 60 + min);
}

export const MAX_DETALLE = 240;

const HORA_INICIO = /^\s*[-•*·]?\s*(\d{1,2}(?:[:.h]\d{2})?\s*(?:h(?:rs?)?\.?(?![a-záéíóúñ]))?\s*(?:[ap]\.?\s*m\.?(?![a-záéíóúñ]))?)\s*[-–—:·|/]?\s*(.*)$/i;
const UNIDADES = /^(a[ñn]os?|personajes?|personas?|invitados?|mesas?|pases?|platillos?|tiempos|horas|minutos|ni[ñn][oa]s|adultos|piezas|botellas|shots?|meseros|d[ií]as|semanas|meses|lugares|sillas)\b/i;
const ES_FECHA = /\b(19|20)\d{2}\b|\b(enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|octubre|noviembre|diciembre)\b/i;

/** «INICIO COCTEL DE BIENVENIDA» → «Inicio coctel de bienvenida»: las palabras en mayúsculas pasan a minúsculas. */
function sinGritos(t: string): string {
  const letras = t.replace(/[^A-Za-zÁÉÍÓÚÑÜáéíóúñü]/g, "");
  const mayus = letras.replace(/[^A-ZÁÉÍÓÚÑÜ]/g, "").length;
  // Casi todo en mayúsculas: todo a minúsculas. Mezclado: sólo las palabras que vienen en mayúsculas.
  const limpio = letras.length && mayus / letras.length > 0.6 ? t.toLowerCase() : t.replace(/(?<![\p{L}])[A-ZÁÉÍÓÚÑÜ]{2,}(?![\p{L}])/gu, (w) => w.toLowerCase());
  return capital(limpio.replace(/\s+/g, " ").trim());
}

/** Título corto y el resto al detalle: corta en «(», « / », « - » o «:», y a lo más 6 palabras. */
function partirTitulo(texto: string): { titulo: string; detalle: string[] } {
  const t = texto.replace(/^[\s\-–—:·|/]+/, "");
  const corte = /\s*(\(|\s\/\s|\s[-–—]\s|:\s)/.exec(t);
  let titulo = corte ? t.slice(0, corte.index) : t;
  let resto = corte ? t.slice(corte.index) : "";
  const palabras = titulo.split(/\s+/);
  if (palabras.length > 6) {
    titulo = palabras.slice(0, 6).join(" ");
    resto = `${palabras.slice(6).join(" ")} ${resto}`;
  }
  const detalle = resto.replace(/[()]/g, " ").replace(/^[\s\-–—:·|/]+/, "").replace(/\s+/g, " ").trim();
  return { titulo: sinGritos(titulo), detalle: detalle ? [sinGritos(detalle)] : [] };
}

/**
 * Texto libre a momentos: la respuesta de Google Forms o un cronograma pegado tal como lo manda el
 * organizador. Cada línea con hora abre un momento («19:00 Ceremonia», «__4:30p.m. INICIO COCTEL (…)»,
 * «8:30 pm - Cena: en el jardín»); las líneas sin hora que siguen (viñetas, notas) van a su detalle, y las
 * de antes de la primera hora (nombres, fecha, lugar) se ignoran. Las notas internas no se pueden distinguir
 * aquí: para eso está «Pasarlo con IA».
 */
export function cronogramaDeTexto(texto: string, inicio: string): Momento[] {
  const momentos: { hora?: string; titulo: string; detalle: string[] }[] = [];
  for (const cruda of texto.split(/\r?\n/)) {
    const linea = cruda.replace(/_+/g, " ").replace(/\s+/g, " ").trim();
    if (!linea) continue;
    // También «19:00 Ceremonia, 20:30 Cena» en una sola línea.
    for (const parte of linea.split(/;|[,/]\s*(?=\d{1,2}(?:[:.]\d{2}|\s*[ap]\.?\s*m))/i)) {
      const m = HORA_INICIO.exec(parte);
      // Un número solo («21 Hora loca», «9 Vals») es hora, salvo que cuente algo: «15 años», «2 personajes».
      const token = m?.[1]?.trim() ?? "";
      const conFormato = /[:.h]\d{2}|[ap]\.?\s*m|\dh/i.test(token);
      const cuenta = UNIDADES.test(m?.[2] ?? "");
      const hora = token && (conFormato || !cuenta) ? horaDelEvento(token, inicio) : undefined;
      if (hora && m![2]!.trim() && !ES_FECHA.test(m![2]!)) {
        momentos.push({ hora, ...partirTitulo(m![2]!) });
      } else if (momentos.length && !hora) {
        const nota = sinGritos(parte.replace(/^[-•*·]\s*/, ""));
        if (nota) momentos[momentos.length - 1]!.detalle.push(nota);
      }
    }
  }
  return normalizarCronograma(momentos.map((m) => ({ hora: m.hora, titulo: m.titulo, detalle: m.detalle.join(" · ") || undefined })), inicio);
}

/** «8:30» sin «am/pm» en una fiesta de noche es 20:30: se toma la de la tarde si sólo ésa cae en el evento. */
function horaDelEvento(token: string, inicio: string): string | undefined {
  const h = horaDeTexto(token);
  if (!h || /[ap]\.?\s*m/i.test(token)) return h;
  const m = aMin(h);
  const base = aMin(inicio);
  // El evento: de 3 horas antes del inicio a 9 horas después. «12:30» de noche es 00:30.
  const dentro = (x: number) => (((x - (base - 180)) % 1440) + 1440) % 1440 <= 720;
  const otra = (m + 720) % 1440;
  return !dentro(m) && dentro(otra) ? aHora(otra) : h;
}

/** Momentos típicos de cada tipo de evento: minutos desde el inicio, título e ícono. */
const PLANTILLAS: Record<Tipo, [number, string, IconoMomento, string?][]> = {
  boda: [[0, "Ceremonia", "ceremonia"], [60, "Cóctel de bienvenida", "coctel"], [120, "Entrada de los novios", "entrada"], [135, "Primer baile", "vals"], [150, "Cena", "cena"], [210, "Brindis", "brindis"], [225, "¡A bailar!", "baile"], [330, "Pastel", "pastel"], [420, "Despedida", "despedida"]],
  xv: [[0, "Recepción", "llegada"], [45, "Entrada de la quinceañera", "entrada"], [60, "Vals", "vals"], [105, "Cena", "cena"], [165, "Brindis", "brindis"], [180, "Baile sorpresa", "sorpresa"], [195, "¡A bailar!", "baile"], [300, "Pastel", "pastel"], [360, "Despedida", "despedida"]],
  cumpleanos: [[0, "Bienvenida", "llegada"], [30, "Botanas y bebidas", "coctel"], [90, "Comida", "cena"], [150, "Juegos y sorpresas", "sorpresa"], [210, "Pastel y mañanitas", "pastel"], [240, "¡A bailar!", "baile"]],
  bautizo: [[0, "Ceremonia religiosa", "iglesia"], [75, "Recepción", "llegada"], [105, "Comida", "cena"], [165, "Brindis por el bebé", "brindis"], [195, "Pastel", "pastel"]],
  babyshower: [[0, "Bienvenida", "llegada"], [30, "Juegos", "sorpresa"], [90, "Comida", "cena"], [150, "Regalos", "sorpresa", "Abrimos los regalos juntos"], [180, "Pastel", "pastel"]],
  graduacion: [[0, "Ceremonia de graduación", "ceremonia"], [90, "Fotos", "fotos"], [120, "Cena", "cena"], [180, "Brindis", "brindis"], [195, "¡A bailar!", "baile"]],
  negocio: [[0, "Registro", "llegada"], [30, "Bienvenida", "entrada"], [60, "Presentación", "sorpresa"], [120, "Coffee break", "coctel"], [150, "Networking", "brindis"], [210, "Cierre", "despedida"]],
  otro: [[0, "Bienvenida", "llegada"], [60, "Comida", "cena"], [150, "Convivencia", "baile"], [240, "Despedida", "despedida"]],
};

/** Un cronograma típico que cabe en la duración del evento (para «Sugerir» sin IA). */
export function cronogramaSugerido(tipo: Tipo, inicio: string, duracionHoras = 5): Momento[] {
  const plantilla = PLANTILLAS[tipo];
  const ultimo = plantilla[plantilla.length - 1]![0] || 1;
  // Se estira o encoge a la duración, redondeando a cuartos de hora.
  const escala = Math.min(1.3, Math.max(0.5, (duracionHoras * 60 * 0.9) / ultimo));
  return normalizarCronograma(
    plantilla.map(([min, titulo, icono, detalle]) => ({ hora: aHora(aMin(inicio) + Math.round((min * escala) / 15) * 15), titulo, icono, detalle })),
    inicio,
  );
}

// ── IA ──────────────────────────────────────────────────────────────────────────────────────────

export const CronogramaIa = z.object({
  momentos: z.array(z.object({ hora: z.string(), titulo: z.string(), detalle: z.string().optional(), icono: z.string().optional() })).max(24),
  /** Una o dos frases para la persona: qué cambió o qué conviene revisar. */
  nota: z.string().optional(),
});
export type CronogramaIa = z.infer<typeof CronogramaIa>;

export interface PedidoCronograma {
  /** sugerir: uno típico · mejorar: pulir el que hay · texto: pasar un cronograma pegado a lo que ve el invitado. */
  modo: "sugerir" | "mejorar" | "texto";
  /** El cronograma pegado (modo «texto»); `momentos` trae lo que se leyó de él sin IA. */
  texto?: string;
  tipo: Tipo;
  hora: string;
  duracionHoras: number;
  nombres: string;
  lugar?: string;
  momentos: Momento[];
}

export function promptCronograma(d: PedidoCronograma): string {
  const iconos = ICONOS_MOMENTO.map((i) => `${i} (${NOMBRE_ICONO[i]})`).join(", ");
  const evento = `${TIPOS_INFO[d.tipo].nombre} de ${d.nombres || "quien invita"}${d.lugar ? ` en ${d.lugar}` : ""}, empieza a las ${d.hora} y dura unas ${d.duracionHoras} horas`;
  const comun = [
    "Formato de respuesta: JSON { \"momentos\": [{ \"hora\": \"HH:MM\" (24 h), \"titulo\", \"detalle\" (opcional), \"icono\" }], \"nota\" }.",
    `- icono: uno de ${iconos}.`,
    "- titulo: claro y cálido, de 1 a 4 palabras, en español de México, sin emojis ni horas dentro.",
    "- detalle: opcional, de 4 a 12 palabras (una línea en el teléfono), sólo si ayuda al invitado: qué se come o se bebe, qué show hay, dónde es. Sin frases de relleno («Disfruta de…», «Te esperamos…»). No repitas el título.",
    "- Todo el itinerario debe verse en una sola pantalla del teléfono: une los momentos que pasan a la misma hora y deja sin detalle los que se entienden solos (Vals, Cierre…).",
    "- En orden de hora; lo que pasa después de medianoche va al final.",
    "- nota: una o dos frases para quien organiza, qué cambiaste o qué conviene revisar.",
  ];
  if (d.modo === "sugerir") {
    return [
      `Arma el cronograma (itinerario) de la invitación digital para: ${evento}.`,
      "Entre 4 y 8 momentos típicos de este tipo de evento, con horas realistas que quepan en la duración. El primero es a la hora de inicio.",
      d.momentos.length ? `Ya hay estos momentos; respétalos (horas y títulos) y completa alrededor: ${JSON.stringify(d.momentos)}` : "",
      ...comun,
    ].filter(Boolean).join("\n");
  }
  if (d.modo === "texto") {
    return [
      `Este es el cronograma que mandó quien organiza: ${evento}. Conviértelo en el itinerario que verán los INVITADOS en la invitación digital.`,
      `Texto original:\n"""\n${(d.texto ?? "").slice(0, 6000)}\n"""`,
      `Horas que se leyeron del texto (úsalas tal cual, no inventes otras): ${[...new Set(d.momentos.map((m) => m.hora))].join(", ")}.`,
      "Reglas:",
      "- Deja sólo lo que le sirve o le emociona al invitado: qué pasa a cada hora, el menú y las bebidas (con sus platillos), shows, personajes, canciones especiales, cabina de fotos.",
      "- Quita las notas internas de la organización: instrucciones al personal, al fotógrafo o al DJ, logística («dar espacio para cambiarse», «sin pasar al buffet»), listas de canciones pendientes o prohibidas, «música explícita».",
      "- Los subpuntos sin hora van en el detalle de su momento, o como momento propio a la MISMA hora si son importantes (desfile, brindis, vals).",
      "- Corrige ortografía, acentos y nombres de platillos (por ejemplo «daikiri» → «daiquiri», «busqueta» → «bruschetta»). Escribe los nombres de personas con mayúscula inicial.",
      "- No uses mayúsculas sostenidas.",
      "- nota: di en una o dos frases qué notas internas dejaste fuera.",
      ...comun,
    ].join("\n");
  }
  return [
    `Mejora cómo se presenta el cronograma (itinerario) de la invitación digital para: ${evento}.`,
    `Cronograma actual: ${JSON.stringify(d.momentos)}`,
    "Reglas: NO cambies las horas ni inventes momentos nuevos. Puedes ordenar, unir los repetidos, corregir ortografía, hacer los títulos más claros y bonitos con el tono del evento, agregar un detalle corto donde ayude y elegir el ícono que mejor va.",
    "Si ves algo raro (horas que se enciman, un momento fuera de la duración, falta la comida en un evento largo), dilo en la nota sin cambiarlo.",
    ...comun,
  ].join("\n");
}

/** La respuesta de la IA → cronograma válido. En «mejorar», si la IA cambió las horas o inventó momentos, se usa sólo lo que coincide. */
export function cronogramaDeIa(ia: CronogramaIa, d: PedidoCronograma): Momento[] {
  const propuestos = normalizarCronograma(ia.momentos as Partial<Momento>[], d.hora);
  if (d.modo === "sugerir") return propuestos;
  // «mejorar» y «texto»: las horas son las de la persona; lo que la IA mueva de hora se descarta.
  const horas = new Set(d.momentos.map((m) => m.hora));
  const respetados = propuestos.filter((m) => horas.has(m.hora));
  // Cada hora original sigue: si la IA la quitó, se queda el momento como estaba (pulido con las reglas).
  const faltan = d.momentos.filter((m) => !respetados.some((r) => r.hora === m.hora));
  return normalizarCronograma([...respetados, ...faltan], d.hora);
}

/** «Mejorar» sin IA: orden, sin repetidos, mayúscula inicial e íconos por palabras. */
export function cronogramaPulido(d: PedidoCronograma): Momento[] {
  return normalizarCronograma(d.momentos.map((m) => ({ ...m, icono: m.icono ?? iconoPorPalabras(`${m.titulo} ${m.detalle ?? ""}`) })), d.hora);
}
