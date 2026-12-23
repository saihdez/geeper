"use client";
/**
 * «Mis modelos 3D»: verlos girando, subir uno, descargarlos y abrirlos en Blender para cambiarlos. El elegido
 * vive en la dirección («?m=<token>»), así la Biblioteca puede llevar directo a uno.
 */
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { useRef, useState } from "react";
import type { Modelo3d } from "@/servicios/modelos3d";
import { Aviso, pedir, useSondeo } from "./comun";
import { CabeceraEstudio, urlImagen } from "./estudio-comun";
import { AccionesModelo3d } from "./modelo-3d-acciones";
import { Visor3d, type VistaModelo } from "./visor3d";

const vistaDe = (m: Modelo3d): VistaModelo => (m.motor === "MoGe 2 360°" ? "adentro" : m.motor === "MoGe 2" ? "lugar" : "objeto");

export function Modelos3d() {
  const t = useTranslations("media.modelos3d");
  const idioma = useLocale();
  const router = useRouter();
  const pedido = useSearchParams().get("m");
  const { datos, error, recargar } = useSondeo<{ modelos: Modelo3d[] }>("/api/modelos-3d", 30_000, undefined, { recordar: true });
  const [subiendo, setSubiendo] = useState(false);
  const [fallo, setFallo] = useState<string | null>(null);
  const entrada = useRef<HTMLInputElement>(null);
  const modelos = datos?.modelos ?? [];
  const elegido = modelos.find((m) => m.token === pedido) ?? modelos[0];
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
        <div className="space-y-3 rounded-[var(--radius-tarjeta)] border border-white/[.06] bg-panel p-4">
          <Visor3d key={elegido.token} src={urlImagen(elegido.token)} nombre={elegido.nombre} foto={elegido.miniatura ? urlImagen(elegido.token, true) : undefined} vista={vistaDe(elegido)} className="h-[min(60svh,34rem)]" />
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <h2 className="font-medium [overflow-wrap:anywhere]">{elegido.nombre}</h2>
              <p className="text-xs text-tenue">{t("ficha", { mb: (elegido.bytes / 1e6).toLocaleString(idioma, { maximumFractionDigits: 1 }), fecha: new Date(elegido.creado).toLocaleDateString(idioma, { day: "numeric", month: "short" }) })}</p>
            </div>
            <AccionesModelo3d key={elegido.token} token={elegido.token} />
          </div>
          <p className="text-xs text-tenue">{t("editarExplica")}</p>
        </div>
      )}
      {datos && modelos.length === 0 && <p className="text-sm text-tenue">{t("vacio")}</p>}
      {modelos.length > 1 && (
        <ul className="rejilla-mini gap-2" aria-label={t("titulo")}>
          {modelos.map((m) => (
            <li key={m.token}>
              <button type="button" onClick={() => elegir(m.token)} aria-pressed={m.token === elegido?.token} title={m.nombre}
                className={`block w-full overflow-hidden rounded-[10px] border bg-fondo text-left ${m.token === elegido?.token ? "border-sky-400 ring-2 ring-sky-400" : "border-borde hover:border-white/40"}`}>
                <span className="grid aspect-square place-items-center">
                  {/* eslint-disable-next-line @next/next/no-img-element -- miniatura local */}
                  {m.miniatura ? <img src={urlImagen(m.token, true)} alt="" loading="lazy" className="size-full object-cover" /> : <span className="text-3xl" aria-hidden="true">🧊</span>}
                </span>
                <span className="block truncate px-2 py-1 text-xs">{m.nombre}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
