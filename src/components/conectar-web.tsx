"use client";
/**
 * Sistema → Geeper en la web (docs/WEB.md): la persona aprueba aquí, en su PC, que la web use este Geeper.
 * Al conectar se crea una clave nueva (la anterior deja de valer) y se vuelve a la web con ella.
 */
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useState } from "react";
import { idiomaFormato } from "@/lib/formato";
import { Aviso, postJson } from "./comun";
import { ES_WEB } from "@/lib/web";

interface Estado {
  vinculada: boolean;
  creada: string | null;
  origen: string;
}

export function ConectarWeb() {
  const t = useTranslations("ajustes.conectarWeb");
  const [datos, setDatos] = useState<Estado | null>(null);
  const recargar = useCallback(async () => {
    const r = await fetch("/api/web", { cache: "no-store" });
    if (r.ok) setDatos((await r.json()) as Estado);
  }, []);
  useEffect(() => {
    if (ES_WEB) return;
    fetch("/api/web", { cache: "no-store" })
      .then((r) => (r.ok ? (r.json() as Promise<Estado>) : null))
      .then((d) => d && setDatos(d))
      .catch(() => {});
  }, []);
  const [enviando, setEnviando] = useState(false);
  const [fallo, setFallo] = useState<string | null>(null);
  if (ES_WEB) return <Aviso>{t("seHaceEnPc")}</Aviso>;
  if (!datos) return null;

  async function conectar() {
    setFallo(null);
    setEnviando(true);
    try {
      const { volver } = await postJson<{ volver: string }>("/api/web", { accion: "vincular" });
      window.location.href = volver;
    } catch (e) {
      setFallo(e instanceof Error ? e.message : String(e));
      setEnviando(false);
    }
  }
  async function desconectar() {
    setFallo(null);
    try {
      await postJson("/api/web", { accion: "olvidar" });
      await recargar();
    } catch (e) {
      setFallo(e instanceof Error ? e.message : String(e));
    }
  }

  return (
    <div className="space-y-4">
      <Link href="/sistema" className="text-xs text-tenue hover:text-white">{t("volver")}</Link>
      <h1 className="titulo-pagina">{t("titulo")}</h1>
      <p className="text-sm">
        {t.rich("puedesUsar", { origen: datos.origen, b: (c) => <strong>{c}</strong> })}
      </p>
      <p className="text-sm text-tenue">
        {t("soloEsa")}
      </p>
      {datos.vinculada && <Aviso tipo="ok">{t("yaConectada", { desde: datos.creada ? new Date(datos.creada).toLocaleDateString(idiomaFormato().startsWith("en") ? "en" : "es") : "no" })}</Aviso>}
      {/* Ya conectada: lo principal es abrir la web; conectar otra vez sólo hace falta si la web dice que la conexión ya no vale. */}
      <div className="flex flex-wrap gap-2">
        {datos.vinculada ? (
          <>
            <a className="boton boton-primario" href={`${datos.origen}/`}>{t("abrir")}</a>
            <button type="button" className="boton" disabled={enviando} title={t("anteriorDejaDeValer")} onClick={() => void conectar()}>
              {enviando ? t("conectando") : t("conectarDeNuevo")}
            </button>
            <button type="button" className="boton" onClick={() => void desconectar()}>{t("desconectar")}</button>
          </>
        ) : (
          <button type="button" className="boton boton-primario" disabled={enviando} onClick={() => void conectar()}>
            {enviando ? t("conectando") : t("conectarYVolver")}
          </button>
        )}
      </div>
      {fallo && <Aviso tipo="error">{fallo}</Aviso>}
    </div>
  );
}
