"use client";
/**
 * Sistema → Geeper en la web (docs/WEB.md): la persona aprueba aquí, en su PC, que la web use este Geeper.
 * Al conectar se crea una clave nueva (la anterior deja de valer) y se vuelve a la web con ella.
 */
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { idiomaFormato } from "@/lib/formato";
import { Aviso, Cargando, postJson, useSondeo } from "./comun";
import { ES_WEB } from "@/lib/web";

interface Estado {
  vinculada: boolean;
  creada: string | null;
  origen: string;
}

export function ConectarWeb() {
  const t = useTranslations("ajustes.conectarWeb");
  return (
    <div className="space-y-4">
      <Link href="/sistema" className="text-xs text-tenue hover:text-white">{t("volver")}</Link>
      <h1 className="titulo-pagina">{t("titulo")}</h1>
      {ES_WEB ? <Aviso>{t("seHaceEnPc")}</Aviso> : <Vinculo />}
    </div>
  );
}

function Vinculo() {
  const t = useTranslations("ajustes.conectarWeb");
  const comun = useTranslations("comun");
  const { datos, error, recargar } = useSondeo<Estado>("/api/web", 60000);
  const [enviando, setEnviando] = useState(false);
  const [fallo, setFallo] = useState<string | null>(null);
  if (error) return (
    <Aviso tipo="error">
      <p>{error}</p>
      <button type="button" className="boton mt-2" onClick={() => void recargar()}>{comun("volverAIntentar")}</button>
    </Aviso>
  );
  if (!datos) return <Cargando>{comun("cargando")}</Cargando>;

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
    <>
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
    </>
  );
}
