"use client";
/**
 * «Parte de una web que te guste»: pega una dirección y el replicador de Craft Anything la mira como un
 * visitante; Geeper arma una web parecida con tus datos y la abre en el editor a mano. Y, en una web que
 * salió así, la original al lado con «¿Cuánto se parece?» (su paso «Revisar»). Va en ShadyAI → Sites y en Webs.
 */
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useId, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { ruta } from "@/lib/web";
import type { Web } from "@/lib/webs/esquema";
import { Aviso, pedir, useSondeo } from "./comun";

const mensaje = (e: unknown) => (e instanceof Error ? e.message : String(e));

export function PartirDeOtraWeb({ enlace, alOcupar }: { enlace?: string; alOcupar?: (valor: boolean) => void } = {}) {
  const t = useTranslations("shadySites.replicar");
  const idioma = useLocale();
  const router = useRouter();
  const id = useId();
  const { datos } = useSondeo<{ disponible: boolean }>("/api/webs/replicar", 600_000);
  // «?de=»: la página que se acaba de revisar en «Diagnóstico».
  const de = useSearchParams().get("de") ?? "";
  const [direccion, setUrl] = useState(de && !/^https?:/i.test(de) ? `https://${de}` : de);
  const url = enlace ?? direccion;
  const [nombre, setNombre] = useState("");
  const [propia, setPropia] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [fallo, setFallo] = useState<string | null>(null);

  const [avance, setAvance] = useState<{leidas:number; encontradas:number; omitidas:number} | null>(null);

  async function partir(e: React.FormEvent) {
    e.preventDefault();
    if (ocupado || !url.trim()) return;
    setOcupado(true);
    alOcupar?.(true);
    setFallo(null);
    try {
      setAvance(null);
      const r = await pedir<{ id?: string; tarea?: string }>("/api/webs/replicar", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ url: url.trim(), propia, idioma, enSegundoPlano: propia, ...(nombre.trim() ? { nombre: nombre.trim() } : {}) }),
      });
      while (r.tarea && !r.id) {
        await new Promise(resolve => setTimeout(resolve, 1800));
        const estado = await pedir<{id?:string; fallo?:string; leidas:number; encontradas:number; omitidas:number}>(`/api/webs/replicar?tarea=${r.tarea}`, {cache:"no-store"});
        if (estado.fallo) throw new Error(estado.fallo);
        setAvance(estado);
        r.id = estado.id;
      }
      router.push(`/webs/${r.id}/disenar`);
    } catch (err) {
      setFallo(mensaje(err));
      setOcupado(false);
      alOcupar?.(false);
    }
  }

  return (
    <form onSubmit={partir} id={enlace ? "sites-accion" : undefined} className={enlace ? "space-y-3" : "tarjeta space-y-3 p-3 sm:p-4"} aria-busy={ocupado}>
      {!enlace && <div className="space-y-1">
        <h3 className="text-sm font-medium">{t("titulo")}</h3>
        <p className="text-xs text-tenue">{t("ayuda")}</p>
      </div>}
      {datos && !datos.disponible ? (
        <Aviso tipo="info">
          {t("falta")} <Link href="/media/craft-anything" className="underline">{t("instalar")}</Link>
        </Aviso>
      ) : (
        <>
          {!enlace && <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,14rem)]">
            <div className="min-w-0 space-y-1">
              <label htmlFor={`${id}-url`} className="text-xs text-tenue">{t("direccion")}</label>
              <input id={`${id}-url`} className="campo" type="url" inputMode="url" autoComplete="url" placeholder="https://…" maxLength={2000}
                value={url} disabled={ocupado} onChange={(e) => setUrl(e.target.value)} />
            </div>
            <div className="min-w-0 space-y-1">
              <label htmlFor={`${id}-nombre`} className="text-xs text-tenue">{t("nombre")}</label>
              <input id={`${id}-nombre`} className="campo" maxLength={80} value={nombre} disabled={ocupado} onChange={(e) => setNombre(e.target.value)} />
            </div>
          </div>}
          {enlace && <details className="text-xs text-tenue">
            <summary className="cursor-pointer">{t("nombre")}</summary>
            <input aria-label={t("nombre")} className="campo mt-2" maxLength={80} value={nombre} disabled={ocupado} onChange={e=>setNombre(e.target.value)} />
          </details>}
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" className="mt-1" checked={propia} disabled={ocupado} onChange={(e) => setPropia(e.target.checked)} />
            <span>
              {t("propia")}
              {(!enlace || propia) && <span className="block text-xs text-tenue">{t("propiaAyuda")}</span>}
            </span>
          </label>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-tenue" aria-live="polite">{ocupado ? t("mirando") : t(enlace && !propia ? "soloEstilo" : "respeto")}</p>
            <button type="submit" className="boton boton-primario" disabled={ocupado || !url.trim()}>{ocupado ? t("copiando") : t(propia ? "importar" : "copiar")}</button>
          </div>
          {ocupado && propia && <div className="space-y-1 text-xs text-tenue" aria-live="polite">
            <progress className="w-full" aria-label={t("copiando")} max={avance?.encontradas || 1} value={avance?.encontradas ? avance.leidas + avance.omitidas : undefined} />
            {!!avance?.encontradas && <p>{t("avance", {leidas: avance.leidas, total: avance.encontradas, omitidas: avance.omitidas})}</p>}
          </div>}
          {fallo && <Aviso tipo="error">{fallo}</Aviso>}
        </>
      )}
    </form>
  );
}

