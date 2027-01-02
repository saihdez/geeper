/**
 * «Crear la campaña del mes» de un negocio: cuatro semanas de publicaciones según su plan (cuántas por semana
 * y dónde) con lo que vende. Puro: lo usa la ruta /api/negocios/plan.
 *
 * - Un producto de Dimerso usa su plantilla de siempre (src/lib/paquetes), que ya trae mensajes revisados.
 * - Los demás negocios arman una idea por producto activo (o por pilar, si no hay catálogo). El guion inicial
 *   sólo junta lo que la persona escribió del producto: no inventa beneficios ni cifras. «Propónme ideas»
 *   los mejora con la IA si la persona lo pide.
 */
import { ubicacion } from "../anuncios/catalogo";
import { horaDelDia } from "../mejor-hora";
import { Concepto, DatosCampana, EntradaCalendario, type Brief } from "../anuncios/esquema";
import type { Negocio } from "../negocios";
import { construirCampana, lunesDesde, recomendado, sumarDias } from "../paquetes/aplicar";
import { perfil, PERFILES, type InfoProducto } from "../paquetes/catalogo";
import { aplicarNegocio, destinoDe, ubicacionesDe } from "./campana";
import type { MarketingNegocio, MetricaMeta, Producto } from "./esquema";

export const SEMANAS_DEL_MES = 4;
const MAX_IDEAS = 30;

const idDe = (base: string, i: number) => `c-${base.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 28) || "idea"}-${i}`.slice(0, 40);

/** Los días de la semana (0 = lunes) en que caen n publicaciones, repartidas. */
export function diasDeLaSemana(n: number): number[] {
  const k = Math.max(0, Math.min(28, Math.floor(n)));
  return Array.from({ length: k }, (_, i) => Math.floor((i * 7) / k));
}

// Solo se deduce el objetivo del plan nuevo cuando las metas relevantes coinciden.
const objetivoDeMeta: Record<MetricaMeta, Brief["objetivo"]> = {
  ventas: "ventas", reservas: "clientes", clientes: "clientes", mensajes: "clientes",
  clics: "trafico", seguidores: "interaccion", vistas: "reconocimiento",
};

function guionDe(p: Producto, negocio: Negocio): string {
  const partes = [
    p.que ? `${p.nombre}: ${p.que}.` : `${p.nombre}, de ${negocio.nombre}.`,
    p.paraQuien ? `Pensado para ${p.paraQuien}.` : "",
    p.precio ? `Precio: ${p.precio}.` : "",
    `Conoce más en ${negocio.nombre}.`,
  ];
  return partes.filter(Boolean).join(" ").replace(/\.\./g, ".");
}

export interface PedidoMes {
  /** AAAA-MM-DD: se mueve al lunes siguiente si cae en otro día. */
  inicio: string;
}

/** Un negocio que es uno de los productos (repos) de la persona usa su plantilla de lanzamiento. */
function datosDeProducto(info: InfoProducto, negocio: Negocio, m: MarketingNegocio, lunes: string, destino: string): DatosCampana {
  const r = recomendado(info, "propia");
  if (!destino && !r.destino) throw new Error("Falta a dónde llevar a la gente: pon el enlace del negocio o su web.");
  const ubic = ubicacionesDe(negocio, m).filter((u) => perfil(u));
  if (ubic.length > 4) throw new Error("El lanzamiento admite hasta cuatro ubicaciones. Elige cuáles incluir.");
  const plan = construirCampana({
    producto: info.id,
    modo: "propia",
    plataformas: ubic.length ? ubic : r.plataformas,
    calendarioId: "lanzamiento-4",
    inicio: lunes,
    destino: destino || r.destino,
    confirmo: false,
  }, info);
  return DatosCampana.parse(aplicarNegocio(plan.datos, negocio, m, null));
}

