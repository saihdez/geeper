"use client";
/** Una app de Media que hace falta para abrir algo: si está, y si no, instalarla ahí mismo. */
import { useCallback, useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { pedir, postJson } from "./comun";

interface EstadoApp { instalada: string | null; instalacion?: { fase?: string; detalle?: string } | null }

const EN_CURSO = ["descargando", "verificando", "descomprimiendo"];

/** El estado de la app `id` (null: todavía no se sabe cuál hace falta). */
export function useAppCraft(id: string | null) {
  const [app, setApp] = useState<EstadoApp | null>(null);
  const [error, setError] = useState<string | null>(null);
  const revisar = useCallback(async () => {
    if (id) await pedir<EstadoApp>(`/api/media/${id}`).then(setApp, (e: Error) => setError(e.message));
  }, [id]);
  useEffect(() => void revisar(), [revisar]);
  const instalando = Boolean(app && !app.instalada && EN_CURSO.includes(app.instalacion?.fase ?? ""));
  // Mientras se instala, se revisa cada 3 s.
  useEffect(() => {
    if (!instalando) return;
    const t = setTimeout(() => void revisar(), 3000);
    return () => clearTimeout(t);
  }, [app, instalando, revisar]);
  const instalar = () => {
    setError(null);
    postJson(`/api/media/${id}`, {}).then(revisar, (e: Error) => setError(e.message));
  };
  return { app, error, instalando, instalar };
}

/** Lo que se ve en lugar de la app mientras se revisa o si falta. */
export function FaltaApp({ nombre, estado: { app, error, instalando, instalar } }: { nombre: string; estado: ReturnType<typeof useAppCraft> }) {
  const t = useTranslations("editor.instalarApp");
  if (error) return <div className="m-auto max-w-md p-6 text-center text-sm text-red-300" role="alert">{error}</div>;
  if (!app) return <p className="m-auto text-sm text-tenue">{t("revisando", { nombre })}</p>;
  const fallo = app.instalacion?.fase === "error";
  return (
    <div className="m-auto max-w-md space-y-3 p-6 text-center text-sm">
      <p>{t("haceFalta", { nombre })}</p>
      {instalando ? <p role="status">{app.instalacion?.detalle || t("instalando", { nombre })}</p> : (
        <button type="button" className="boton boton-primario" onClick={instalar}>{fallo ? t("reintentar") : t("instalar", { nombre })}</button>
      )}
      {fallo && <p className="text-red-300">{app.instalacion?.detalle}</p>}
    </div>
  );
}
