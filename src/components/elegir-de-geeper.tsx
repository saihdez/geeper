"use client";
/**
 * «Elegir de Geeper»: en vez de subir un archivo, usar algo que ya se hizo aquí (una imagen de la Biblioteca,
 * el resultado de otra receta, un avatar, un video terminado, una escena 3D, un audio o una de tus voces).
 * Lo elegido se entrega como un archivo, igual que si se hubiera subido (src/servicios/medios-geeper.ts).
 */
import { useTranslations } from "next-intl";
import { useMemo, useState } from "react";
import type { MedioGeeper, OrigenMedio, TipoEntrada } from "@/servicios/medios-geeper";
import { Aviso, useSondeo } from "./comun";
import { Ventana } from "./ventana";

const MAX_BYTES = 500 * 1024 ** 2;

function Lista({ tipo, elegir }: { tipo: TipoEntrada; elegir: (f: File, m: MedioGeeper) => void }) {
  const t = useTranslations("elegirDeGeeper");
  const { datos, error } = useSondeo<{ medios: MedioGeeper[]; fallaron: OrigenMedio[] }>(`/api/medios-geeper?tipo=${tipo}`, 60_000);
  const [origen, setOrigen] = useState<OrigenMedio | "todo">("todo");
  const [busqueda, setBusqueda] = useState("");
  const [cargando, setCargando] = useState<string | null>(null);
  const [fallo, setFallo] = useState<string | null>(null);

  const origenes = useMemo(() => [...new Set((datos?.medios ?? []).map((m) => m.origen))], [datos]);
  const q = busqueda.trim().toLowerCase();
  const visibles = (datos?.medios ?? []).filter((m) => (origen === "todo" || m.origen === origen) && (!q || m.titulo.toLowerCase().includes(q)));

  async function usar(m: MedioGeeper) {
    setCargando(m.clave);
    setFallo(null);
    try {
      const r = await fetch(m.url);
      if (!r.ok) throw new Error(t("noSeLeyo"));
      const blob = await r.blob();
      if (blob.size > MAX_BYTES) throw new Error(t("muyGrande"));
      elegir(new File([blob], m.nombre, { type: blob.type }), m);
    } catch (e) {
      setFallo((e as Error).message);
    } finally {
      setCargando(null);
    }
  }

  if (error && !datos) return <Aviso tipo="error">{error}</Aviso>;
  if (!datos) return <p className="text-sm text-tenue" role="status">{t("cargando")}</p>;
  if (datos.medios.length === 0) return <p className="text-sm text-tenue">{t(`nada.${tipo}`)}</p>;
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        {origenes.length > 1 && (
          <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label={t("deDonde")}>
            {(["todo", ...origenes] as const).map((o) => (
              <button key={o} type="button" role="radio" aria-checked={origen === o} className="opcion text-xs" onClick={() => setOrigen(o)}>{t(`origen.${o}`)}</button>
            ))}
          </div>
        )}
        <input type="search" className="campo ml-auto w-full py-1.5 text-base sm:w-56 sm:text-sm" placeholder={t("buscar")} aria-label={t("buscar")} value={busqueda} onChange={(e) => setBusqueda(e.target.value)} />
      </div>
      {fallo && <Aviso tipo="error">{fallo}</Aviso>}
      {datos.fallaron.length > 0 && <p className="text-xs text-tenue">{t("algunasNo")}</p>}
      {visibles.length === 0 ? (
        <p className="text-sm text-tenue">{t("sinCoincidencias")}</p>
      ) : tipo === "audio" ? (
        <ul className="divide-y divide-borde rounded-[var(--radius-control)] border border-borde">
          {visibles.map((m) => (
            <li key={m.clave} className="flex flex-wrap items-center gap-x-3 gap-y-2 p-2">
              <div className="min-w-0 flex-1 basis-40">
                <p className="truncate text-sm" title={m.titulo}>{m.titulo}</p>
                <p className="text-xs text-tenue">{t(`origen.${m.origen}`)}</p>
              </div>
              <audio controls preload="none" src={m.url} className="h-8 w-full sm:w-64" aria-label={t("escuchar", { nombre: m.titulo })} />
              <button type="button" className="boton boton-primario text-xs" disabled={!!cargando} onClick={() => void usar(m)}>{cargando === m.clave ? t("preparando") : t("usar")}</button>
            </li>
          ))}
        </ul>
      ) : (
        <ul className="grid grid-cols-2 gap-2 sm:grid-cols-[repeat(auto-fill,minmax(9rem,1fr))]">
          {visibles.map((m) => (
            <li key={m.clave}>
              <button type="button" className="opcion-tarjeta group relative w-full overflow-hidden text-left" disabled={!!cargando} onClick={() => void usar(m)} aria-label={t("usarNombre", { nombre: m.titulo })}>
                {m.miniatura ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={m.miniatura} alt="" loading="lazy" className="aspect-square w-full bg-black/30 object-cover" />
                ) : (
                  <video src={`${m.url}#t=1`} preload="metadata" muted className="aspect-square w-full bg-black/30 object-cover" />
                )}
                <span className="block truncate px-2 pt-1 text-xs" title={m.titulo}>{m.titulo}</span>
                <span className="block truncate px-2 pb-1.5 text-[11px] text-tenue">{t(`origen.${m.origen}`)}</span>
                {cargando === m.clave && <span className="absolute inset-0 grid place-items-center bg-black/60 text-xs text-white">{t("preparando")}</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** El botón y su ventana. `elegir` recibe el archivo listo para enviar, como el de un `<input type="file">`. */
export function ElegirDeGeeper({ tipo, elegir, className = "boton" }: { tipo: TipoEntrada; elegir: (f: File, m: MedioGeeper) => void; className?: string }) {
  const t = useTranslations("elegirDeGeeper");
  const [abierta, setAbierta] = useState(false);
  return (
    <>
      <button type="button" className={className} onClick={() => setAbierta(true)}>{t(`boton.${tipo}`)}</button>
      <Ventana abierta={abierta} cerrar={() => setAbierta(false)} titulo={t(`titulo.${tipo}`)} ancho="56rem">
        <Lista tipo={tipo} elegir={(f, m) => { elegir(f, m); setAbierta(false); }} />
      </Ventana>
    </>
  );
}
