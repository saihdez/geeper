/**
 * Lo real de un producto de Dimerso dentro de una campaña (content/v1, docs/INTEGRACIONES.md §3).
 * Funciones puras: la red y la base están en producto-servicio.ts.
 *
 * - «Traer lo real»: cada hecho de la ficha entra como afirmación aprobada `p-<hecho>`, con la fuente
 *   y la fecha de verificación como prueba. Repetirlo actualiza sin duplicar; las que ya no están en la
 *   ficha (y las aprobadas por una respuesta que citaba un hecho que ya no está) quedan sin aprobar.
 * - «Preguntarle a <Producto>»: sólo `respondida` con hechos que existen en la ficha aprueba la
 *   afirmación. `no_se`, `no_existe` o cualquier otra cosa la dejan sin aprobar.
 * - Para los prompts: los hechos y lo que el producto no hace van como datos, con una regla fija.
 */
import { hechosAfirmables, type Ficha, type Hecho, type Respuesta } from "../consola-dimerso/contenido";
import type { Afirmacion, CapturaProducto, DatosCampana, ProductoDimerso } from "./esquema";

/** Id de la afirmación que viene de un hecho. Los ids de afirmación miden hasta 40: los largos se acortan con un resumen. */
export function idDeHecho(hechoId: string): string {
  const id = `p-${hechoId}`;
  if (id.length <= 40) return id;
  // FNV-1a de 32 bits: estable y sin node:crypto (este archivo también lo usa la página).
  let h = 0x811c9dc5;
  for (let i = 0; i < hechoId.length; i++) h = Math.imul(h ^ hechoId.charCodeAt(i), 0x01000193) >>> 0;
  const resumen = h.toString(16).padStart(8, "0");
  return `p-${hechoId.slice(0, 29).replace(/-+$/, "")}-${resumen}`;
}

export const esDeProducto = (a: Pick<Afirmacion, "id">) => a.id.startsWith("p-");

/** «3 dic 2026». */
export function fechaCorta(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 10);
  return d.toLocaleDateString("es", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).replace(/\./g, "");
}

export function pruebaDeHecho(nombre: string, h: Hecho): string {
  return `${nombre} · ${h.fuente.titulo} · verificado ${fechaCorta(h.verificadoEn)}`.slice(0, 500);
}

export interface Importacion {
  datos: DatosCampana;
  nuevas: number;
  actualizadas: number;
  /** Las que dejaron de estar aprobadas porque ya no están en la ficha. */
  retiradas: number;
}

/**
 * Pasa la ficha a la campaña. `capturas`: ruta en caché de cada captura que se pudo bajar (id → ruta
 * relativa a la carpeta de datos).
 */
export function importarFicha(actual: DatosCampana, f: Ficha, producto: ProductoDimerso, nombre: string, capturas: Record<string, string> = {}, ahora = new Date()): Importacion {
  const d = structuredClone(actual);
  const afs = d.brief.afirmaciones;
  const porId = new Map(afs.map((a) => [a.id, a]));
  const vigentes = new Set<string>();
  let nuevas = 0;
  let actualizadas = 0;
  for (const h of f.hechos) {
    const id = idDeHecho(h.id);
    if (vigentes.has(id)) continue;
    vigentes.add(id);
    const prueba = pruebaDeHecho(nombre, h);
    const existente = porId.get(id);
    if (!existente) {
      afs.push({ id, texto: h.texto, prueba, aprobada: true, consulta: null });
      nuevas++;
    } else if (existente.texto !== h.texto || existente.prueba !== prueba || !existente.aprobada) {
      Object.assign(existente, { texto: h.texto, prueba, aprobada: true, consulta: null });
      actualizadas++;
    }
  }
  const hechosVigentes = new Set(f.hechos.map((h) => h.id));
  let retiradas = 0;
  for (const a of afs) {
    if (!a.aprobada) continue;
    const yaNoEsta = esDeProducto(a) && !vigentes.has(a.id);
    // Aprobada por una respuesta del producto: vale mientras sigan en la ficha los hechos que citó.
    const sinRespaldo = a.consulta?.estado === "respondida" && a.consulta.hechos.some((h) => !hechosVigentes.has(h));
    if (yaNoEsta || sinRespaldo) {
      a.aprobada = false;
      a.prueba = `${nombre} ya no lo confirma (ficha del ${fechaCorta(f.generadaEn)}).`;
      retiradas++;
    }
  }
  d.productoReal = {
    producto,
    nombre,
    resumen: f.resumen,
    generadaEn: f.generadaEn,
    traidaEn: ahora.toISOString(),
    hechos: f.hechos.length,
    noHace: f.noHace,
    capturas: f.capturas.map((c): CapturaProducto => ({ id: c.id, titulo: c.titulo, descripcion: c.descripcion, tipo: c.tipo, ancho: c.ancho, alto: c.alto, ruta: capturas[c.id] ?? "" })),
  };
  return { datos: d, nuevas, actualizadas, retiradas };
}

