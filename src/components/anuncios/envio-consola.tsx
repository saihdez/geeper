"use client";
import { useCallback, useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { useFraseAnuncios } from "@/i18n/anuncios";
import { haceCuanto, pedir } from "../comun";

interface Estado {
  configurada: boolean;
  ultimo: { cuando: string; ok: boolean; mensaje: string } | null;
}

/** Tras guardar, el envío sale ~1,5 s después: se vuelve a mirar pasado ese tiempo. */
const ESPERA_TRAS_GUARDAR_MS = 3500;

/**
 * Cómo salió el último envío a la consola Dimerso y el botón para enviar ya. No muestra nada si la
 * consola no está configurada en este equipo.
 */
export function EnvioConsola({ guardados, guardar }: { guardados: number; guardar: () => Promise<void> }) {
  const t = useTranslations("anuncios.envio");
  const fr = useFraseAnuncios();
  const [estado, setEstado] = useState<Estado | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [, setReloj] = useState(0);

  const leer = useCallback(async () => {
    try {
      setEstado(await pedir<Estado>("/api/anuncios/consola"));
    } catch {
      /* sin estado no se muestra nada; el próximo guardado vuelve a mirar */
    }
  }, []);

  useEffect(() => {
    const t = setTimeout(() => void leer(), guardados === 0 ? 0 : ESPERA_TRAS_GUARDAR_MS);
    return () => clearTimeout(t);
  }, [guardados, leer]);

  // «hace X» se actualiza solo.
  useEffect(() => {
    const i = setInterval(() => setReloj((n) => n + 1), 30_000);
    return () => clearInterval(i);
  }, []);

  if (!estado?.configurada) return null;

  async function enviar() {
    setEnviando(true);
    try {
      await guardar();
      setEstado(await pedir<Estado>("/api/anuncios/consola", { method: "POST" }));
    } catch {
      await leer();
    } finally {
      setEnviando(false);
    }
  }

  const u = estado.ultimo;
  return (
    <span className="flex flex-wrap items-center gap-2 text-xs" role="status" aria-live="polite">
      {u && (u.ok
        ? <span className="text-tenue">{t("enviado", { cuando: haceCuanto(u.cuando) })}</span>
        : <span className="text-amber-300">{t("noSePudo", { mensaje: ((m) => m.charAt(0).toLowerCase() + m.slice(1))(fr(u.mensaje)) })}</span>)}
      <button type="button" className="boton !px-2 !py-1 text-xs" disabled={enviando} onClick={() => void enviar()}>
        {enviando ? t("enviando") : t("enviar")}
      </button>
    </span>
  );
}
