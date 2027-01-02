"use client";
/**
 * «Mis modelos 3D»: verlos girando, subir uno, descargarlos y abrirlos en Blender para cambiarlos. El elegido
 * vive en la dirección («?m=<token>»), así la Biblioteca puede llevar directo a uno.
 */
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import type { Modelo3d } from "@/servicios/modelos3d";
import { Aviso, pedir, useSondeo } from "./comun";
import { useDeNegocio } from "./de-negocio";
import { CabeceraEstudio, urlImagen, useEstudio } from "./estudio-comun";
import { AccionesModelo3d } from "./modelo-3d-acciones";
import { VersionLiviana } from "./modelo-3d-liviano";
import { mostrarLugar, Secciones, useAngosta, usePaginado } from "./ventanas";
import { Visor3d, type VistaModelo } from "./visor3d";
import { Icono } from "./iconos-secciones";

const vistaDe = (m: Modelo3d): VistaModelo => (m.motor === "MoGe 2 360°" ? "adentro" : m.motor === "MoGe 2" ? "lugar" : "objeto");

/** El modelo elegido: girarlo, ver sus triángulos y, si tiene versión liviana, los dos lado a lado. */
function Elegido({ m, par, idioma }: { m: Modelo3d; par: Modelo3d | undefined; idioma: string }) {
  const t = useTranslations("media.modelos3d");
  const [malla, setMalla] = useState(false);
  const [comparar, setComparar] = useState(false);
  const juntos = comparar && par ? [m, par] : [m];
  const n = (x: number) => x.toLocaleString(idioma);
  return (
    <>
      <div className={`grid gap-3 ${juntos.length > 1 ? "sm:grid-cols-2" : ""}`}>
        {juntos.map((x) => (
          <div key={x.token} className="min-w-0 space-y-2">
            <Visor3d src={urlImagen(x.token)} nombre={x.nombre} foto={x.miniatura ? urlImagen(x.token, true) : undefined} vista={vistaDe(x)} malla={malla} className={juntos.length > 1 ? "h-[min(31svh,28rem)]" : "h-[min(31svh,34rem)] lg:h-[min(44svh,34rem)]"} />
            <h2 className="font-medium [overflow-wrap:anywhere]">{x.nombre}</h2>
            <p className="text-xs tabular-nums text-tenue">
              {x.malla && `${t("malla", { caras: n(x.malla.caras), vertices: n(x.malla.vertices) })} · `}
              {t("ficha", { mb: (x.bytes / 1e6).toLocaleString(idioma, { maximumFractionDigits: 1 }), fecha: new Date(x.creado).toLocaleDateString(idioma, { day: "numeric", month: "short" }) })}
            </p>
          </div>
        ))}
      </div>
      <div className="flex flex-wrap gap-2">
        <button type="button" className="boton" aria-pressed={malla} onClick={() => setMalla(!malla)}>{malla ? t("verColores") : t("verMalla")}</button>
        {par && <button type="button" className="boton" aria-pressed={comparar} onClick={() => setComparar(!comparar)}>{comparar ? t("verUno") : t(m.deModelo ? "compararOriginal" : "compararLiviano")}</button>}
      </div>
    </>
  );
}

function Miniaturas({ modelos, elegido, elegir }: { modelos: Modelo3d[]; elegido: string | undefined; elegir: (token: string) => void }) {
  const t = useTranslations("media.modelos3d");
  const { pagina, botones } = usePaginado(modelos, [18, 9], "", undefined, "geeper:por-ventana:modelos-3d");
  return (
    <>
    <ul className="rejilla-mini gap-2" aria-label={t("titulo")}>
      {pagina.map((m) => (
        <li key={m.token}>
          <button type="button" onClick={() => elegir(m.token)} aria-pressed={m.token === elegido} title={m.nombre}
            className={`block w-full overflow-hidden rounded-[10px] border bg-fondo text-left ${m.token === elegido ? "border-sky-400 ring-2 ring-sky-400" : "border-borde hover:border-white/40"}`}>
            <span className="grid aspect-square place-items-center">
              {/* eslint-disable-next-line @next/next/no-img-element -- miniatura local */}
              {m.miniatura ? <img src={urlImagen(m.token, true)} alt="" loading="lazy" className="size-full object-cover" /> : <Icono ruta="/escenas-3d" className="size-8 text-tenue" />}
            </span>
            <span className="block truncate px-2 py-1 text-xs">{m.nombre}</span>
          </button>
        </li>
      ))}
    </ul>
    {botones}
    </>
  );
}