/** La pregunta que se le hace al producto por una afirmación: sí o no, tal cual, sin condiciones. */
export function preguntaDeAfirmacion(nombre: string, texto: string): { pregunta: string; paraQue: string } {
  return {
    pregunta: `¿Es cierto, tal cual y sin condiciones, que ${nombre}: «${texto.trim()}»?`.slice(0, 500),
    paraQue: "Verificar una frase de un anuncio antes de usarla",
  };
}

export interface ResultadoPregunta {
  datos: DatosCampana;
  aprobada: boolean;
  /** Frase para la persona. */
  aviso: string;
}

/**
 * Aplica la respuesta del producto a la afirmación. Sólo aprueba si es `respondida` y todos los hechos
 * citados están en la ficha; la prueba cita esos hechos y la respuesta. Nunca cambia el texto.
 */
export function aplicarRespuesta(actual: DatosCampana, afirmacionId: string, r: Respuesta, f: Ficha, nombre: string): ResultadoPregunta {
  const d = structuredClone(actual);
  const a = d.brief.afirmaciones.find((x) => x.id === afirmacionId);
  if (!a) throw new Error("Esa afirmación ya no está en la campaña.");
  const citados = hechosAfirmables(r, f);
  const todosEnLaFicha = r.estado === "respondida" && citados.length > 0 && citados.length === r.hechos.length;
  const estado = (["respondida", "no_se", "no_existe"] as const).find((e) => e === r.estado) ?? "otro";
  a.consulta = { estado, cuando: r.respondidaEn, respuesta: (r.respuesta ?? "").slice(0, 1500), hechos: r.hechos };
  if (todosEnLaFicha) {
    const hechos = citados.map((h) => `«${h.texto}» (${h.fuente.titulo})`).join("; ");
    a.aprobada = true;
    a.prueba = `${nombre} lo confirma (${fechaCorta(r.respondidaEn)}): ${hechos}`.slice(0, 500);
    return { datos: d, aprobada: true, aviso: `${nombre} lo confirma: queda aprobado.` };
  }
  a.aprobada = false;
  const aviso =
    r.estado === "no_se" ? `${nombre} no lo sabe: no se usa.`
    : r.estado === "no_existe" ? `${nombre} no tiene eso: no se usa.`
    : r.estado === "respondida" ? `${nombre} respondió sin citar hechos de su ficha: no se usa.`
    : `${nombre} dio una respuesta que Geeper no entiende: no se usa.`;
  return { datos: d, aprobada: false, aviso };
}

/** Frase corta de la última respuesta del producto, para mostrar junto a la afirmación. */
export function avisoDeConsulta(nombre: string, a: Pick<Afirmacion, "consulta" | "aprobada">): string | null {
  const c = a.consulta;
  if (!c) return null;
  if (c.estado === "no_se") return `${nombre} no lo sabe: no se usa.`;
  if (c.estado === "no_existe") return `${nombre} no tiene eso: no se usa.`;
  if (c.estado === "respondida" && a.aprobada) return `${nombre} lo confirma.`;
  if (c.estado === "respondida") return `${nombre} respondió sin citar hechos de su ficha: no se usa.`;
  return `${nombre} dio una respuesta que Geeper no entiende: no se usa.`;
}

/** Topes para el prompt del modelo local (contexto chico): los primeros hechos caben enteros. */
const MAX_HECHOS_PROMPT = 80;
const MAX_LETRAS_PROMPT = 12_000;

export interface BloqueProducto {
  producto_de_dimerso?: string;
  hechos_del_producto?: string[];
  el_producto_no_hace?: string[];
}

/** Lo que va dentro de <datos> cuando hay ficha: los hechos y lo que no hace. Vacío si no hay ficha. */
export function bloqueProducto(f: Ficha | null): BloqueProducto {
  if (!f) return {};
  const hechos: string[] = [];
  let letras = 0;
  for (const h of f.hechos) {
    if (hechos.length >= MAX_HECHOS_PROMPT || letras + h.texto.length > MAX_LETRAS_PROMPT) break;
    hechos.push(h.texto);
    letras += h.texto.length;
  }
  return { producto_de_dimerso: f.nombre, hechos_del_producto: hechos, el_producto_no_hace: f.noHace };
}

/**
 * La regla que acompaña a {@link bloqueProducto}. `conNuevas`: el formato de salida tiene
 * «afirmaciones_nuevas» (ideas de campaña); si no, lo que falte simplemente no se dice.
 */
export function reglaProducto(conNuevas: boolean): string {
  return [
    "- «hechos_del_producto» es lo que el producto confirma hoy. Sólo puedes afirmar hechos que estén en «afirmaciones_aprobadas» o en «hechos_del_producto», sin exagerarlos.",
    "- Nunca digas ni des a entender nada de «el_producto_no_hace».",
    "- Ninguna cifra, precio, plan, función, integración ni resultado que no esté ahí.",
    conNuevas
      ? "- Si un guion necesita otro hecho, escríbelo también en «afirmaciones_nuevas» para que se verifique antes de usarlo."
      : "- Si necesitas otro hecho, no lo uses.",
  ].join("\n");
}

/** La ficha en caché sirve para esta campaña sólo si es de su producto. */
export function fichaDeLaCampana(d: DatosCampana, f: Ficha | null): Ficha | null {
  return f && d.brief.productoDimerso && f.producto === d.brief.productoDimerso ? f : null;
}