/** Cuatro semanas de fechas: cada red recorre todos los temas. */
function calendarioDelMes(m: MarketingNegocio, ubic: string[], conceptos: Concepto[], lunes: string): EntradaCalendario[] {
  const calendario: EntradaCalendario[] = [];
  const dias = diasDeLaSemana(m.plan.porSemana);
  let n = 0;
  for (let semana = 0; semana < SEMANAS_DEL_MES; semana++) {
    for (const [red, u] of ubic.entries()) {
      // Reparte los puntos de partida para cubrir más catálogo cuando hay pocas fechas.
      const inicio = Math.floor(red * conceptos.length / ubic.length);
      const siempre = PERFILES.find((p) => p.ubicacion === u)?.hora || "12:00";
      for (const [turno, dia] of dias.entries()) {
        const hora = m.plan.hora || horaDelDia(ubicacion(u)?.red, dia, siempre);
        // Cada red recorre todos los temas aunque coincidan el número de redes y el de temas.
        const c = conceptos[(inicio + semana * dias.length + turno) % conceptos.length]!;
        n++;
        // Distribuir las publicaciones del mismo día sin repetir hora ni cambiar de fecha.
        const veces = dias.filter(x => x === dia).length;
        const posicion = turno - dias.indexOf(dia);
        const hh = (Number(hora.slice(0, 2)) + Math.floor(posicion * 24 / veces)) % 24;
        calendario.push(
          EntradaCalendario.parse({
            id: `e-${String(n).padStart(3, "0")}`,
            conceptoId: c.id,
            ubicacion: u,
            fecha: sumarDias(lunes, semana * 7 + dia),
            hora: String(hh).padStart(2, "0") + hora.slice(2),
            nota: [c.promesa, c.cta].filter(Boolean).join("\n\n").slice(0, 600),
          }),
        );
      }
    }
  }
  return calendario;
}

/** La campaña del mes, lista para crear. Lanza con un mensaje claro si falta algo. */
/** `producto`: lo que dice el repo de `m.productoDimerso` (si el negocio es uno de los productos de la persona y su repo sigue en la lista). */
export function campanaDelMes(negocio: Negocio, m: MarketingNegocio, pedido: PedidoMes, producto: InfoProducto | null = null): { nombre: string; datos: DatosCampana } {
  const lunes = lunesDesde(pedido.inicio);
  const mes = new Date(`${lunes}T12:00:00`).toLocaleDateString("es", { month: "long", year: "numeric" });
  const productos = m.catalogo.filter((p) => p.activo);
  const destino = destinoDe(negocio, m, null);

  if (producto && m.productoDimerso === producto.id) {
    return { nombre: `${negocio.nombre} · ${mes}`, datos: datosDeProducto(producto, negocio, m, lunes, destino) };
  }

  if (productos.length > MAX_IDEAS) throw new Error("Una campaña admite hasta 30 productos. Selecciona los activos para este mes.");
  const temas: { nombre: string; guion: string; promesa: string; producto: Producto | null }[] = productos.length
    ? productos.map((p) => ({ nombre: p.nombre, guion: guionDe(p, negocio), promesa: p.que, producto: p }))
    : m.plan.pilares.slice(0, MAX_IDEAS).map((pilar) => ({ nombre: pilar, guion: "", promesa: "", producto: null }));
  if (!temas.length) throw new Error("Agrega lo que vende el negocio (o sus temas) antes de armar la campaña del mes.");
  if (!destino && temas.some(t => !destinoDe(negocio, m, t.producto))) throw new Error("Falta a dónde llevar a la gente: pon el enlace del negocio o su web.");
  const ubic = [...new Set(ubicacionesDe(negocio, m))];
  if (!ubic.length) throw new Error("Elige en qué redes publica el negocio.");

  const conceptos = temas.map((t, i) =>
    Concepto.parse({
      id: idDe(t.nombre, i + 1),
      nombre: t.nombre.slice(0, 80),
      productoNegocio: t.producto?.id,
      destinoProducto: t.producto?.enlace || undefined,
      promesa: t.promesa.slice(0, 300),
      cta: `Conoce ${t.producto?.nombre ?? negocio.nombre}`.slice(0, 120),
      guion: t.guion.slice(0, 4000),
      principal: ubic[0],
      ubicaciones: [],
      seccion: "nuevo-video",
    }),
  );
  const calendario = calendarioDelMes(m, ubic, conceptos, lunes);
  if (productos.length && new Set(calendario.map((e) => e.conceptoId)).size < productos.length) {
    throw new Error("No hay fechas para todos los productos. Aumenta las publicaciones por semana o selecciona menos productos.");
  }
  if (calendario.length > 300) throw new Error("Son demasiadas publicaciones para un mes: baja cuántas por semana.");
  const base = DatosCampana.parse({ conceptos, calendario });
  const datos = aplicarNegocio(base, negocio, m, productos.length === 1 ? productos[0]!.id : null);
  const objetivos = new Set(m.plan.metas
    .filter((meta) => !meta.producto || meta.producto === datos.brief.productoNegocio)
    .map((meta) => objetivoDeMeta[meta.metrica]));
  const [objetivo] = objetivos;
  const brief: Brief = {
    ...datos.brief,
    objetivo: objetivos.size === 1 && objetivo ? objetivo : datos.brief.objetivo,
    producto: datos.brief.producto || productos.map((p) => p.nombre).join(", ").slice(0, 200),
  };
  return { nombre: `${negocio.nombre} · ${mes}`, datos: DatosCampana.parse({ ...datos, brief }) };
}
