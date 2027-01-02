"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import type { PuntoSemana } from "@/lib/semana";
import { AL_CAMBIAR_NEGOCIOS } from "@/lib/perfil-cliente";
import { Aviso, pedir, useSondeo } from "./comun";

export function useSemana() {
  const { datos, error, recargar } = useSondeo<{ puntos: PuntoSemana[] }>("/api/semana", 60_000, undefined, { recordar: true });
  // En Inicio se cambia de marca sin recargar la página.
  useEffect(() => {
    const leer = () => void recargar();
    window.addEventListener(AL_CAMBIAR_NEGOCIOS, leer);
    return () => window.removeEventListener(AL_CAMBIAR_NEGOCIOS, leer);
  }, [recargar]);
  return { datos, recargar, listo: datos !== null || error !== null };
}

/**
 * Tarjeta de Inicio: lo principal de hoy y, plegado, el resto de la semana (src/lib/semana.ts). Los datos los
 * pide la portada (useSemana) junto con la lista de videos, para que la tarjeta no entre después y la empuje.
 */
export function TuSemana({ datos, recargar }: { datos: { puntos: PuntoSemana[] } | null; recargar: () => Promise<void> }) {
  const t = useTranslations("editor.tuSemana");
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [principal, ...resto] = datos?.puntos ?? [];
  if (!principal) return null;

  async function marcar({ campanaId, entradaId }: NonNullable<PuntoSemana["hecho"]>) {
    setOcupado(true);
    setError(null);
    try {
      await pedir(`/api/anuncios/${campanaId}/calendario`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ entrada: entradaId, hecho: true }) });
      await recargar();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setOcupado(false);
    }
  }

  const fila = (p: PuntoSemana) => (
    <li key={p.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2 text-sm">
      <span className="min-w-0 flex-1 basis-56 break-words">{p.frase}</span>
      {p.hecho && <button type="button" className="boton py-1 text-sm" disabled={ocupado} onClick={() => void marcar(p.hecho!)}>{t("yaLoHice")}</button>}
      <Link className="boton py-1 text-sm" href={p.enlace.href}>{p.enlace.texto}</Link>
    </li>
  );
  return (
    <section className="tarjeta mb-4 space-y-2 p-4" aria-labelledby="tu-semana-titulo">
      <h2 id="tu-semana-titulo" className="font-medium">{t("hoy")}</h2>
      <ul>{fila(principal)}</ul>
      {error && <Aviso tipo="error">{error}</Aviso>}
      {resto.length > 0 && (
        <details className="text-sm">
          <summary className="cursor-pointer text-tenue">{t("estaSemana", { n: resto.length })}</summary>
          <ul className="divide-y divide-borde">{resto.map(fila)}</ul>
        </details>
      )}
    </section>
  );
}
