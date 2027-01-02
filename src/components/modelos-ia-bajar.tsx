"use client";
import { useTranslations } from "next-intl";
import { useFraseServidor } from "@/i18n/textos";
import { useState } from "react";
import { Aviso, postJson, useSondeo } from "./comun";

interface Grupo { id: string; nombre: string; listos: number; total: number; faltan: string[] }
interface Estado {
  instalado: boolean;
  grupos: Grupo[];
  faltan: number;
  trabajo: { id: string; estado: string; etapa: string | null; error: string | null } | null;
}

const corriendo = (d: Estado | null) => !!d?.trabajo && ["pendiente", "corriendo"].includes(d.trabajo.estado);

/**
 * «Modelos de IA» en Sistema: cuántos están bajados por grupo y un botón para bajar los que faltan de una
 * vez (bajar-modelos.ts). Bajar no usa la tarjeta de video: sólo red y disco.
 */
export function ModelosIaBajar() {
  const t = useTranslations("ajustes.modelosIaBajar");
  const fr = useFraseServidor();
  const { datos, recargar } = useSondeo<Estado>("/api/sistema/modelos", (d) => (corriendo(d) ? 5000 : 60_000));
  const [error, setError] = useState<string | null>(null);
  const [pidiendo, setPidiendo] = useState(false);
  if (!datos?.instalado) return null;
  const enCurso = corriendo(datos);
  const trabajo = datos.trabajo;

  async function bajar() {
    setPidiendo(true);
    setError(null);
    try {
      await postJson("/api/sistema/modelos", {});
      await recargar();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setPidiendo(false);
    }
  }

  return (
    <div className="tarjeta space-y-2 p-3 text-sm max-sm:space-y-1">
      <p className="font-medium">{t("titulo")}</p>
      <p className="text-tenue">
        {t("intro")}
      </p>
      <ul className="grid grid-cols-2 gap-1">
        {datos.grupos.map((g) => (
          <li key={g.id} className="min-w-0">
            <span aria-hidden className={g.listos === g.total ? "text-emerald-400" : "text-tenue"}>{g.listos === g.total ? "✓" : "·"}</span>{" "}
            <span className="font-medium">{fr(g.nombre)}</span>: <span className="text-tenue">{t("listos", { listos: g.listos, total: g.total })}</span>
          </li>
        ))}
      </ul>
      {enCurso ? (
        <p role="status" className="text-sky-300">{t("seguirUsando", { etapa: fr(trabajo?.etapa ?? t("enFila")).replace(/[.…]*$/, ".") })}</p>
      ) : datos.faltan > 0 ? (
        <>
          <p className="text-tenue">{t("faltan", { n: datos.faltan })}</p>
          <button type="button" className="boton" disabled={pidiendo} onClick={() => void bajar()}>
            {pidiendo ? t("pidiendo") : t("bajar", { n: datos.faltan })}
          </button>
        </>
      ) : (
        <p className="text-emerald-400">{t("todos")}</p>
      )}
      {trabajo?.estado === "fallido" && !enCurso && trabajo.error && <Aviso tipo="alerta">{t("ultimaFallo", { error: fr(trabajo.error, true) })}</Aviso>}
      {error && <Aviso tipo="error">{error}</Aviso>}
    </div>
  );
}
