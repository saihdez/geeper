"use client";
/** La tele virtual de esta PC (src/lib/tele.ts), en el encabezado, en «Televisor» y en Configuración → General: encenderla, apagarla y abrirla. Donde la pone Geeper, también instalarla. */
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useState } from "react";
import type { Encendido, EstadoTele } from "@/lib/tele";
import type { Instalacion } from "@/lib/tele-emulador";
import { Aviso, postJson, useSondeo } from "./comun";
import { useEnEstaPc } from "./islote";
import { BOTON, Fila, Interruptor } from "./media-piezas";

const URL = "/api/tele";
const EN_CURSO = ["descargando", "preparando"];

export function FilaTele() {
  return useEnEstaPc() ? <Encender /> : null;
}

/** La página de canales de una lista .m3u (/tv): se llega desde aquí o desde el buscador. */
export function FilaCanales() {
  const t = useTranslations("ajustes.tele");
  return (
    <Fila titulo={t("canales")} ayuda={t("canalesAyuda")}>
      <Link className={BOTON} href="/tv">{t("abrirCanales")}</Link>
    </Fila>
  );
}

type Accion = "encender" | "apagar" | "instalar" | "quitar";

function Encender() {
  const t = useTranslations("ajustes.tele");
  const { datos, recargar } = useSondeo<EstadoTele>(URL, (d) => (d?.instalacion && EN_CURSO.includes(d.instalacion.fase) ? 1000 : 15_000));
  const [pedido, setPedido] = useState<Accion | null>(null);
  const [error, setError] = useState<Extract<Encendido, { ok: false }>["motivo"] | null>(null);
  if (!datos || (!datos.instalada && !datos.instalacion)) return null;
  const { instalacion } = datos;

  async function pedir(accion: Accion) {
    if (pedido !== null) return;
    setPedido(accion);
    setError(null);
    const r = await postJson<Encendido>(URL, { accion }).catch((): Encendido => ({ ok: false, motivo: "fallo" }));
    if (!r.ok) setError(r.motivo);
    // Si el navegador no deja abrir la pestaña, queda el botón «Ver TV».
    else if (accion === "encender" && r.url) window.open(r.url, "geeper-tv");
    await recargar();
    setPedido(null);
  }

  if (!datos.instalada) return <Instalar instalacion={instalacion!} ocupado={pedido !== null} instalar={() => void pedir("instalar")} />;

  const titulo = t(instalacion ? "tituloVentana" : "titulo");
  const ayuda = pedido === "encender" ? "encendiendo" : pedido === "apagar" ? "apagando" : pedido === "quitar" ? "quitando" : instalacion ? "ayudaVentana" : "ayuda";
  const activo = pedido === "encender" || (pedido === null && datos.encendida);
  return (
    <>
      <Fila titulo={titulo} ayuda={t(ayuda)}>
        <div className="flex shrink-0 items-center gap-3">
          {/* Siempre la misma pestaña: dos teles a la vez quitan fluidez. */}
          {datos.url && datos.encendida && pedido === null && <a className={BOTON} href={datos.url} target="geeper-tv">{t("ver")}</a>}
          {instalacion && !datos.encendida && pedido === null && (
            <button type="button" className={BOTON} onClick={() => { if (window.confirm(t("confirmarQuitar"))) void pedir("quitar"); }}>{t("quitar")}</button>
          )}
          <Interruptor etiqueta={titulo} activo={activo} cambiar={(v) => void pedir(v ? "encender" : "apagar")} />
        </div>
      </Fila>
      {error && <div className="px-4 pb-3"><Aviso tipo="error">{t(error === "virtualizacion" ? `virtualizacion.${/Win/.test(navigator.platform) ? "windows" : "linux"}` : error)}</Aviso></div>}
    </>
  );
}

function Instalar({ instalacion, ocupado, instalar }: { instalacion: Instalacion; ocupado: boolean; instalar: () => void }) {
  const t = useTranslations("ajustes.tele");
  const { fase, progreso, motivo } = instalacion;
  const enCurso = EN_CURSO.includes(fase);
  return (
    <>
      <Fila titulo={t("tituloVentana")} ayuda={t("ayudaInstalar")}>
        <div className="flex shrink-0 items-center gap-3">
          <a className="text-sm underline" href="https://developer.android.com/studio/terms" target="_blank" rel="noreferrer">{t("condiciones")}</a>
          <button type="button" className={BOTON} disabled={ocupado || enCurso} onClick={instalar}>
            {fase === "descargando" ? t("descargando", { n: Math.floor(progreso * 100) }) : fase === "preparando" ? t("preparando") : t("instalar")}
          </button>
        </div>
      </Fila>
      {fase === "error" && <div className="px-4 pb-3"><Aviso tipo="error">{t(`error.${motivo ?? "fallo"}`)}</Aviso></div>}
    </>
  );
}
