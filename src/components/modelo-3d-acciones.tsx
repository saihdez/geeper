"use client";
/** Lo que se hace con un modelo 3D ya creado: descargarlo (en varios formatos) o abrirlo en Blender para cambiarlo. */
import { useTranslations } from "next-intl";
import { useState } from "react";
import { FORMATOS_3D, type Formato3d } from "@/lib/foto3d-catalogo";
import { useFraseServidor } from "@/i18n/textos";
import { postJson } from "./comun";
import { urlImagen } from "./estudio-comun";

export function AccionesModelo3d({ token }: { token: string }) {
  const t = useTranslations("media.modelos3d");
  const [estado, setEstado] = useState<"" | "abriendo" | "abierto">("");
  const [motivo, setMotivo] = useState<string | null>(null);
  const frase = useFraseServidor();
  const [formato, setFormato] = useState<Formato3d>("glb");
  const [bajando, setBajando] = useState(false);
  const [fallo, setFallo] = useState<string | null>(null);

  async function abrir() {
    setEstado("abriendo");
    setFallo(null);
    try {
      setMotivo((await postJson<{ motivo?: string }>("/api/modelos-3d/abrir", { token })).motivo ?? null);
      setEstado("abierto");
    } catch (e) {
      setEstado("");
      setFallo((e as Error).message);
    }
  }

  /** Los otros formatos los prepara Blender en unos segundos: se pide aparte para poder avisar si falla. */
  async function descargar(formato: Exclude<Formato3d, "glb">) {
    setBajando(true);
    setFallo(null);
    try {
      const r = await fetch(`/api/modelos-3d/exportar?m=${token}&formato=${formato}`);
      if (!r.ok) throw new Error(((await r.json().catch(() => ({}))) as { error?: string }).error ?? t("noSeDescargo"));
      const url = URL.createObjectURL(await r.blob());
      const a = document.createElement("a");
      a.href = url;
      a.download = decodeURIComponent(/''(.+)$/.exec(r.headers.get("content-disposition") ?? "")?.[1] ?? `modelo.${formato}`);
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (e) {
      setFallo((e as Error).message);
    } finally {
      setBajando(false);
    }
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <select className="campo !w-auto max-w-full" aria-label={t("formato")} value={formato} onChange={(e) => setFormato(e.target.value as Formato3d)}>
          {FORMATOS_3D.map((f) => <option key={f} value={f}>{t(`formatos.${f}`)}</option>)}
        </select>
        {formato === "glb"
          ? <a className="boton" href={`${urlImagen(token)}?descargar`} download>{t("descargar")}</a>
          : <button type="button" className="boton" disabled={bajando} onClick={() => void descargar(formato)}>{bajando ? t("preparando") : t("descargar")}</button>}
        <button type="button" className="boton" disabled={estado === "abriendo"} onClick={() => void abrir()}>{estado === "abriendo" ? t("abriendo") : t("abrirBlender")}</button>
      </div>
      {estado === "abierto" && <p className="text-xs text-tenue" role="status">{motivo ? frase(motivo) : t("abierto")}</p>}
      {fallo && <p className="text-xs text-amber-300" role="alert">{fallo}</p>}
    </div>
  );
}
