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
import { Visor3d, type VistaModelo } from "./visor3d";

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
            <Visor3d src={urlImagen(x.token)} nombre={x.nombre} foto={x.miniatura ? urlImagen(x.token, true) : undefined} vista={vistaDe(x)} malla={malla} className={juntos.length > 1 ? "h-[min(45svh,28rem)]" : "h-[min(60svh,34rem)]"} />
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
  return (
    <ul className="rejilla-mini gap-2" aria-label={t("titulo")}>
      {modelos.map((m) => (
        <li key={m.token}>
          <button type="button" onClick={() => elegir(m.token)} aria-pressed={m.token === elegido} title={m.nombre}
            className={`block w-full overflow-hidden rounded-[10px] border bg-fondo text-left ${m.token === elegido ? "border-sky-400 ring-2 ring-sky-400" : "border-borde hover:border-white/40"}`}>
            <span className="grid aspect-square place-items-center">
              {/* eslint-disable-next-line @next/next/no-img-element -- miniatura local */}
              {m.miniatura ? <img src={urlImagen(m.token, true)} alt="" loading="lazy" className="size-full object-cover" /> : <span className="text-3xl" aria-hidden="true">🧊</span>}
            </span>
            <span className="block truncate px-2 py-1 text-xs">{m.nombre}</span>
          </button>
        </li>
      ))}
    </ul>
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
  const elegir = (token: string) => router.replace(`/modelos-3d?m=${token}`, { scroll: false });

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

  return (
    <section className="space-y-6">
      <CabeceraEstudio titulo={t("titulo")} texto={t("texto")} />
      <div className="flex flex-wrap gap-2">
        <Link href="/foto-a-3d" className="boton boton-primario">{t("desdeFoto")}</Link>
        <button type="button" className="boton" disabled={subiendo} onClick={() => entrada.current?.click()}>{subiendo ? t("subiendo") : t("subir")}</button>
        <input ref={entrada} type="file" accept=".glb,model/gltf-binary" className="hidden" aria-label={t("subir")} onChange={(e) => e.target.files?.[0] && void subir(e.target.files[0])} />
      </div>
      {fallo && <Aviso tipo="error">{fallo}</Aviso>}
      {error && <Aviso tipo="error">{t("noSePudoLeer", { error })}</Aviso>}
      {pedido && datos && !modelos.some((m) => m.token === pedido) && <Aviso tipo="alerta">{t("yaNoEsta")}</Aviso>}
      {elegido && (
        <div className="grid gap-4 rounded-[var(--radius-tarjeta)] border border-white/[.06] bg-panel p-4 xl:grid-cols-[minmax(0,1fr)_20rem]">
          <div className="min-w-0 space-y-3"><Elegido key={elegido.token} m={elegido} par={par} idioma={idioma} /></div>
          <div className="min-w-0 space-y-4">
            <AccionesModelo3d key={`a-${elegido.token}`} token={elegido.token} />
            {!elegido.deModelo && vistaDe(elegido) === "objeto" && (
              <VersionLiviana key={`l-${elegido.token}`} modelo={elegido.token} caras={elegido.malla?.caras ?? null} trabajo={trabajos.find((x) => x.origen[0] === elegido.token)} recargar={recargarTrabajos} />
            )}
            <p className="text-xs text-tenue">{t("editarExplica")}</p>
          </div>
        </div>
      )}
      {datos && modelos.length === 0 && <p className="text-sm text-tenue">{t("vacio")}</p>}
      {barra}
      {vacio}
      {(visibles.length > 1 || (visibles.length === 1 && visibles[0] !== elegido)) && (
        <Miniaturas modelos={visibles} elegido={elegido?.token} elegir={elegir} />
      )}
    </section>
  );
}
