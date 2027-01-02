"use client";
/**
 * Las muestras de las voces de estudio (usan la tarjeta, por la cola): pedirlas y seguir su avance. Lo que está en marcha lo
 * dice el servidor, así que se retoma solo al volver a abrir la lista o recargar la página.
 */
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { pedir, postJson, useSondeo } from "./comun";

interface Activa { id: string; idioma: string; voz: string | null; estado: string; etapa: string; progreso: number }
interface Final { estado: string; error: string | null; ruta: string | null; voz: string | null }

const sinAjustes = (voz?: string | null) => voz?.split("~")[0];

/** `de`: qué trabajos seguir. Con `voz`, las pruebas de esa voz (con cualquier ajuste); sin ella, las muestras de la lista. */
export function useMuestrasEstudio(de: { idioma?: string; voz?: string }, alTerminar: (ruta?: string, voz?: string) => void) {
  const t = useTranslations("voces.vocesEstudio");
  const { datos, recargar } = useSondeo<{ activas: Activa[] }>("/api/voces/muestras", (d) => (d?.activas.length ? 2000 : 30_000), ["trabajos"]);
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const seguido = useRef<string | null>(null);
  const avisar = useRef(alTerminar);
  useEffect(() => { avisar.current = alTerminar; });

  const activa = datos?.activas.find((a) => (!de.idioma || a.idioma === de.idioma) && sinAjustes(a.voz) === sinAjustes(de.voz ?? null));
  const id = activa?.id;
  useEffect(() => {
    if (id) seguido.current = id;
    const pedido = seguido.current;
    if (id || !pedido || !datos) return;
    // Ya no está en marcha: cómo terminó.
    pedir<Final>(`/api/voces/muestras?trabajo=${pedido}`).then((f) => {
      if (seguido.current !== pedido || f.estado === "pendiente" || f.estado === "corriendo") return;
      seguido.current = null;
      if (f.estado !== "hecho" || (f.voz && !f.ruta)) return setError(f.error ?? t("noSalieron"));
      avisar.current(f.ruta ?? undefined, f.voz ?? undefined);
    }, (e: Error) => setError(e.message));
  }, [id, datos, t]);

  async function crear(voz?: string) {
    setError(null);
    setEnviando(true);
    try {
      const { trabajo, ruta } = await postJson<{ trabajo: string; ruta?: string }>("/api/voces/muestras", { idioma: de.idioma, voz });
      if (ruta) return alTerminar(ruta, voz);
      seguido.current = trabajo;
      await recargar();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setEnviando(false);
    }
  }
  return {
    creando: enviando || !!activa,
    etapa: !activa ? "" : activa.estado === "pendiente" ? t("enEspera") : activa.etapa,
    progreso: activa?.estado === "corriendo" ? activa.progreso : 0,
    error, crear,
  };
}
