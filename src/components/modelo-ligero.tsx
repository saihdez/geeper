"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { EnlaceWorkflows } from "./enlace-workflows";

export function ModeloLigero({ origen }: { origen?: string }) {
  const t = useTranslations("escenas.modeloLigero");
  const [archivo, elegir] = useState<File>();
  const [perfil, cambiar] = useState("medio");
  const [procesando, procesar] = useState(false);
  const [error, avisar] = useState("");
  const [resultado, guardar] = useState<{ url: string; cifras: string[] }>();
  useEffect(() => () => {
    if (resultado) URL.revokeObjectURL(resultado.url);
  }, [resultado]);

  function limpiar() {
    guardar(undefined);
    avisar("");
  }

  async function preparar() {
    limpiar();
    procesar(true);
    try {
      let entrada: Blob | undefined = archivo;
      if (origen) {
        const r = await fetch(origen);
        if (!r.ok) throw new Error();
        entrada = await r.blob();
      }
      if (!entrada || entrada.size > 64 * 1024 * 1024) return avisar(t("limite"));
      const r = await fetch(`/api/escenas-3d/modelo-ligero?perfil=${perfil}`, { method: "POST", body: entrada });
      if (!r.ok) return avisar(t(r.status === 409 ? "ocupado" : r.status === 422 ? "formato" : r.status === 413 ? "limite" : "error"));
      const cifras = r.headers.get("X-Triangulos")?.split(",") ?? [];
      guardar({ url: URL.createObjectURL(await r.blob()), cifras });
    } catch {
      avisar(t("error"));
    } finally {
      procesar(false);
    }
  }

  return (
    <details className={origen ? "w-full min-w-0" : "tarjeta min-w-0 p-4"}>
      <summary className="cursor-pointer font-medium">{t("titulo")}</summary>
      <div className="mt-3 space-y-3 text-sm">
        <p className="text-tenue">{t("explica")}</p>
        {!origen && <>
          <div className="flex flex-wrap gap-x-4 gap-y-2">
            <EnlaceWorkflows categoria="Imágenes" texto={t("imagen")} aparte />
            <EnlaceWorkflows categoria="3D" texto={t("crear")} aparte />
          </div>
          <label className="block">{t("archivo")}
            <input className="campo mt-1 block w-full min-w-0 text-base" type="file" accept=".glb" disabled={procesando}
              onChange={e => { elegir(e.target.files?.[0]); limpiar(); }} />
          </label>
        </>}
        <label className="block">{t("meta")}
          <select className="campo mt-1 block w-full min-w-0 text-base" value={perfil} disabled={procesando}
            onChange={e => { cambiar(e.target.value); limpiar(); }}>
            {(["ligero", "medio", "detalle"] as const).map(p => <option key={p} value={p}>{t(p)}</option>)}
          </select>
        </label>
        <p className="text-tenue">{t("conversion")}</p>
        <button type="button" className="boton boton-primario" disabled={procesando || (!archivo && !origen)}
          onClick={() => void preparar()}>{procesando ? t("espera") : t("accion")}</button>
        {error && <p role="alert">{error}</p>}
        {resultado && <div role="status" className="space-y-2">
          {resultado.cifras.length === 4 && <p>{t("cifras", { inicial: resultado.cifras[0]!, niveles: resultado.cifras.slice(1).join(" / ") })}</p>}
          <a className="boton" download="modelo.zip" href={resultado.url}>{t("descarga")}</a>
        </div>}
      </div>
    </details>
  );
}
