"use client";
/** «Mis creaciones de Geeper»: la tarjeta del inicio que la prepara (con rustyfiles) y los botones que la abren. */
import { useTranslations } from "next-intl";
import { useState } from "react";
import { useFraseServidor } from "@/i18n/textos";
import { ES_WEB } from "@/lib/web";
import { Aviso, postJson, useSondeo } from "./comun";
import { EN_CURSO, type EstadoExplorador } from "./explorador-archivos";
import { Icono } from "./iconos-secciones";
import { BOTON, Fila } from "./media-piezas";

interface Estado { activa: boolean; pospuesta: boolean; aviso: string | null; explorador: EstadoExplorador }
type Accion = "preparar" | "despues" | "abrir" | "apagar";

function useMiCarpeta() {
  const { datos, recargar } = useSondeo<Estado>("/api/mi-carpeta", (d) => (d && EN_CURSO.includes(d.explorador.fase) ? 1000 : 60_000));
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function hacer(accion: Accion) {
    setOcupado(true);
    setError(null);
    try {
      await postJson("/api/mi-carpeta", { accion });
      await recargar();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setOcupado(false);
    }
  }
  return { datos, ocupado, error, hacer };
}

function Tarjeta({ children }: { children: React.ReactNode }) {
  const t = useTranslations("ajustes.miCarpeta");
  const fr = useFraseServidor();
  const { datos: e, ocupado, error, hacer } = useMiCarpeta();
  // Tras prepararla aquí mismo, la tarjeta se queda para decir cómo quedó.
  const [preparada, setPreparada] = useState(false);
  if (!e || (!preparada && (e.activa || e.pospuesta))) return children;
  const x = e.explorador;
  const instalando = EN_CURSO.includes(x.fase);
  const lista = preparada && e.activa;
  return (
    <>
    <div className="sr-only">{children}</div>
    <div className="tarjeta flex flex-wrap items-center justify-between gap-3 px-3 py-2" role="status">
      <div className="min-w-0 flex-1 basis-72 text-sm">
        <p className="font-medium">{t(lista ? "lista" : "titulo")}</p>
        <p className="text-tenue">
          {instalando ? t("instalando", { n: Math.round(x.progreso * 100) }) : lista ? t("listaAyuda") : t(x.disponible && !x.instalado ? "ayudaConRustyfiles" : "ayuda")}
        </p>
        {lista && x.fase === "error" && !x.instalado && <p className="mt-1">{fr(x.detalle, true)}</p>}
        {error && <p className="mt-1 text-red-300" role="alert">{error}</p>}
      </div>
      <div className="flex gap-2">
        {lista ? (
          <button type="button" className="boton boton-primario" disabled={ocupado || instalando} onClick={() => void hacer("abrir")}>{t("abrir")}</button>
        ) : (
          <>
            <button type="button" className="boton" disabled={ocupado} onClick={() => void hacer("despues")}>{t("despues")}</button>
            <button type="button" className="boton boton-primario" disabled={ocupado} onClick={() => { setPreparada(true); void hacer("preparar"); }}>{t(x.disponible && !x.instalado ? "instalarTodo" : "preparar")}</button>
          </>
        )}
      </div>
    </div>
    </>
  );
}
/** En el inicio, en el lugar del saludo (así no empuja las herramientas), hasta que la persona la prepara o dice «Ahora no». */
export const AvisoMiCarpeta = ({ children }: { children: React.ReactNode }) => (ES_WEB ? children : <Tarjeta>{children}</Tarjeta>);

function Boton() {
  const t = useTranslations("ajustes.miCarpeta");
  const { datos: e, ocupado, error, hacer } = useMiCarpeta();
  if (!e) return null;
  return (
    <>
      <button type="button" className="boton" disabled={ocupado} onClick={() => void hacer(e.activa ? "abrir" : "preparar")}>
        <Icono ruta="carpeta" className="size-4" /> {t(e.activa ? "abrir" : "preparar")}
      </button>
      {error && <Aviso tipo="error">{error}</Aviso>}
    </>
  );
}
/** En la Biblioteca. */
export const BotonMiCarpeta = () => (ES_WEB ? null : <Boton />);

/** En Configuración: encenderla, abrirla o dejar de copiar. */
export function FilaMiCarpeta() {
  const t = useTranslations("ajustes.miCarpeta");
  const fr = useFraseServidor();
  const { datos: e, ocupado, error, hacer } = useMiCarpeta();
  if (!e) return null;
  return (
    <>
      <Fila titulo={t("nombre")} ayuda={e.aviso ? fr(e.aviso) : t(e.activa ? "listaAyuda" : "ayuda")}>
        <div className="flex gap-2">
          {e.activa && <button type="button" className={BOTON} disabled={ocupado} onClick={() => void hacer("apagar")}>{t("apagar")}</button>}
          <button type="button" className={BOTON} disabled={ocupado} onClick={() => void hacer(e.activa ? "abrir" : "preparar")}>{t(e.activa ? "abrir" : "preparar")}</button>
        </div>
      </Fila>
      {error && <div className="px-4 pb-3"><Aviso tipo="error">{error}</Aviso></div>}
    </>
  );
}
