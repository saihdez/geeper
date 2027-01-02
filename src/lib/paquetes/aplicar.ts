/**
 * De una plantilla a una campaña: arma el brief, las ideas (una por mensaje y plataforma, más las piezas de
 * otras secciones) y el calendario con fechas. Pura: no toca la base ni la red, así la pantalla puede
 * mostrar la vista previa y el servidor guardar exactamente lo mismo.
 */
import { z } from "zod";
import { DatosCampana, EntradaCalendario, type Concepto } from "../anuncios/esquema";
import { ubicacion } from "../anuncios/catalogo";
import { IdProducto } from "../productos";
import { PIEZAS_SECCION, perfil, type InfoProducto, type Parte, type Tema } from "./catalogo";
import { CALENDARIOS, calendario, type Casilla } from "./calendarios";
import { FUENTE_CLIENTE, MARCADOR_NEGOCIO } from "./clientes";

export const MAX_PLATAFORMAS = 4;

export const PedidoPlantilla = z
  .object({
    /** El producto: uno de los repos de la persona (src/lib/productos.ts). */
    producto: IdProducto,
    /** «propia»: campaña para vender el producto; «cliente»: el negocio que usa el producto. */
    modo: z.enum(["propia", "cliente"]),
    clienteId: z.string().optional(),
    negocio: z.string().trim().max(80).optional(),
    plataformas: z.array(z.string()).min(1).max(MAX_PLATAFORMAS),
    calendarioId: z.string(),
    /** AAAA-MM-DD, el día de la semana 1 (se mueve al lunes siguiente si cae en otro día). */
    inicio: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    /** A dónde se lleva a la gente: obligatorio, es lo que dice el botón de la campaña. */
    destino: z.string().trim().url("Escribe el enlace completo, con https://").max(500),
    /** Lo que se ofrece (opcional): sin inventar descuentos, lo pone la persona. */
    oferta: z.string().trim().max(600).default(""),
    /** La persona confirma que lo que dicen las afirmaciones es cierto hoy. */
    confirmo: z.boolean().default(false),
  })
  .superRefine((p, ctx) => {
    if (new Set(p.plataformas).size !== p.plataformas.length) ctx.addIssue({ code: "custom", message: "Hay plataformas repetidas" });
    for (const u of p.plataformas) if (!perfil(u) || !ubicacion(u)) ctx.addIssue({ code: "custom", message: `Plataforma desconocida: ${u}` });
    if (!calendario(p.calendarioId)) ctx.addIssue({ code: "custom", message: "Calendario desconocido" });
    if (p.modo === "cliente" && !p.negocio) ctx.addIssue({ code: "custom", message: "Escribe el nombre del negocio" });
  });
export type PedidoPlantilla = z.infer<typeof PedidoPlantilla>;

