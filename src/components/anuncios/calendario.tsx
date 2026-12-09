"use client";
import Link from "next/link";
import { ubicacion } from "@/lib/anuncios/catalogo";
import { SECCIONES_PIEZA } from "@/lib/paquetes/secciones";
import type { Ctx } from "./campana";
import { Seccion } from "./ui";

const DIAS = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];

function diaDe(fecha: string): string {
  return DIAS[new Date(`${fecha}T12:00:00Z`).getUTCDay()] ?? "";
}

/** El orden en que se publica: cada fila es una publicación planeada; no sube nada por sí sola. */
export function PestanaCalendario({ ctx }: { ctx: Ctx }) {
  const { datos, cambiar } = ctx;
  const entradas = [...datos.calendario].sort((a, b) => `${a.fecha} ${a.hora}`.localeCompare(`${b.fecha} ${b.hora}`));
  if (!entradas.length) {
    return (
      <Seccion titulo="Calendario" descripcion="Aquí va el orden de publicación.">
        <p className="text-sm text-tenue">Esta campaña no tiene fechas todavía. Crea una desde <Link className="underline" href="/anuncios/plantillas">una plantilla</Link> para traer un calendario armado.</p>
      </Seccion>
    );
  }
  const hechas = entradas.filter((e) => e.hecho).length;
  const editar = (id: string, cambio: Partial<(typeof entradas)[number]>) =>
    cambiar((d) => ({ ...d, calendario: d.calendario.map((e) => (e.id === id ? { ...e, ...cambio } : e)) }));

  return (
    <Seccion titulo="Calendario" descripcion={`${hechas} de ${entradas.length} publicadas. Cambia la fecha o la hora si lo necesitas; se guarda solo.`}>
      <ol className="divide-y divide-borde">
        {entradas.map((e) => {
          const c = datos.conceptos.find((x) => x.id === e.conceptoId);
          const sec = SECCIONES_PIEZA[c?.seccion ?? "nuevo-video"];
          return (
            <li key={e.id} className={`grid gap-2 py-3 md:grid-cols-[auto_1fr_auto] md:items-start ${e.hecho ? "opacity-60" : ""}`}>
              <div className="flex flex-wrap items-center gap-2">
                <input type="checkbox" className="h-5 w-5" checked={e.hecho} aria-label={`Ya hecho: ${c?.nombre ?? e.id}`} onChange={(ev) => editar(e.id, { hecho: ev.target.checked })} />
                <input type="date" className="campo !w-auto" value={e.fecha} aria-label="Fecha" onChange={(ev) => ev.target.value && editar(e.id, { fecha: ev.target.value })} />
                <input type="time" className="campo !w-auto" value={e.hora} aria-label="Hora" onChange={(ev) => ev.target.value && editar(e.id, { hora: ev.target.value })} />
                <span className="text-xs text-tenue">{diaDe(e.fecha)}</span>
              </div>
              <div className="min-w-0">
                <p className="font-medium">{c?.nombre ?? "Idea borrada"}</p>
                <p className="text-sm text-tenue">{ubicacion(e.ubicacion)?.nombre ?? e.ubicacion} · se hace en <Link className="underline" href={sec.ruta}>{sec.nombre}</Link></p>
                {e.nota && <p className="mt-1 text-sm text-slate-300">{e.nota}</p>}
              </div>
              <div className="text-sm">
                {c?.proyectoId ? <Link className="boton" href={`/proyectos/${c.proyectoId}`}>Abrir el video</Link> : <span className="text-xs text-tenue">Sin video todavía</span>}
              </div>
            </li>
          );
        })}
      </ol>
    </Seccion>
  );
}
