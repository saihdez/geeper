"use client";
/** Paso «Tu imagen»: logo, dos colores, letra y cómo queda. */
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { hacerLegible } from "@/lib/colores-marca";
import { cssFuentesPantalla } from "@/lib/fuentes-css";
import { propuestasLogo } from "@/lib/logo-iniciales";
import type { Imagen } from "@/lib/memoria";
import type { Negocio } from "@/lib/negocios";
import { cambiarNegociosCliente, guardarPerfilCliente } from "@/lib/perfil-cliente";
import { PRESETS } from "@/lib/presets";
import { Aviso, archivo, pedir } from "./comun";
import { MarcaDeWeb } from "./editor-plantilla";
import { useMemoria } from "./use-memoria";

interface LogoSubido { ruta: string; roles: { acento1?: string; acento2?: string } | null; avisos: string[] }

export function PasoImagen({ negocio }: { negocio: Negocio }) {
  const t = useTranslations("ajustes.pasoImagen");
  const { datos, cambiar } = useMemoria();
  const [error, setError] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [principal, setPrincipal] = useState(negocio.colores?.principal ?? PRESETS[negocio.preset].color);
  const [secundario, setSecundario] = useState(negocio.colores?.secundario ?? "");
  const [propuestos, setPropuestos] = useState(false);
  const imagen = datos?.memoria.imagen ?? {};
  const familias = datos?.familias ?? [];

  async function correr(f: () => Promise<unknown>) {
    setOcupado(true);
    setError(null);
    try {
      await f();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setOcupado(false);
    }
  }
  const guardarColores = (a: string, b: string) => correr(() => guardarPerfilCliente({ colores: { principal: a, secundario: b || undefined } }));
  const guardarLetra = (i: Imagen) => correr(() => cambiar(negocio.id, { accion: "imagen", imagen: i }));

  async function subir(f: File) {
    const form = new FormData();
    form.set("archivo", f);
    const r = await pedir<LogoSubido>("/api/negocios/logo", { method: "POST", body: form });
    await guardarPerfilCliente({ logo: r.ruta });
    // Los colores del logo se proponen; no se guardan hasta que los acepte.
    if (r.roles?.acento1) {
      setPrincipal(r.roles.acento1);
      setSecundario(r.roles.acento2 ?? "");
      setPropuestos(true);
    }
  }

  const colores = hacerLegible({ tinta: "#f8fafc", activa: "#7dd3fc", acento1: principal, acento2: secundario || "#94a3b8", fondoPastilla: "rgba(15, 23, 42, 0.66)", fondoCierre: "rgba(15, 23, 42, 0.86)" });
  const { css } = cssFuentesPantalla([imagen.titulos ?? "Inter", imagen.texto ?? "Inter"]);
  const logo = negocio.logo ? archivo(negocio.logo) : null;
  const selector = (campo: "titulos" | "texto", etiqueta: string) => (
    <label className="block text-sm">
      <span className="etiqueta">{etiqueta}</span>
      <select className="campo" value={imagen[campo] ?? ""} disabled={ocupado} onChange={(e) => void guardarLetra({ ...imagen, [campo]: e.target.value || undefined })}>
        <option value="">{t("deSiempre")}</option>
        {familias.map((f) => <option key={f} value={f}>{f}</option>)}
      </select>
    </label>
  );

  function selectorLogo() {
    return (
      <div className="space-y-2">
        <label className="block text-sm">
          <span className="etiqueta">{t("logo")}</span>
          <input type="file" className="campo" accept=".png,.jpg,.jpeg,.webp,.svg,.ai,.pdf,.eps" disabled={ocupado}
            onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void correr(() => subir(f)); }} />
        </label>
        {negocio.logo ? (
          <button type="button" className="text-sm text-tenue underline" disabled={ocupado} onClick={() => void correr(() => cambiarNegociosCliente({ accion: "guardar", id: negocio.id, datos: { ...negocio, logo: undefined } }))}>{t("quitarLogo")}</button>
        ) : (
          <div>
            <p className="text-sm text-tenue">{t("noTienes")}</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {propuestasLogo(negocio.nombre, principal, secundario || undefined).map((p) => (
                <button key={p.id} type="button" className="opcion-tarjeta p-2" disabled={ocupado} aria-label={t("usarPropuesta", { nombre: p.nombre })}
                  onClick={() => void correr(() => subir(new File([p.svg], "logo.svg", { type: "image/svg+xml" })))}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(p.svg)}`} alt="" className="h-20 w-20" />
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    );
  }

  function coloresMarca() {
    return (
      <div className="flex flex-wrap items-end gap-3">
        <label className="text-sm"><span className="etiqueta">{t("colorPrincipal")}</span>
          <input type="color" className="h-9 w-14 rounded border border-borde bg-transparent" value={principal} onChange={(e) => { setPrincipal(e.target.value); setPropuestos(true); }} />
        </label>
        <label className="text-sm"><span className="etiqueta">{t("segundoColor")}{secundario ? "" : t("opcional")}</span>
          <input type="color" className="h-9 w-14 rounded border border-borde bg-transparent" value={secundario || "#94a3b8"} onChange={(e) => { setSecundario(e.target.value); setPropuestos(true); }} />
        </label>
        <button type="button" className="boton boton-primario" disabled={ocupado || (!propuestos && !!negocio.colores)} onClick={() => void guardarColores(principal, secundario).then(() => setPropuestos(false))}>{t("guardarColores")}</button>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {selectorLogo()}

      {coloresMarca()}

      <div className="grid gap-3 sm:grid-cols-2">
        {selector("titulos", t("letraTitulos"))}
        {selector("texto", t("letraTexto"))}
      </div>

      <details className="rounded-lg border border-borde p-3">
        <summary className="cursor-pointer text-sm">{t("traerWeb")}</summary>
        <div className="mt-2">
          <MarcaDeWeb textoUsar={t("usarWeb")} alUsar={(r) => void correr(async () => {
            const { roles, tipografia } = r.lectura.marca;
            await guardarPerfilCliente({
              ...(r.logo ? { logo: r.logo.ruta } : {}),
              ...(roles.acento1 ? { colores: { principal: roles.acento1, secundario: roles.acento2 ?? undefined } } : {}),
            });
            if (roles.acento1) { setPrincipal(roles.acento1); setSecundario(roles.acento2 ?? ""); }
            const local = (f: string) => (familias.includes(f) ? f : undefined);
            await cambiar(negocio.id, { accion: "imagen", imagen: { titulos: local(tipografia.titulos.fuente), texto: local(tipografia.texto.fuente) } });
          })} />
        </div>
      </details>

      <div className="space-y-2">
        <p className="etiqueta">{t("asiSeVe")}</p>
        <style dangerouslySetInnerHTML={{ __html: css }} />
        <div className="max-w-xs space-y-3 rounded-lg border border-borde p-5 text-center" style={{ background: colores.fondoCierre, color: colores.tinta }}>
          {logo ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={logo} alt={t("tuLogo")} className="mx-auto h-20 max-w-48 object-contain" />
          ) : null}
          <p className="break-words text-2xl font-bold" style={{ fontFamily: `"${imagen.titulos ?? "Inter"}", sans-serif`, color: colores.acento1 }}>{negocio.nombre}</p>
          <p className="text-sm" style={{ fontFamily: `"${imagen.texto ?? "Inter"}", sans-serif` }}>{t("asiTermina")}</p>
          <span className="inline-block rounded-full px-4 py-1.5 text-sm font-semibold" style={{ border: `2px solid ${colores.acento1}`, fontFamily: `"${imagen.texto ?? "Inter"}", sans-serif` }}>{t("escribenos")}</span>
        </div>
      </div>
      {negocio.nombre !== "Mi negocio" && datos?.estilo && <Link href={`/plantillas?estilo=${encodeURIComponent(datos.estilo)}`} className="text-sm text-cyan-300 underline">{t("ajustarMas")}</Link>}
      {error && <Aviso tipo="error">{error}</Aviso>}
    </div>
  );
}