/** Fecha local AAAA-MM-DD sumando días (sin saltos por horario de verano: se calcula al mediodía UTC). */
export function sumarDias(fecha: string, dias: number): string {
  const d = new Date(`${fecha}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
}

/** El lunes de esa semana o el siguiente si ya pasó el lunes (1 = lunes). */
export function lunesDesde(fecha: string): string {
  const dia = new Date(`${fecha}T12:00:00Z`).getUTCDay() || 7;
  return dia === 1 ? fecha : sumarDias(fecha, 8 - dia);
}

type Fuente = Pick<InfoProducto, "audiencia" | "botonCta" | "etiquetas" | "temas"> & { marca: string; producto: string; fuente: string };

function sustituir(t: Tema, negocio: string): Tema {
  const s = (x: string) => x.replaceAll(MARCADOR_NEGOCIO, negocio);
  return {
    ...t, gancho: s(t.gancho), dolor: s(t.dolor), promesa: s(t.promesa), prueba: s(t.prueba), cta: s(t.cta), hipotesis: s(t.hipotesis),
    afirmaciones: t.afirmaciones.map((a) => ({ ...a, texto: s(a.texto) })),
  };
}

function fuenteDe(p: PedidoPlantilla, i: InfoProducto): Fuente {
  if (p.modo === "propia") {
    return { marca: i.nombre, producto: i.que || i.nombre, audiencia: i.audiencia, botonCta: i.botonCta, etiquetas: i.etiquetas, temas: i.temas, fuente: i.fuente };
  }
  const c = i.clientes.find((x) => x.id === p.clienteId) ?? i.clientes[0];
  if (!c) throw new Error("Este producto no tiene plantilla para sus clientes");
  if (p.clienteId && c.id !== p.clienteId) throw new Error("Ese tipo de negocio es de otro producto");
  const negocio = p.negocio!;
  return { marca: negocio, producto: `${c.que} (${i.nombre})`, audiencia: c.audiencia, botonCta: c.botonCta, etiquetas: c.etiquetas, temas: c.temas.map((t) => sustituir(t, negocio)), fuente: FUENTE_CLIENTE };
}

function guion(t: Tema, partes: Parte[]): string {
  return partes.map((x) => t[x]).join(" ");
}

function texto(t: Tema, etiquetas: string[], n: number): string {
  return [`${t.gancho} ${t.promesa}`, t.cta + ".", etiquetas.slice(0, n).join(" ")].filter(Boolean).join(" ");
}

/** El elemento `i` de una lista, dando la vuelta si se pasa (las listas de las plantillas nunca están vacías). */
function en<T>(lista: readonly T[], i: number): T {
  const x = lista[i % lista.length];
  if (x === undefined) throw new Error("Lista vacía en la plantilla");
  return x;
}

const corto = (s: string, max: number) => s.slice(0, max);

/** La comparación ya armada: los mensajes de la plataforma con más videos, el primero de control. */
function pruebaListas(conceptos: Concepto[], entradas: z.input<typeof EntradaCalendario>[], boton: string) {
  const videos = conceptos.filter((c) => c.seccion === "nuevo-video");
  const porPlat = new Map<string, Concepto[]>();
  for (const c of videos) porPlat.set(c.principal, [...(porPlat.get(c.principal) ?? []), c]);
  const grupo = [...porPlat.values()].sort((a, b) => b.length - a.length)[0];
  if (!grupo || grupo.length < 2) return {};
  const ids = new Set(grupo.map((c) => c.id));
  const fechas = entradas.filter((e) => ids.has(e.conceptoId)).map((e) => e.fecha).sort();
  return {
    decision: "Qué mensaje repetir en el resto de la campaña",
    hipotesis: "Un mensaje que nombra un problema concreto retiene a más gente que uno que explica funciones.",
    variable: "otra",
    unidad: "campana",
    control: grupo[0]?.id ?? null,
    tratamientos: grupo.slice(1, 4).map((c) => c.id),
    metrica: `Clics en «${boton}»`,
    guardarrailes: "Sin reportes del anuncio ni comentarios que digan que el mensaje engaña.",
    reglaParada: "Se termina cuando cada mensaje tenga su muestra, no antes. Elige al ganador mirando «Cómo les fue».",
    inicio: fechas[0] ?? "",
    fin: fechas.at(-1) ?? "",
  };
}

export interface Plan {
  nombre: string;
  datos: DatosCampana;
}

/** Construye la campaña completa con lo que dice el producto (`info`). Lanza si el pedido no es válido. */
export function construirCampana(entrada: unknown, info: InfoProducto): Plan {
  const p = PedidoPlantilla.parse(entrada);
  if (p.producto !== info.id) throw new Error("El pedido es de otro producto");
  const f = fuenteDe(p, info);
  const cal = calendario(p.calendarioId)!;
  const plat = p.plataformas;
  const conceptos: Concepto[] = [];
  const idsAf = new Set<string>();
  const afirmaciones: DatosCampana["brief"]["afirmaciones"] = [];
  const idConcepto = (tema: string, u: string) => `c-${tema}-${u}`.slice(0, 40);

  // Sólo se crean las ideas que el calendario usa: lo que no sale no se produce.
  const usados = new Map<string, Casilla>();
  const clave = (c: Casilla) => `${c.pieza}|${en(plat, c.plataforma)}`;
  for (const c of cal.casillas) if (c.pieza !== "resultados") usados.set(clave(c), c);

  const idPorClave = new Map<string, string>();
  for (const [k, c] of usados) {
    const u = en(plat, c.plataforma);
    const pf = perfil(u)!;
    if (c.pieza.startsWith("tema:")) {
      const t = en(f.temas, Number(c.pieza.slice(5)));
      const id = idConcepto(t.id, u);
      idPorClave.set(k, id);
      // Un producto con menos temas que el calendario repite tema: la misma idea sale en más fechas.
      if (conceptos.some((x) => x.id === id)) continue;
      for (const a of t.afirmaciones) if (!idsAf.has(a.id)) { idsAf.add(a.id); afirmaciones.push({ id: a.id, texto: corto(a.texto, 300), prueba: corto(f.fuente, 500), aprobada: p.confirmo }); }
      conceptos.push({
        id, nombre: corto(`${t.nombre} · ${ubicacion(u)!.nombre}`, 80), marco: t.marco, insight: corto(t.dolor, 600), gancho: corto(t.gancho, 200),
        promesa: corto(t.promesa, 300), pruebas: t.afirmaciones.map((a) => a.id), narrativa: "", cta: corto(t.cta, 120), objeciones: "",
        hipotesis: corto(t.hipotesis, 400), guion: corto(guion(t, pf.partes), 4000), principal: u as Concepto["principal"],
        ubicaciones: [u] as Concepto["ubicaciones"], proyectoId: null, seccion: "nuevo-video",
      });
    } else {
      const def = PIEZAS_SECCION.find((x) => x.seccion === c.pieza)!;
      const t0 = en(f.temas, 0);
      const id = idConcepto(def.seccion, u);
      idPorClave.set(k, id);
      conceptos.push({
        id, nombre: corto(def.nombre(f.marca, t0), 80), marco: "ninguno", insight: "", gancho: "", promesa: "", pruebas: [], narrativa: corto(def.nota(f.marca, t0), 1500),
        cta: "", objeciones: "", hipotesis: "", guion: def.seccion === "avatares" ? corto(guion(t0, pf.partes), 4000) : "", principal: u as Concepto["principal"],
        ubicaciones: plat as Concepto["ubicaciones"], proyectoId: null, seccion: def.seccion,
      });
    }
  }

  const inicio = lunesDesde(p.inicio);
  const calendarioEntradas: z.input<typeof EntradaCalendario>[] = [];
  const vistos = new Set<string>();
  const ordenadas = [...cal.casillas].sort((a, b) => a.semana - b.semana || a.dia - b.dia);
  let n = 0;
  for (const c of ordenadas) {
    const u = en(plat, c.plataforma);
    const pf = perfil(u)!;
    const fecha = sumarDias(inicio, (c.semana - 1) * 7 + (c.dia - 1));
    if (c.pieza === "resultados") {
      // «Cómo les fue» no es un video: se anota contra la primera idea para que aparezca en el calendario.
      const primera = conceptos[0];
      if (!primera) continue;
      calendarioEntradas.push({ id: `e-${String(++n).padStart(3, "0")}`, interna: true, conceptoId: primera.id, ubicacion: primera.principal, fecha, hora: "10:00", nota: `Revisión: ${c.papel}. Abre «Cómo les fue», mira qué video tuvo más vistas y repite ese mensaje.`, hecho: false });
      continue;
    }
    const idc = idPorClave.get(clave(c))!;
    // Una misma idea no sale dos veces el mismo día en la misma plataforma.
    const dup = `${idc}|${fecha}`;
    if (vistos.has(dup)) continue;
    vistos.add(dup);
    const con = conceptos.find((x) => x.id === idc)!;
    const tema = c.pieza.startsWith("tema:") ? en(f.temas, Number(c.pieza.slice(5))) : null;
    calendarioEntradas.push({
      id: `e-${String(++n).padStart(3, "0")}`, conceptoId: idc, ubicacion: u, fecha, hora: pf.hora,
      nota: corto(tema ? `${c.papel}. ${texto(tema, f.etiquetas, pf.etiquetas)}` : `${c.papel}. ${con.narrativa}`, 600), hecho: false,
    });
  }

  const nombre = corto(p.modo === "propia" ? `${info.nombre} · ${cal.nombre}` : `${f.marca} · ${cal.nombre}`, 120);
  const prueba = pruebaListas(conceptos, calendarioEntradas, f.botonCta);
  const datos = DatosCampana.parse({
    brief: {
      marca: f.marca,
      productoDimerso: p.modo === "propia" ? p.producto : null,
      producto: f.producto,
      objetivo: "clientes",
      audiencia: f.audiencia,
      oferta: p.oferta,
      destino: p.destino,
      botonCta: f.botonCta,
      ubicaciones: plat,
      categoria: "ninguna",
      // El estilo sale del negocio en uso (piloto.ts y anuncios/servicio.ts lo completan).
      plantilla: "",
      afirmaciones: afirmaciones,
      notas: p.modo === "propia"
        ? `Creada con la plantilla «${cal.nombre}». Las afirmaciones están sin aprobar: añade la prueba de cada una antes de publicar.`
        : `Creada con la plantilla de cliente de ${info.nombre} («${cal.nombre}»). El negocio debe confirmar que cada afirmación es cierta para él, y poner su enlace de ${f.botonCta.toLowerCase()} en «Destino».`,
    },
    conceptos,
    calendario: calendarioEntradas,
    prueba,
  });
  return { nombre, datos };
}

export { CALENDARIOS };

/** Lo que ya viene elegido para cada caso: plataformas, calendario y enlace (si se conoce). */
export function recomendado(info: InfoProducto, modo: "propia" | "cliente", clienteId?: string) {
  if (modo === "cliente") {
    const c = info.clientes.find((x) => x.id === clienteId) ?? info.clientes[0];
    return { plataformas: c?.recomendadas.length ? c.recomendadas : info.recomendadas, calendarioId: c?.calendario ?? "constancia-8", destino: "" };
  }
  return { plataformas: info.recomendadas, calendarioId: info.calendario, destino: info.destino };
}