export function Modelos3d() {
  const t = useTranslations("media.modelos3d");
  const idioma = useLocale();
  const router = useRouter();
  const pedido = useSearchParams().get("m");
  const { datos, error, recargar } = useSondeo<{ modelos: (Modelo3d & { negocioId?: string | null })[] }>("/api/modelos-3d", 30_000, undefined, { recordar: true });
  const [subiendo, setSubiendo] = useState(false);
  const [fallo, setFallo] = useState<string | null>(null);
  const entrada = useRef<HTMLInputElement>(null);
  const modelos = datos?.modelos ?? [];
  const { visibles = [], barra, vacio } = useDeNegocio(datos?.modelos);
  const elegido = modelos.find((m) => m.token === pedido) ?? visibles[0];
  // El original de una versión liviana, o la versión liviana más nueva de un original.
  const par = elegido && modelos.find((m) => (elegido.deModelo ? m.token === elegido.deModelo : m.deModelo === elegido.token));
  const { datos: estudio, recargar: recargarTrabajos } = useEstudio("liviano");
  const trabajos = estudio?.trabajos ?? [];
  const hechos = trabajos.filter((x) => x.estado === "hecho").length;
  useEffect(() => {
    if (hechos) void recargar();
  }, [hechos, recargar]);
  const angosta = useAngosta();
  const elegir = (token: string) => {
    router.replace(`/modelos-3d?m=${token}`, { scroll: false });
    mostrarLugar("#modelos3d-modelo");
  };

  async function subir(archivo: File) {
    setSubiendo(true);
    setFallo(null);
    try {
      const { modelo } = await pedir<{ modelo: Modelo3d }>(`/api/modelos-3d?nombre=${encodeURIComponent(archivo.name)}`, { method: "POST", headers: { "content-type": "model/gltf-binary" }, body: archivo });
      await recargar();
      elegir(modelo.token);
    } catch (e) {
      setFallo((e as Error).message);
    } finally {
      setSubiendo(false);
      if (entrada.current) entrada.current.value = "";
    }
  }

  const hayLista = visibles.length > 1 || (visibles.length === 1 && visibles[0] !== elegido);
  const ficha = elegido && (
    <div className="grid gap-4 rounded-[var(--radius-tarjeta)] border border-white/[.06] bg-panel p-4 max-lg:p-3 xl:grid-cols-[minmax(0,1fr)_20rem]">
      <div className="min-w-0 space-y-3"><Elegido key={elegido.token} m={elegido} par={par} idioma={idioma} /></div>
      <div className="min-w-0 space-y-4 max-lg:space-y-3">
        <AccionesModelo3d key={`a-${elegido.token}`} token={elegido.token} />
        {/* En el teléfono, lo secundario va plegado. */}
        <details key={String(angosta)} open={!angosta}>
          <summary className="cursor-pointer text-sm font-medium lg:hidden">{t("mas")}</summary>
          <div className="space-y-4 max-lg:mt-3">
            {!elegido.deModelo && vistaDe(elegido) === "objeto" && (
              <VersionLiviana key={`l-${elegido.token}`} modelo={elegido.token} caras={elegido.malla?.caras ?? null} trabajo={trabajos.find((x) => x.origen[0] === elegido.token)} recargar={recargarTrabajos} />
            )}
            <p className="text-xs text-tenue">{t("editarExplica")}</p>
          </div>
        </details>
      </div>
    </div>
  );

  function avisos() {
    return (
      <>
        {fallo && <Aviso tipo="error">{fallo}</Aviso>}
        {error && <Aviso tipo="error">{t("noSePudoLeer", { error })}</Aviso>}
        {pedido && datos && !modelos.some((m) => m.token === pedido) && <Aviso tipo="alerta">{t("yaNoEsta")}</Aviso>}
        {datos && modelos.length === 0 && <p className="text-sm text-tenue">{t("vacio")}</p>}
      </>
    );
  }

  return (
    <section className="space-y-3 lg:space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <CabeceraEstudio titulo={t("titulo")} texto={t("texto")} />
        <div className="flex flex-wrap gap-2">
          <Link href="/foto-a-3d" className="boton boton-primario">{t("desdeFoto")}</Link>
          <button type="button" className="boton" disabled={subiendo} onClick={() => entrada.current?.click()}>{subiendo ? t("subiendo") : t("subir")}</button>
          <input ref={entrada} type="file" accept=".glb,model/gltf-binary" className="hidden" aria-label={t("subir")} onChange={(e) => e.target.files?.[0] && void subir(e.target.files[0])} />
        </div>
      </div>
      {avisos()}
      {/* La lista trae el filtro por marca: sin nada de la marca, igual tiene que verse. */}
      <Secciones grupo="modelos3d" etiqueta={t("titulo")} items={[
        elegido && { id: "modelo", titulo: t("pestanaModelo"), contenido: ficha },
        (hayLista || !!barra || !!vacio) && { id: "todos", titulo: t("pestanaTodos"), contenido: (
          <div className="space-y-3">
            {barra}
            {vacio}
            {hayLista && <Miniaturas modelos={visibles} elegido={elegido?.token} elegir={elegir} />}
          </div>
        ) },
      ]} />
    </section>
  );
}
