"use client";
import type { Reporte } from "@/lib/reporte";
import { ReporteSemana } from "./reporte-semana";
/**
 * «Cómo les fue»: los videos publicados de cada red, del que más se vio por día al que menos, y el
 * formulario corto para anotar los números a mano donde la red no deja leerlos (PUBLICAR.md §14).
 */
import { Vacio } from "./vacio";
import Link from "next/link";
import { useState } from "react";
import { Aviso, Cargando, haceCuanto, numero, pedir, useSondeo } from "./comun";

export interface CifrasV {
  vistas: number | null;
  meGusta: number | null;
  comentarios: number | null;
  compartidos: number | null;
}

interface VideoV extends CifrasV {
  id: string;
  titulo: string;
  url: string | null;
  cuenta: string;
  publicada: string | null;
  vistasPorDia: number | null;
  interaccion: number | null;
  pocosDatos: boolean;
  fuente: "red" | "manual" | null;
  medidas: string | null;
}

interface Refresco {
  cuando: string;
  omitido?: string;
  leidas: number;
  cuentas: { cuenta: string; red: string; leidas: number; error?: string }[];
}

interface DatosEstadisticas {
  grupos: { red: string; nombre: string; videos: VideoV[] }[];
  ultimo: Refresco | null;
  avisos: { cuenta: string; red: string; texto: string }[];
  reporte: Reporte | null;
}

const CAMPOS: { k: keyof CifrasV; nombre: string }[] = [
  { k: "vistas", nombre: "Vistas" },
  { k: "meGusta", nombre: "Me gusta" },
  { k: "comentarios", nombre: "Comentarios" },
  { k: "compartidos", nombre: "Compartidos" },
];

/** «Anotar números»: las cuatro cifras, ya llenas con lo que hay. Vacío = no lo sé. */
export function FormCifras({ id, inicial, alGuardar, alCancelar }: { id: string; inicial: CifrasV; alGuardar: () => void; alCancelar: () => void }) {
  const [v, setV] = useState<Record<keyof CifrasV, string>>(() => ({
    vistas: inicial.vistas?.toString() ?? "", meGusta: inicial.meGusta?.toString() ?? "", comentarios: inicial.comentarios?.toString() ?? "", compartidos: inicial.compartidos?.toString() ?? "",
  }));
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const valido = CAMPOS.every(({ k }) => /^\d{0,10}$/.test(v[k].trim()));
  async function guardar() {
    setOcupado(true);
    setError(null);
    try {
      const cuerpo = Object.fromEntries(CAMPOS.map(({ k }) => [k, v[k].trim() === "" ? null : Number(v[k].trim())]));
      await pedir(`/api/publicaciones/${id}/estadisticas`, { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify(cuerpo) });
      alGuardar();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setOcupado(false);
    }
  }
  return (
    <form className="w-full space-y-2 rounded-lg border border-borde p-3" onSubmit={(e) => { e.preventDefault(); if (valido) void guardar(); }}>
      <p className="text-xs text-tenue">Copia los números que ves en la app de la red. Deja vacío lo que no sepas. Si la red los da sola más adelante, Geeper usa los de la red.</p>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {CAMPOS.map(({ k, nombre }) => (
          <label key={k} className="text-sm">
            <span className="etiqueta">{nombre}</span>
            <input className="campo w-full text-base" inputMode="numeric" pattern="[0-9]*" value={v[k]} placeholder="—" onChange={(e) => setV({ ...v, [k]: e.target.value.replace(/[^\d]/g, "") })} />
          </label>
        ))}
      </div>
      {error && <p className="text-xs text-red-300" role="alert">{error}</p>}
      <div className="flex flex-wrap gap-2">
        <button type="submit" className="boton boton-primario py-1" disabled={ocupado || !valido}>{ocupado ? "Guardando…" : "Guardar números"}</button>
        <button type="button" className="boton py-1" onClick={alCancelar}>Cancelar</button>
      </div>
    </form>
  );
}

const porciento = (x: number) => `${numero(x * 100, 1)} %`;

