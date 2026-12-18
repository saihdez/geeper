/**
 * «Crear la campaña del mes» de un negocio: cuatro semanas de publicaciones según su plan (cuántas por semana
 * y dónde) con lo que vende. Puro: lo usa la ruta /api/negocios/plan.
 *
 * - Un producto de Dimerso usa su plantilla de siempre (src/lib/paquetes), que ya trae mensajes revisados.
 * - Los demás negocios arman una idea por producto activo (o por pilar, si no hay catálogo). El guion inicial
 *   sólo junta lo que la persona escribió del producto: no inventa beneficios ni cifras. «Propónme ideas»
 *   los mejora con la IA si la persona lo pide.
 */
import { Concepto, DatosCampana, EntradaCalendario, type Brief } from "../anuncios/esquema";
import type { Negocio } from "../negocios";
import { construirCampana, lunesDesde, recomendado, sumarDias } from "../paquetes/aplicar";
import { perfil, PERFILES } from "../paquetes/catalogo";
import { aplicarNegocio, destinoDe, ubicacionesDe } from "./campana";
import type { MarketingNegocio, MetricaMeta, Producto } from "./esquema";

export const SEMANAS_DEL_MES = 4;
const MAX_IDEAS = 6;
const MAX_REDES = 4;

const idDe = (base: string, i: number) => `c-${base.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 28) || "idea"}-${i}`.slice(0, 40);

/** Los días de la semana (0 = lunes) en que caen n publicaciones, repartidas. */
export function diasDeLaSemana(n: number): number[] {
  const k = Math.max(0, Math.min(7, n));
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

/** La campaña del mes, lista para crear. Lanza con un mensaje claro si falta algo. */
export function campanaDelMes(negocio: Negocio, m: MarketingNegocio, pedido: PedidoMes): { nombre: string; datos: DatosCampana } {
  const lunes = lunesDesde(pedido.inicio);
  const mes = new Date(`${lunes}T12:00:00`).toLocaleDateString("es", { month: "long", year: "numeric" });
  const productos = m.catalogo.filter((p) => p.activo);
  const destino = destinoDe(negocio, m, null);

  if (m.productoDimerso) {
    const r = recomendado(m.productoDimerso, "propia");
    if (!destino && !r.destino) throw new Error("Falta a dónde llevar a la gente: pon el enlace del negocio o su web.");
    const ubic = ubicacionesDe(negocio, m).filter((u) => perfil(u)).slice(0, MAX_REDES);
    const plan = construirCampana({
      producto: m.productoDimerso,
      modo: "propia",
      plataformas: ubic.length ? ubic : r.plataformas,
      calendarioId: "lanzamiento-4",
      inicio: lunes,
      destino: destino || r.destino,
      confirmo: false,
    });
    const datos = aplicarNegocio(plan.datos, negocio, m, null);
    return { nombre: `${negocio.nombre} · ${mes}`, datos: DatosCampana.parse(datos) };
  }

  const temas: { nombre: string; guion: string; promesa: string; producto: Producto | null }[] = productos.length
    ? productos.slice(0, MAX_IDEAS).map((p) => ({ nombre: p.nombre, guion: guionDe(p, negocio), promesa: p.que, producto: p }))
    : m.plan.pilares.slice(0, MAX_IDEAS).map((pilar) => ({ nombre: pilar, guion: "", promesa: "", producto: null }));
  if (!temas.length) throw new Error("Agrega lo que vende el negocio (o sus temas) antes de armar la campaña del mes.");
  if (!destino) throw new Error("Falta a dónde llevar a la gente: pon el enlace del negocio o su web.");
  const ubic = ubicacionesDe(negocio, m).slice(0, MAX_REDES);
  if (!ubic.length) throw new Error("Elige en qué redes publica el negocio.");

  const conceptos = temas.map((t, i) =>
    Concepto.parse({
      id: idDe(t.nombre, i + 1),
      nombre: t.nombre.slice(0, 80),
      promesa: t.promesa.slice(0, 300),
      cta: `Conoce ${t.producto?.nombre ?? negocio.nombre}`.slice(0, 120),
      guion: t.guion.slice(0, 4000),
      principal: ubic[0],
      ubicaciones: [],
      seccion: "nuevo-video",
    }),
  );
  const calendario: EntradaCalendario[] = [];
  const dias = diasDeLaSemana(m.plan.porSemana);
  let n = 0;
  for (let semana = 0; semana < SEMANAS_DEL_MES; semana++) {
    for (const [red, u] of ubic.entries()) {
      // Reparte los puntos de partida para cubrir más catálogo cuando hay pocas fechas.
      const inicio = Math.floor(red * conceptos.length / ubic.length);
      const hora = m.plan.hora || PERFILES.find((p) => p.ubicacion === u)?.hora || "12:00";
      for (const [turno, dia] of dias.entries()) {
        // Cada red recorre todos los temas aunque coincidan el número de redes y el de temas.
        const c = conceptos[(inicio + semana * dias.length + turno) % conceptos.length]!;
        n++;
        calendario.push(
          EntradaCalendario.parse({
            id: `e-${String(n).padStart(3, "0")}`,
            conceptoId: c.id,
            ubicacion: u,
            fecha: sumarDias(lunes, semana * 7 + dia),
            hora,
            nota: [c.promesa, c.cta].filter(Boolean).join("\n\n").slice(0, 600),
          }),
        );
      }
    }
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
