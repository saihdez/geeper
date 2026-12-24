"use client";
import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { useFraseServidor } from "@/i18n/textos";
import { Aviso, AvisoTarjeta, LineaFalta, faltanConGuardar, pedir, postJson, useGuardeAntes } from "./comun";

type Donde = { corrida: string } | { proyectoId: string; escena: string; numero: number };

/**
 * «Abrir en Blender» y «Poner mis cambios» para todo lo que hizo Blender (blender-editar.ts). No se muestra
 * si no hay archivo de Blender (lo hecho antes de que Geeper los guardara, o lo que no salió de Blender).
 */
export function EditarEnBlender(props: Donde & { ocupado?: boolean; compacto?: boolean }) {
  const t = useTranslations("editor.editarEnBlender");
  const destino: Record<string, string> = "corrida" in props ? { corrida: props.corrida } : { proyecto: props.proyectoId, escena: props.escena };
  const consulta = new URLSearchParams(destino).toString();
  const [hay, setHay] = useState<boolean | null>(null);
  const [estado, setEstado] = useState<"" | "abriendo" | "abierto" | "enviando" | "enviado">("");
  const [error, setError] = useState<string | null>(null);
  const [motivo, setMotivo] = useState<string | null>(null);
  const frase = useFraseServidor();
  const guarde = useGuardeAntes();
  const faltan = faltanConGuardar(guarde);
  useEffect(() => {
    let vivo = true;
    pedir<{ blend: boolean }>(`/api/blender/abrir?${consulta}`).then((r) => vivo && setHay(r.blend), () => vivo && setHay(false));
    return () => { vivo = false; };
  }, [consulta]);
  if (!hay) return null;

  async function abrir() {
    setError(null);
    setEstado("abriendo");
    try {
      setMotivo((await postJson<{ motivo?: string }>("/api/blender/abrir", destino)).motivo ?? null);
      setEstado("abierto");
    } catch (e) {
      setError((e as Error).message);
      setEstado("");
    }
  }
  async function poner() {
    setError(null);
    setEstado("enviando");
    try {
      await postJson("/api/blender/rehacer", destino);
      setEstado("enviado");
    } catch (e) {
      setError((e as Error).message);
      setEstado("abierto");
    }
  }
  const enVideo = !("corrida" in props);
  return (
    <div className={props.compacto ? "w-full space-y-2" : "space-y-2 rounded border border-borde p-3 text-sm"}>
      {!props.compacto && <p className="font-medium">{t("cambiarMano")}</p>}
      {estado === "enviado" ? (
        <Aviso tipo="ok">
          {t("dibujando")} {enVideo ? t("cambiaSolaVideo", { numero: (props as { numero: number }).numero }) : t("cambiaSolaCorrida")}
        </Aviso>
      ) : (
        <div className="flex flex-wrap gap-2">
          <button type="button" className="boton text-xs" disabled={estado === "abriendo" || props.ocupado} onClick={() => void abrir()}>
            {estado === "abriendo" ? t("abriendo") : t("abrir")}
          </button>
        </div>
      )}
      {(estado === "abierto" || estado === "enviando") && (
        <div className="space-y-2">
          <ol className="list-decimal space-y-0.5 pl-5 text-xs text-tenue">
            <li>{motivo ? frase(motivo) : t("paso1")}</li>
            <li>{t("paso2")}</li>
            <li>{t("paso3")}</li>
            <li>{t("paso4")}</li>
          </ol>
          <AvisoTarjeta g={guarde}>{t("usaTarjeta")}</AvisoTarjeta>
          <button type="button" className="boton boton-primario text-xs" disabled={estado === "enviando" || props.ocupado || faltan.length > 0}
            aria-describedby={faltan.length ? guarde.idFalta : undefined} onClick={() => void poner()}>
            {estado === "enviando" ? t("enviando") : t("poner")}
          </button>
          <LineaFalta id={guarde.idFalta} faltan={faltan} />
        </div>
      )}
      {estado === "" && !props.compacto && <p className="text-xs text-tenue">{t("paraQuienSabe")}</p>}
      {error && <Aviso tipo="error">{error}</Aviso>}
    </div>
  );
}
