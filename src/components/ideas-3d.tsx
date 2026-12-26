"use client";
/** La IA de Escenas 3D junto a un texto: da tres ideas para elegir o mejora lo escrito (con «Deshacer»). */
import { useTranslations } from "next-intl";
import { useState } from "react";
import { postJson } from "./comun";
import { UsarDatos } from "./usar-datos";

export function Ideas3d({ para, texto, poner }: { para: "escena" | "dialogo"; texto: string; poner: (t: string) => void }) {
  const t = useTranslations("escenas.escenas3d.ia");
  const [pensando, setPensando] = useState<"sugerir" | "mejorar" | null>(null);
  const [ideas, setIdeas] = useState<string[]>([]);
  const [antes, setAntes] = useState<{ texto: string; mejorado: string } | null>(null);
  const [usarDatos, setUsarDatos] = useState(true);
  const [error, setError] = useState<string | null>(null);

  async function pedir(accion: "sugerir" | "mejorar") {
    setPensando(accion);
    setError(null);
    setIdeas([]);
    try {
      const { textos } = await postJson<{ textos: string[] }>("/api/escenas-3d/ideas", { para, accion, texto, usarDatos });
      if (accion === "sugerir") setIdeas(textos);
      else {
        setAntes({ texto, mejorado: textos[0]! });
        poner(textos[0]!);
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setPensando(null);
    }
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <button type="button" className="boton text-xs" disabled={!!pensando} onClick={() => void pedir("sugerir")}>{pensando === "sugerir" ? t("pensando") : t("sugerir")}</button>
        <button type="button" className="boton text-xs" disabled={!!pensando || texto.trim().length < 3} onClick={() => void pedir("mejorar")}>{pensando === "mejorar" ? t("mejorando") : t("mejorar")}</button>
        {antes?.mejorado === texto && !pensando && <button type="button" className="boton text-xs" onClick={() => { poner(antes.texto); setAntes(null); }}>{t("deshacer")}</button>}
        <UsarDatos para="temas" usar={usarDatos} alCambiar={setUsarDatos} />
      </div>
      {pensando && <p className="text-xs text-tenue" role="status">{t("espera")}</p>}
      {error && <p className="text-xs text-naranja" role="alert">{error}</p>}
      {ideas.length > 0 && (
        <div className="grid gap-2 lg:grid-cols-3" role="group" aria-label={t("elige")}>
          <p className="text-xs text-tenue lg:col-span-3">{t("elige")}</p>
          {ideas.map((i) => <button key={i} type="button" className="rounded-lg border border-borde p-2 text-left text-sm hover:border-acento/60" onClick={() => { poner(i); setIdeas([]); }}>{i}</button>)}
        </div>
      )}
    </div>
  );
}
