/**
 * «Tu semana» de Inicio: qué hacer hoy, sin IA. Primero lo que falló, después lo que toca del calendario,
 * lo ya programado, lo que mejoraría un video reciente y repetir lo que funcionó. Pura: sin base ni red.
 * Las fechas son las de la hora local de la PC.
 */
import type { EntradaCalendario } from "./anuncios/esquema";

export const DIAS_ATRASO = 14;
export const DIAS_PROGRAMADAS = 7;

export interface DatosSemana {
  ahora: Date;
  fallidas: { id: string; proyectoId: string; titulo: string; cuenta: string; actualizado: Date }[];
  reconectar: { id: string; cuenta: string }[];
  campanas: { id: string; nombre: string; estado: string; calendario: EntradaCalendario[]; conceptos: { id: string; nombre: string }[] }[];
  programadas: { id: string; proyectoId: string; titulo: string; cuenta: string; programada: Date }[];
  recomendaciones: { proyecto: { id: string; nombre: string }; recomendacion: { titulo: string }; mas: number }[];
  mejor: { titulo: string } | null;
  /** Lo que falta en «Mi negocio»: sólo se dice si no hay nada más urgente. */
  negocio?: { nombre: string; paso: string; href: string } | null;
}

export interface PuntoSemana {
  id: string;
  tipo: "arreglar" | "calendario" | "programada" | "mejora" | "repetir";
  frase: string;
  enlace: { texto: string; href: string };
  /** Sólo las entradas del calendario: se pueden dar por hechas desde Inicio. */
  hecho?: { campanaId: string; entradaId: string };
}

const dos = (n: number) => String(n).padStart(2, "0");
/** AAAA-MM-DD en hora local. */
export const fechaLocal = (d: Date) => `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())}`;
/** Días de calendario entre dos AAAA-MM-DD (sin que el cambio de horario mueva la cuenta). */
const diasEntre = (de: string, a: string) => Math.round((Date.parse(`${a}T00:00:00Z`) - Date.parse(`${de}T00:00:00Z`)) / 86_400_000);

const diaYHora = (d: Date) => `${d.toLocaleDateString("es", { weekday: "long", day: "numeric" })} a las ${dos(d.getHours())}:${dos(d.getMinutes())}`;

export function tuSemana(d: DatosSemana): PuntoSemana[] {
  const hoy = fechaLocal(d.ahora);
  const hace = (f: Date) => diasEntre(fechaLocal(f), hoy);
  const out: PuntoSemana[] = [];

  for (const p of d.fallidas.filter((x) => hace(x.actualizado) <= DIAS_ATRASO)) {
    out.push({ id: `fallida-${p.id}`, tipo: "arreglar", frase: `No se pudo publicar «${p.titulo}» en ${p.cuenta}.`, enlace: { texto: "Ver qué pasó", href: `/proyectos/${p.proyectoId}#paso-4` } });
  }
  for (const c of d.reconectar) {
    out.push({ id: `cuenta-${c.id}`, tipo: "arreglar", frase: `La cuenta ${c.cuenta} dejó de estar conectada.`, enlace: { texto: "Reconectar", href: "/cuentas" } });
  }

  const pendientes = d.campanas
    .filter((c) => c.estado !== "archivada")
    .flatMap((c) => c.calendario.map((e) => ({ c, e, atraso: diasEntre(e.fecha, hoy) })))
    .filter((x) => !x.e.hecho && x.atraso >= 0 && x.atraso <= DIAS_ATRASO)
    // Primero lo de hoy y después lo atrasado, de lo más reciente a lo más viejo.
    .sort((a, b) => a.atraso - b.atraso || a.e.hora.localeCompare(b.e.hora));
  for (const { c, e, atraso } of pendientes) {
    const idea = c.conceptos.find((x) => x.id === e.conceptoId)?.nombre ?? "una publicación";
    const cuando = atraso === 0 ? "Hoy toca" : atraso === 1 ? "Quedó pendiente de ayer:" : `Quedó pendiente hace ${atraso} días:`;
    out.push({
      id: `calendario-${c.id}-${e.id}`,
      tipo: "calendario",
      frase: `${cuando} «${idea}» (${c.nombre}).`,
      enlace: { texto: "Abrir la campaña", href: `/anuncios/${c.id}` },
      hecho: { campanaId: c.id, entradaId: e.id },
    });
  }

  const limite = d.ahora.getTime() + DIAS_PROGRAMADAS * 86_400_000;
  for (const p of d.programadas.filter((x) => x.programada > d.ahora && x.programada.getTime() <= limite).sort((a, b) => +a.programada - +b.programada)) {
    out.push({ id: `programada-${p.id}`, tipo: "programada", frase: `«${p.titulo}» sale solo en ${p.cuenta} el ${diaYHora(p.programada)}.`, enlace: { texto: "Ver", href: `/proyectos/${p.proyectoId}#paso-4` } });
  }

  for (const r of d.recomendaciones) {
    const mas = r.mas > 0 ? ` (y ${r.mas} ${r.mas === 1 ? "cosa más" : "cosas más"})` : "";
    out.push({ id: `mejora-${r.proyecto.id}`, tipo: "mejora", frase: `${r.proyecto.nombre}: ${r.recomendacion.titulo}${mas}`, enlace: { texto: "Ver cómo", href: `/proyectos/${r.proyecto.id}#asistente-titulo` } });
  }

  if (d.mejor) {
    out.push({ id: "repetir", tipo: "repetir", frase: `«${d.mejor.titulo}» funcionó bien: repite ese mensaje.`, enlace: { texto: "Repetir lo que funcionó", href: `/nuevo?tema=${encodeURIComponent(d.mejor.titulo)}` } });
  }
  if (!out.length && d.negocio) {
    out.push({ id: "negocio", tipo: "mejora", frase: `A «${d.negocio.nombre}» le falta «${d.negocio.paso}».`, enlace: { texto: "Completar", href: d.negocio.href } });
  }
  return out;
}