function FilaVideo({ v, puesto, alCambiar }: { v: VideoV; puesto: number; alCambiar: () => void }) {
  const [anotando, setAnotando] = useState(false);
  const sinNada = v.vistas === null && v.meGusta === null && v.comentarios === null && v.compartidos === null;
  return (
    <li className="flex flex-wrap items-start gap-x-3 gap-y-1 border-t border-borde py-3 first:border-t-0">
      <span className="w-6 shrink-0 text-right font-semibold tabular-nums text-tenue" aria-label={`Puesto ${puesto}`}>{puesto}</span>
      <div className="min-w-0 flex-1 basis-48 space-y-1">
        <p className="break-words font-medium">
          {v.url ? <a className="hover:underline" href={v.url} target="_blank" rel="noreferrer">{v.titulo || "Sin título"}</a> : v.titulo || "Sin título"}
        </p>
        <p className="text-xs text-tenue">{v.cuenta}{v.publicada ? ` · publicado ${haceCuanto(v.publicada)}` : ""}{v.fuente === "manual" ? " · números anotados a mano" : ""}</p>
        {sinNada ? (
          <p className="text-sm text-tenue">Todavía sin números.</p>
        ) : (
          <dl className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
            {v.vistas !== null ? (
              <div><dt className="sr-only">Vistas</dt><dd><span className="font-semibold tabular-nums">{numero(v.vistas)}</span> vistas</dd></div>
            ) : (
              <div>
                <dt className="sr-only">Sin vistas</dt>
                <dd>
                  {[v.meGusta !== null ? `${numero(v.meGusta)} me gusta` : null, v.comentarios !== null ? `${numero(v.comentarios)} ${v.comentarios === 1 ? "comentario" : "comentarios"}` : null].filter(Boolean).join(" · ")}
                  <span className="text-tenue"> · sin vistas: anótalas a mano</span>
                </dd>
              </div>
            )}
            {v.vistasPorDia !== null && <div><dt className="sr-only">Vistas por día</dt><dd><span className="tabular-nums">{numero(v.vistasPorDia, v.vistasPorDia < 10 ? 1 : 0)}</span> por día</dd></div>}
            {v.interaccion !== null && (
              <div>
                <dt className="sr-only">Interacción</dt>
                <dd title="De cada 100 que lo vieron, cuántos dieron me gusta, comentaron o compartieron">
                  <span className="tabular-nums">{porciento(v.interaccion)}</span> reaccionó
                </dd>
              </div>
            )}
            {v.pocosDatos && v.vistas !== null && <div><dt className="sr-only">Aviso</dt><dd className="rounded bg-slate-800 px-1.5 text-xs leading-5 text-slate-300">pocos datos todavía</dd></div>}
          </dl>
        )}
        {anotando && <FormCifras id={v.id} inicial={v} alGuardar={() => { setAnotando(false); alCambiar(); }} alCancelar={() => setAnotando(false)} />}
      </div>
      {!anotando && <button type="button" className="boton py-0.5 text-xs" onClick={() => setAnotando(true)}>Anotar números</button>}
    </li>
  );
}

/** La cifra en palabras y qué hacer con ella: repetir el mensaje del que mejor fue (sólo con datos suficientes). */
export function LoQueFunciono({ videos }: { videos: Pick<VideoV, "titulo" | "pocosDatos" | "vistas">[] }) {
  const mejor = videos[0];
  if (!mejor || mejor.pocosDatos || mejor.vistas === null) return null;
  return (
    <div className="mt-2 flex flex-wrap items-center gap-3 rounded-lg border border-borde p-3 text-sm">
      <p className="min-w-0 flex-1">«{mejor.titulo}» es el que mejor funcionó aquí: repite ese mensaje en tu próximo video.</p>
      <Link className="boton boton-primario" href={`/nuevo?tema=${encodeURIComponent(mejor.titulo)}`}>Repetir lo que funcionó</Link>
    </div>
  );
}

