"use client";
import { Vacio } from "./vacio";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { nombresEnlace, normalizarUrlPublica, type Invitacion } from "@/lib/invitaciones/esquema";
import { useDeNegocio } from "./de-negocio";
import { Aviso, pedir, useSondeo } from "./comun";
import { FormInvitacion } from "./form-invitacion";
import { FormularioDeInvitacion, FormulariosPendientes } from "./invitacion-formularios";
import { MusicaVistaPrevia } from "./musica-vista-previa";
import { PanelNetlify } from "./invitacion-netlify";
import { PanelAvnac } from "./invitacion-avnac";
import { Secciones, useAngosta, usePaginado } from "./ventanas";
import { PanelEfecto, PanelFondo, PanelFoto, PanelQr } from "./invitacion-imagenes";

interface Resumen {
  slug: string;
  nombres: string;
  tipo: string;
  fecha: string;
  plantilla: string;
  colores: { fondo: string; sello: string };
  tema?: string;
  publicada: boolean;
  negocioId?: string | null;
}

const archivo = (slug: string, nombre: string, v?: string) => `/api/invitaciones/${slug}/archivo/${nombre}${v ? `?v=${encodeURIComponent(v)}` : ""}`;

export function PaginaInvitaciones() {
  const t = useTranslations("invitaciones.lista");
  const { datos, error, recargar } = useSondeo<{ invitaciones: Resumen[] }>("/api/invitaciones", 30_000, undefined, { recordar: true });
  const { visibles, barra, vacio } = useDeNegocio(datos?.invitaciones);
  const { pagina, botones } = usePaginado(visibles ?? [], [10, 6], "", undefined, "geeper:por-ventana:invitaciones");
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="titulo-pagina">{t("titulo")}</h1>
        {datos?.invitaciones.length !== 0 && <Link href="/invitaciones/nueva" className="boton boton-primario">{t("crear")}</Link>}
      </div>
      <p className="text-sm text-tenue">
        {t("intro")}
      </p>
      <FormulariosPendientes alLlegar={() => void recargar()} />
      {error && <Aviso tipo="error">{error}</Aviso>}
      {datos && !datos.invitaciones.length && (
        <Vacio dibujo="riffle" texto={t("vacio")} accion={{ texto: t("crearPrimera"), href: "/invitaciones/nueva" }} ejemplo={t("vacioEjemplo")} />
      )}
      {barra}
      {vacio}
      <ul className="grid gap-3 sm:grid-cols-2">
        {pagina.map((i) => {
          const c = i.colores;
          return (
            <li key={i.slug}>
              <Link href={`/invitaciones/${i.slug}`} className="tarjeta flex items-center gap-3 p-3 hover:bg-white/5">
                <span className="h-12 w-12 shrink-0 rounded-full" style={{ background: `radial-gradient(circle at 35% 30%, ${c.sello}, ${c.fondo})` }} aria-hidden />
                <span className="min-w-0">
                  <span className="block truncate font-medium">{i.nombres}</span>
                  <span className="block text-xs text-tenue">{i.tipo}{i.tema ? ` · ${i.tema}` : ""} · {i.fecha} · {i.publicada ? t("publicada") : t("sinPublicar")}</span>
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
      {botones}
    </div>
  );
}

export function VistaInvitacion({ slug }: { slug: string }) {
  const t = useTranslations("invitaciones.vista");
  const router = useRouter();
  const params = useSearchParams();
  const avisosIniciales = (() => {
    try {
      return JSON.parse(params.get("avisos") ?? "[]") as string[];
    } catch {
      return [];
    }
  })();
  const { datos, error, recargar } = useSondeo<{ invitacion: Invitacion }>(`/api/invitaciones/${slug}`, 60_000);
  const [url, setUrl] = useState<string | null>(null);
  const [avisos, setAvisos] = useState<string[]>(avisosIniciales);
  const [ocupado, setOcupado] = useState(false);
  const [falla, setFalla] = useState<string | null>(null);
  const [resubir, setResubir] = useState(false);
  const angosta = useAngosta();
  const inv = datos?.invitacion;
  if (error) return <Aviso tipo="error">{error}</Aviso>;
  if (!inv) return <p className="text-sm text-tenue">{t("cargando")}</p>;
  const v = inv.actualizada;
  const urlActual = url ?? inv.urlPublica ?? "";
  const urlCorregida = inv.urlPublica ? normalizarUrlPublica(inv.urlPublica) : "";

  async function guardarUrl(nueva: string | null) {
    setOcupado(true);
    setFalla(null);
    try {
      const r = await pedir<{ avisos: string[] }>(`/api/invitaciones/${slug}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ urlPublica: nueva }) });
      setAvisos(r.avisos);
      setResubir(!!nueva);
      setUrl(null);
      await recargar();
    } catch (e) {
      setFalla(e instanceof Error ? e.message : String(e));
    } finally {
      setOcupado(false);
    }
  }

  async function borrar() {
    if (!confirm(t("confirmarBorrar"))) return;
    await pedir(`/api/invitaciones/${slug}`, { method: "DELETE" });
    router.push("/invitaciones");
  }

  // En la PC va siempre al lado; en el teléfono, en su propia sección.
  const vista = (
    <div className="mx-auto lg:sticky lg:top-20 lg:self-start">
      <div className="mx-auto h-[clamp(26rem,calc(100dvh_-_20.5rem),50rem)] w-[410px] max-w-full rounded-3xl border-4 border-neutral-800 bg-black shadow-2xl lg:h-[clamp(560px,calc(100dvh_-_9rem),800px)] lg:rounded-[2.6rem] lg:border-[10px]">
        <iframe title={t("tituloVista", { nombres: inv.nombres })} src={archivo(slug, "index.html", v)} className="h-full w-full rounded-[1.25rem] bg-white lg:rounded-[2rem]"
          sandbox="allow-scripts allow-popups allow-popups-to-escape-sandbox allow-forms allow-downloads" />
      </div>
      <p className="mt-2 text-center text-xs text-tenue">{t("asiSeVe")}</p>
      <MusicaVistaPrevia />
    </div>
  );

  /** Sin conectar Netlify: los pasos y la dirección que quedó. */
  const publicarAMano = () => (
    <details className="rounded-lg border border-white/10 p-3 text-sm">
    <summary className="cursor-pointer font-medium">{t("aMano")}</summary>
    <div className="mt-2 space-y-3">
    <ol className="list-decimal space-y-2 pl-5 text-sm">
      <li>{t.rich("paso1", { b: (c) => <b>{c}</b> })}</li>
      <li>{t.rich("paso2", { enlace: (c) => <a className="underline" href="https://app.netlify.com/drop" target="_blank" rel="noopener">{c}</a>, code: (c) => <code>{c}</code> })}</li>
      <li>{t("paso3")}</li>
    </ol>
    <div className="flex flex-wrap gap-2">
      <input aria-label={t("direccionEtiqueta")} className="campo flex-1" inputMode="url" placeholder={t("direccionEjemplo")} value={urlActual} onChange={(e) => setUrl(e.target.value)} />
      <button className="boton" disabled={ocupado || !/^https:\/\/\S+\.\S+/.test(urlActual.trim()) || urlActual.trim() === inv.urlPublica} onClick={() => guardarUrl(urlActual.trim())}>
        {ocupado ? t("guardando") : t("guardarDireccion")}
      </button>
      {inv.urlPublica && <button className="boton" disabled={ocupado} onClick={() => guardarUrl(null)}>{t("quitar")}</button>}
    </div>
    {falla && <Aviso tipo="error">{falla}</Aviso>}
    {inv.urlPublica && urlCorregida !== inv.urlPublica && (
      <Aviso tipo="error">
        {t("direccionPanel")}
        <button type="button" className="boton ml-2 mt-2" disabled={ocupado} onClick={() => guardarUrl(urlCorregida)}>{t("usar", { direccion: urlCorregida })}</button>
      </Aviso>
    )}
    {!inv.netlify && <EnlacePropio inv={inv} />}
    {(resubir || (inv.urlPublica && !inv.netlify)) && (
      <Aviso tipo="info">
        {t("ultimoPaso")}
      </Aviso>
    )}
    </div>
    </details>
  );

  return (
    <div className="grid gap-8 lg:grid-cols-[auto_minmax(0,1fr)]">
      {!angosta && vista}

      <div className="min-w-0 space-y-3 lg:space-y-5">
        <div>
          <Link href="/invitaciones" className="text-xs text-tenue hover:text-white">{t("volver")}</Link>
          <h1 className="titulo-pagina">{inv.nombres}</h1>
          <p className="text-sm text-tenue">{inv.fecha} · {inv.hora} · {inv.lugar.nombre}</p>
        </div>
        {avisos.map((a) => <Aviso key={a} tipo="alerta">{a}</Aviso>)}

        <div className="flex flex-wrap gap-2">
          <a className="boton boton-primario" href={archivo(slug, "invitacion.zip", v)}>{t("descargar")}</a>
          <a className="boton" href={archivo(slug, "index.html", v)} target="_blank" rel="noopener">{t("abrirPestana")}</a>
        </div>

        <Secciones grupo="invitacion" etiqueta={t("secciones.etiqueta")} porDefecto={params.get("foto") ? "foto" : angosta ? "ver" : "ajustar"} items={[
          angosta && { id: "ver", titulo: t("secciones.ver"), contenido: vista },
          { id: "ajustar", titulo: t("secciones.ajustar"), contenido: (
            <section className="tarjeta space-y-3 p-4">
          <h2 className="font-medium max-lg:hidden">{t("ajustar")}</h2>
          <div className="flex flex-wrap gap-2">
            <Link className="boton" href={`/invitaciones/${slug}/editar`}>{t("cambiarDatos")}</Link>
            <Link className="boton" href={`/invitaciones/${slug}/a-mano`}>{t("corregirTextos")}</Link>
            <button type="button" className="boton" onClick={borrar}>{t("borrar")}</button>
          </div>
          <div className="space-y-2 border-t border-white/10 pt-3">
            <h3 className="text-sm font-medium">{t("conElCliente")}</h3>
            <FormularioDeInvitacion inv={inv} alLlegar={() => void recargar()} />
          </div>
        </section>
          ) },
          { id: "compartir", titulo: t("secciones.compartir"), contenido: (
            <section className="tarjeta space-y-3 p-4">
          <h2 className="font-medium max-lg:hidden">{t("compartir")}</h2>
          <p className="text-sm text-tenue">{t("compartirIntro")} {t("privacidad")}</p>
          <PanelNetlify inv={inv} alPublicar={(a) => { setAvisos(a); setResubir(false); void recargar(); }} />
          {publicarAMano()}
        </section>
          ) },
          !!inv.urlPublica && { id: "qr", titulo: t("secciones.qr"), contenido: (
            <section className="tarjeta p-4"><PanelQr inv={inv} alCambiar={(a) => { setAvisos(a); void recargar(); }} /></section>
          ) },
          { id: "foto", titulo: t("secciones.foto"), contenido: <PanelFoto inv={inv} inicial={params.get("foto") ?? ""} alCambiar={(a) => { setAvisos(a); void recargar(); }} /> },
          { id: "fondo", titulo: t("secciones.fondo"), contenido: <PanelFondo inv={inv} alCambiar={(a) => { setAvisos(a); void recargar(); }} /> },
          { id: "efecto", titulo: t("secciones.efecto"), contenido: <PanelEfecto inv={inv} alCambiar={(a) => { setAvisos(a); void recargar(); }} /> },
          { id: "avnac", titulo: "Avnac", contenido: <PanelAvnac slug={slug} alTraer={(a) => { setAvisos(a); void recargar(); }} /> },
        ]} />
      </div>
    </div>
  );
}

export function EditarInvitacion({ slug }: { slug: string }) {
  const t = useTranslations("invitaciones.editar");
  const { datos, error } = useSondeo<{ invitacion: Invitacion }>(`/api/invitaciones/${slug}`, 3_600_000);
  if (error) return <Aviso tipo="error">{error}</Aviso>;
  if (!datos) return <p className="text-sm text-tenue">{t("cargando")}</p>;
  return (
    <div className="space-y-3 lg:space-y-5">
      <Link href={`/invitaciones/${slug}`} className="text-xs text-tenue hover:text-white">{t("volver")}</Link>
      <h1 className="titulo-pagina">{t("titulo")}</h1>
      <FormInvitacion key={datos.invitacion.actualizada} inicial={datos.invitacion} />
    </div>
  );
}

/** Cambiar el nombre del sitio en Netlify (gratis): de «inspiring-malasada-39aaf3» a «xv-mariangel». */
function EnlacePropio({ inv }: { inv: Invitacion }) {
  const t = useTranslations("invitaciones.enlacePropio");
  const [copiado, setCopiado] = useState<string | null>(null);
  const actual = inv.urlPublica ? new URL(inv.urlPublica).hostname : null;
  const opciones = nombresEnlace(inv);
  const yaPropio = actual && opciones.some((o) => actual.startsWith(`${o}.`));
  async function copiar(n: string) {
    await navigator.clipboard.writeText(n).catch(() => {});
    setCopiado(n);
  }
  return (
    <details className="rounded-lg border border-white/10 p-3 text-sm" open={!!actual && !yaPropio}>
      <summary className="cursor-pointer font-medium">{t("titulo")}</summary>
      <div className="mt-2 space-y-2">
        <p className="text-tenue">
          {actual ? <>{t.rich("ahoraEs", { actual, code: (c) => <code>{c}</code> })} </> : null}
          {t.rich("puedesCambiar", { ejemplo: `${opciones[0]}.netlify.app`, code: (c) => <code>{c}</code> })}
        </p>
        <div className="flex flex-wrap gap-2">
          {opciones.map((o) => (
            <button key={o} type="button" className="boton" onClick={() => void copiar(o)}>{copiado === o ? t("copiado") : o}</button>
          ))}
        </div>
        <ol className="list-decimal space-y-1 pl-5">
          <li>{t.rich("paso1", { enlace: (c) => <a className="underline" href="https://app.netlify.com" target="_blank" rel="noopener">{c}</a> })}</li>
          <li>{t.rich("paso2", { b: (c) => <b>{c}</b> })}</li>
          <li>{t("paso3")}</li>
          <li>{t.rich("paso4", { direccion: `https://${opciones[0]}.netlify.app`, b: (c) => <b>{c}</b>, code: (c) => <code>{c}</code> })}</li>
        </ol>
        <p className="text-xs text-tenue">
          {t.rich("nota", { code: (c) => <code>{c}</code> })}
        </p>
      </div>
    </details>
  );
}
