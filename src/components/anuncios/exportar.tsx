"use client";
import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { Aviso } from "../comun";
import type { Ctx } from "./campana";
import { useAngosta } from "../ventanas";
import { ruta } from "@/lib/web";

export function PestanaExportar({ ctx, guardar }: { ctx: Ctx; guardar: () => Promise<void> }) {
  const t = useTranslations("anuncios.exportar");
  const angosta = useAngosta();
  const [md, setMd] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copiado, setCopiado] = useState(false);

  useEffect(() => {
    let vivo = true;
    (async () => {
      try {
        await guardar();
        const r = await fetch(`/api/anuncios/${ctx.id}/exportar?formato=md`);
        if (!r.ok) throw new Error(t("errorHttp", { n: r.status }));
        const texto = await r.text();
        if (vivo) setMd(texto);
      } catch (e) {
        if (vivo) setError(e instanceof Error ? e.message : String(e));
      }
    })();
    return () => {
      vivo = false;
    };
    // Se arma una vez al abrir la pestaña, con lo último guardado.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ctx.id]);

  async function copiar() {
    if (!md) return;
    await navigator.clipboard.writeText(md);
    setCopiado(true);
    setTimeout(() => setCopiado(false), 1500);
  }

  return (
    <div className="space-y-4">
      <div className="tarjeta flex flex-wrap items-center justify-between gap-3 p-3 lg:p-4">
        <div className="">
          <h3 className="font-semibold">{t("titulo")}</h3>
          <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm text-slate-300">
            <li>{t("paso1")}</li>
            <li>{t("paso2")}</li>
            <li>{t("paso3")}</li>
            <li>{t("paso4")}</li>
          </ol>
          <details className="mt-2 text-xs text-tenue">
            <summary className="cursor-pointer">{t("notas")}</summary>
            <p className="mt-1">{t("notaArchivos")}</p>
            <p className="mt-1">{t("notaCliente")}</p>
          </details>
        </div>
        <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
          <button className="boton" onClick={() => void copiar()} disabled={!md}>{copiado ? t("copiado") : t("copiar")}</button>
          <a className="boton" href={ruta(`/api/anuncios/${ctx.id}/exportar?formato=md`)}>{t("descargarMd")}</a>
          <a className="boton boton-primario" href={ruta(`/api/anuncios/${ctx.id}/exportar?formato=csv`)}>{t("descargarCsv")}</a>
          <a className="boton" href={ruta(`/api/anuncios/${ctx.id}/exportar?formato=cliente`)}>{t("descargarCliente")}</a>
        </div>
      </div>
      {error && <Aviso tipo="error">{error}</Aviso>}
      <details open={!angosta}>
        <summary className="cursor-pointer text-sm text-tenue lg:hidden">{t("verTexto")}</summary>
        <pre className="tarjeta max-h-64 overflow-auto whitespace-pre-wrap p-3 font-mono text-xs leading-relaxed text-slate-300 lg:max-h-[28vh]">{md ?? t("armando")}</pre>
      </details>
    </div>
  );
}
