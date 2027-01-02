"use client";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { useFraseServidor } from "@/i18n/textos";
import { Aviso, archivo, pedir, useSondeo } from "./comun";
import { ruta } from "@/lib/web";

interface Muestra { id: string; nombre: string; descripcion: string; imagen: string }
interface Datos {
  color: { look: string; intensidad: number; mejora: boolean };
  estilo: string;
  propios: Partial<Record<"16:9" | "9:16" | "1:1", string>>;
  herramienta: boolean;
  muestras: { looks: Muestra[]; estilos: Muestra[] } | null;
}
interface Revision { ok: boolean; encontradas: string[]; faltan: string[]; extra: string[]; problemas: string[] }

/**
 * «Color y portada» de una plantilla, pensado para cualquiera: elegir el look de color mirando muestras,
 * activar la mejora automática, elegir el diseño de portada y, si se quiere, subir uno propio (.psd).
 * Cada cambio se guarda al hacer clic; sólo toca el color y la portada de la plantilla.
 */
export function AparienciaPlantilla({ slug, alCambiar }: { slug: string; alCambiar?: () => void }) {
  const t = useTranslations("editor.aparienciaPlantilla");
  const fr = useFraseServidor();
  const nombreFormato = (f: string) => (f === "16:9" || f === "9:16" || f === "1:1" ? t(`formato.${f}`) : f);
  const [intensidad, setIntensidad] = useState<number | null>(null);
  const url = `/api/plantillas/${slug}/apariencia${intensidad !== null ? `?intensidad=${intensidad}` : ""}`;
  const { datos: d, error: errorCarga, recargar } = useSondeo<Datos>(url, 600_000);
  const [msg, setMsg] = useState<{ tipo: "ok" | "error"; t: string } | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [revision, setRevision] = useState<{ formato: string; revision: Revision; muestra: string | null } | null>(null);

  async function guardar(cambio: object, ok: string) {
    setOcupado(true);
    setMsg(null);
    try {
      await pedir(`/api/plantillas/${slug}/apariencia`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify(cambio) });
      await recargar();
      alCambiar?.();
      setMsg({ tipo: "ok", t: ok });
    } catch (e) {
      setMsg({ tipo: "error", t: e instanceof Error ? e.message : String(e) });
    } finally {
      setOcupado(false);
    }
  }

  async function subir(f: File) {
    setOcupado(true);
    setMsg(null);
    setRevision(null);
    try {
      const fd = new FormData();
      fd.set("archivo", f);
      const r = await pedir<{ formato: string; revision: Revision; muestra: string | null }>(`/api/plantillas/${slug}/portada-propia`, { method: "POST", body: fd });
      setRevision(r);
      if (r.revision.ok) {
        await recargar();
        alCambiar?.();
      }
    } catch (e) {
      setMsg({ tipo: "error", t: e instanceof Error ? e.message : String(e) });
    } finally {
      setOcupado(false);
    }
  }

  async function quitar(formato: string) {
    setOcupado(true);
    try {
      await pedir(`/api/plantillas/${slug}/portada-propia?formato=${encodeURIComponent(formato)}`, { method: "DELETE" });
      setRevision(null);
      await recargar();
      alCambiar?.();
    } catch (e) {
      setMsg({ tipo: "error", t: e instanceof Error ? e.message : String(e) });
    } finally {
      setOcupado(false);
    }
  }

  if (errorCarga && !d) return <Aviso tipo="error">{errorCarga}</Aviso>;
  if (!d) return <p className="text-sm text-tenue">{t("preparando")}</p>;
  if (!d.herramienta || !d.muestras) {
    return <Aviso tipo="alerta">{t.rich("hacePalta", { enlace: (c) => <a className="underline" href={ruta("/sistema")}>{c}</a> })}</Aviso>;
  }
  const pct = Math.round((intensidad ?? d.color.intensidad) * 100);

  const { muestras } = d;
  const opcionesPortada = function () {
    return (
      <section className="space-y-3" aria-labelledby={`portada-${slug}`}>
        <div>
          <h3 id={`portada-${slug}`} className="font-medium">{t("portadaTitulo")}</h3>
          <p className="text-sm text-tenue">{t("portadaAyuda")}</p>
        </div>
        <div className="grid gap-2 sm:grid-cols-3" role="radiogroup" aria-label={t("disenoEtiqueta")}>
          {muestras.estilos.map((s) => {
            const sel = s.id === d.estilo;
            return (
              <button key={s.id} type="button" role="radio" aria-checked={sel} disabled={ocupado}
                onClick={() => !sel && void guardar({ estilo: s.id }, t("disenoGuardado", { nombre: fr(s.nombre) }))}
                className={`overflow-hidden rounded border-2 text-left text-sm ${sel ? "border-sky-400" : "border-transparent hover:border-borde"}`}>
                {/* eslint-disable-next-line @next/next/no-img-element -- muestra local */}
                <img src={archivo(s.imagen)} alt="" className="aspect-video w-full object-cover" loading="lazy" />
                <span className="block px-2 pt-1 font-medium">{sel ? "✓ " : ""}{fr(s.nombre)}</span>
                <span className="block px-2 pb-1 text-xs text-tenue">{fr(s.descripcion)}</span>
              </button>
            );
          })}
        </div>

        <div className="space-y-2 rounded border border-borde p-3">
          <p className="text-sm font-medium">{t("propio")}</p>
          {Object.entries(d.propios).map(([f, ruta]) => ruta && (
            <div key={f} className="flex flex-wrap items-center gap-2 text-sm">
              <span><span aria-hidden className="text-emerald-400">✓</span> {t("propioPara", { forma: nombreFormato(f) })}</span>
              <button type="button" className="boton" disabled={ocupado} onClick={() => void quitar(f)}>{t("quitar")}</button>
            </div>
          ))}
          <label className="boton inline-block cursor-pointer">
            {ocupado ? t("revisando") : t("subir")}
            <input type="file" accept=".psd,.psb,.pcraft" className="sr-only" disabled={ocupado} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void subir(f); }} />
          </label>
          <details className="text-sm text-tenue">
            <summary className="cursor-pointer">{t("comoPreparo")}</summary>
            <ol className="mt-2 list-decimal space-y-1 pl-5">
              <li>{t("paso1")}</li>
              <li>{t.rich("paso2", { code: (c) => <code>{c}</code> })}</li>
              <li>{t("paso3")}</li>
            </ol>
          </details>
          {revision && (
            <div className="space-y-2 text-sm">
              {revision.revision.problemas.map((p) => <p key={p} className="text-red-300">✗ {fr(p)}</p>)}
              {revision.revision.encontradas.length > 0 && <p className="text-emerald-300">{t("encontramos", { lista: revision.revision.encontradas.map((x) => fr(x)).join(", ") })}</p>}
              {revision.revision.ok && revision.revision.faltan.length > 0 && <p className="text-tenue">{t("sin", { lista: revision.revision.faltan.map((x) => fr(x)).join(", ") })}</p>}
              {revision.revision.ok && <p>{t("quedoGuardado", { forma: nombreFormato(revision.formato) })}</p>}
              {/* eslint-disable-next-line @next/next/no-img-element -- muestra local */}
              {revision.muestra && <img src={archivo(revision.muestra)} alt={t("muestraAlt")} className="max-h-72 rounded" />}
            </div>
          )}
        </div>
      </section>
    );
  };

  return (
    <div className="space-y-6">
      <section className="space-y-3" aria-labelledby={`color-${slug}`}>
        <div>
          <h3 id={`color-${slug}`} className="font-medium">{t("colorTitulo")}</h3>
          <p className="text-sm text-tenue">{t("colorAyuda")}</p>
        </div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5" role="radiogroup" aria-label={t("lookEtiqueta")}>
          {d.muestras.looks.map((l) => {
            const sel = l.id === d.color.look;
            return (
              <button key={l.id} type="button" role="radio" aria-checked={sel} disabled={ocupado} title={fr(l.descripcion)}
                onClick={() => !sel && void guardar({ color: { look: l.id } }, t("lookGuardado", { nombre: fr(l.nombre) }))}
                className={`overflow-hidden rounded border-2 text-left text-sm ${sel ? "border-sky-400" : "border-transparent hover:border-borde"}`}>
                {/* eslint-disable-next-line @next/next/no-img-element -- muestra local */}
                <img src={archivo(l.imagen)} alt="" className="aspect-video w-full object-cover" loading="lazy" />
                <span className="block px-2 py-1 font-medium">{sel ? "✓ " : ""}{fr(l.nombre)}</span>
              </button>
            );
          })}
        </div>
        {d.color.look !== "ninguno" && (
          <label className="flex flex-wrap items-center gap-3 text-sm">
            {t("cuantoSeNota")} <strong className="tabular-nums">{pct} %</strong>
            {/* Sin `disabled` mientras guarda: con el teclado perdería el foco en cada paso. Guarda al soltar. */}
            <input type="range" min={10} max={100} step={10} value={pct} aria-busy={ocupado} className="w-48"
              onChange={(e) => setIntensidad(Number(e.target.value) / 100)}
              onPointerUp={(e) => void guardar({ color: { intensidad: Number((e.target as HTMLInputElement).value) / 100 } }, t("intensidadGuardada"))}
              onKeyUp={(e) => { if (["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End", "PageUp", "PageDown"].includes(e.key)) void guardar({ color: { intensidad: Number((e.target as HTMLInputElement).value) / 100 } }, t("intensidadGuardada")); }} />
          </label>
        )}
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" className="mt-1" checked={d.color.mejora} disabled={ocupado}
            onChange={(e) => void guardar({ color: { mejora: e.target.checked } }, e.target.checked ? t("mejoraOn") : t("mejoraOff"))} />
          <span>
            <strong>{t("mejorar")}</strong>
            <span className="block text-tenue">{t("mejorarAyuda")}</span>
          </span>
        </label>
      </section>

      {opcionesPortada()}
      {msg && <Aviso tipo={msg.tipo}>{msg.t}</Aviso>}
    </div>
  );
}