export function ComoLesFue() {
  const { datos, error, recargar } = useSondeo<DatosEstadisticas>("/api/estadisticas", 60_000);
  const [leyendo, setLeyendo] = useState(false);
  const [msg, setMsg] = useState<{ tipo: "ok" | "error" | "alerta"; t: string } | null>(null);

  async function actualizar() {
    setLeyendo(true);
    setMsg(null);
    try {
      const { resultado: r } = await pedir<{ resultado: Refresco }>("/api/estadisticas", { method: "POST" });
      const fallas = r.cuentas.filter((c) => c.error);
      if (r.omitido) setMsg({ tipo: "alerta", t: r.omitido });
      else if (fallas.length) setMsg({ tipo: "alerta", t: `Se actualizaron ${r.leidas} video(s). ${fallas.map((c) => `${c.cuenta}: ${c.error}`).join(" ")}` });
      else setMsg({ tipo: "ok", t: r.leidas ? `Listo: ${r.leidas === 1 ? "1 video al día" : `${r.leidas} videos al día`}.` : "Listo. Las redes no dieron números nuevos." });
      await recargar();
    } catch (e) {
      setMsg({ tipo: "error", t: e instanceof Error ? e.message : String(e) });
    } finally {
      setLeyendo(false);
    }
  }

  return (
    <div className="space-y-6">
      <header className="space-y-2">
        <h1 className="text-xl font-semibold">Resultados</h1>
        <p className="text-sm text-tenue">
          Tus videos publicados, por red, del que más se vio por día al que menos. Así ves qué tipo de video sirve más y haces más de eso.
          Geeper lee los números solo cada 6 horas.
        </p>
        <details className="text-sm text-tenue">
          <summary className="cursor-pointer">¿Qué significa cada número?</summary>
          <ul className="mt-2 list-disc space-y-1 pl-5">
            <li><b>Por día</b>: las vistas divididas por los días que lleva publicado. Así un video de ayer y uno de hace un mes se comparan parejo.</li>
            <li><b>Reaccionó</b>: de cada 100 que lo vieron, cuántos dieron me gusta, comentaron o compartieron.</li>
            <li><b>Pocos datos todavía</b>: tiene menos de 100 vistas; todavía no dice si funcionó o no.</li>
          </ul>
        </details>
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" className="boton boton-primario" disabled={leyendo} onClick={() => void actualizar()}>{leyendo ? "Leyendo las redes…" : "Actualizar números"}</button>
          {datos?.ultimo && <span className="text-xs text-tenue">Última lectura {haceCuanto(datos.ultimo.cuando)}</span>}
        </div>
      </header>
      {msg && <Aviso tipo={msg.tipo}>{msg.t}</Aviso>}
      {error && !datos && <Aviso tipo="error">{error}</Aviso>}
      {!datos && !error && <Cargando />}
      {datos && datos.grupos.length > 0 && <ReporteSemana reporte={datos.reporte} />}
      {datos && datos.avisos.length > 0 && (
        <Aviso tipo="alerta">
          <ul className="space-y-1">
            {datos.avisos.map((a) => <li key={`${a.red}-${a.cuenta}`}><b>{a.cuenta}</b> ({a.red}): {a.texto}</li>)}
          </ul>
          <Link className="mt-1 inline-block underline" href="/cuentas">Ir a Cuentas</Link>
        </Aviso>
      )}
      {datos && datos.grupos.length === 0 && (
        <Vacio texto="Todavía no hay videos publicados. Cuando publiques desde un proyecto, aparecen aquí con sus números." accion={{ texto: "Ir a mis videos", href: "/" }} ejemplo="Por cada video verás cuántas veces se vio y cuántos «me gusta» tuvo, y Geeper te dirá cuál conviene repetir." />
      )}
      {datos?.grupos.map((g) => (
        <section key={g.red} className="tarjeta p-4" aria-labelledby={`red-${g.red}`}>
          <h2 id={`red-${g.red}`} className="text-lg font-semibold">{g.nombre}</h2>
          <LoQueFunciono videos={g.videos} />
          <ol className="mt-1">
            {g.videos.map((v, i) => <FilaVideo key={v.id} v={v} puesto={i + 1} alCambiar={() => void recargar()} />)}
          </ol>
        </section>
      ))}
    </div>
  );
}