interface Parecido { ancho: number; forma: number; detalle: number }

/** La original al lado de la tuya, y cuánto se parecen (computadora y teléfono). */
export function ReferenciaWeb({ web }: { web: Web }) {
  const t = useTranslations("shadySites.replicar");
  const [parecido, setParecido] = useState<Parecido[] | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [fallo, setFallo] = useState<string | null>(null);
  if (!web.origen) return null;
  const v = encodeURIComponent(web.actualizada);

  async function comparar() {
    setOcupado(true);
    setFallo(null);
    try {
      setParecido((await pedir<{ parecido: Parecido[] }>(`/api/webs/${web.id}/comparar`, { method: "POST" })).parecido);
    } catch (e) {
      setFallo(mensaje(e));
    } finally {
      setOcupado(false);
    }
  }

  const pct = (p: Parecido) => Math.round(((p.forma + p.detalle) / 2) * 100);
  const donde = (ancho: number) => (ancho < 600 ? t("enTelefono") : t("enComputadora"));

  return (
    <section className="tarjeta space-y-3 p-4" aria-labelledby={`origen-${web.id}`}>
      <div className="space-y-1">
        <h2 id={`origen-${web.id}`} className="font-medium">{t("origenTitulo")}</h2>
        <p className="break-all text-xs text-tenue">{web.origen.titulo || web.origen.url}</p>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <figure className="min-w-0 space-y-1">
          <figcaption className="text-xs text-tenue">{t("original")}</figcaption>
          <a href={ruta(`/api/webs/${web.id}/referencia/screenshot-1440.png`)} target="_blank" rel="noopener" className="block aspect-[16/10] overflow-hidden rounded-lg border border-borde bg-white/5">
            {/* eslint-disable-next-line @next/next/no-img-element -- foto local servida por Geeper */}
            <img src={ruta(`/api/webs/${web.id}/referencia/screenshot-1440.png`)} alt={t("originalAlt")} className="w-full object-cover object-top" loading="lazy" />
          </a>
        </figure>
        <figure className="min-w-0 space-y-1">
          <figcaption className="text-xs text-tenue">{t("tuya")}</figcaption>
          <a href={ruta(`/api/webs/${web.id}/vista?v=${v}`)} target="_blank" rel="noopener" className="relative block aspect-[16/10] overflow-hidden rounded-lg border border-borde bg-white">
            <iframe title={t("tuya")} src={ruta(`/api/webs/${web.id}/vista?v=${v}`)} tabIndex={-1} sandbox="allow-scripts" loading="lazy"
              className="pointer-events-none absolute left-0 top-0 h-[900px] w-[1440px] origin-top-left border-0" style={{ transform: "scale(var(--escala, 0.3))" }}
              ref={(el) => { if (el?.parentElement) el.style.setProperty("--escala", String(el.parentElement.clientWidth / 1440)); }} />
          </a>
        </figure>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" className="boton" disabled={ocupado} onClick={() => void comparar()}>{ocupado ? t("comparando") : t("comparar")}</button>
        {parecido && (
          <p className="text-sm" aria-live="polite">
            {parecido.length ? parecido.map((p) => t("seParece", { donde: donde(p.ancho), pct: pct(p) })).join(" · ") : t("sinComparar")}
          </p>
        )}
      </div>
      {fallo && <Aviso tipo="error">{fallo}</Aviso>}
    </section>
  );
}
