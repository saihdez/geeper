"use client";
/** La isla del borde de arriba de la pantalla (src/lib/islote.ts): mostrarla desde el panel, encenderla y apagarla en Configuración. */
import { useTranslations } from "next-intl";
import { useState, useSyncExternalStore } from "react";
import { useFraseServidor } from "@/i18n/textos";
import { publicarAviso } from "@/lib/avisos-cliente";
import type { EstadoIslote } from "@/lib/islote";
import { Aviso, postJson, useSondeo } from "./comun";
import { Icono } from "./iconos-secciones";
import { Fila, Interruptor } from "./media-piezas";

const URL = "/api/islote";
const sinCambios = () => () => {};
// La isla sale en la pantalla de esta PC: desde otro equipo no se vería.
const enEstaPc = () => ["localhost", "127.0.0.1"].includes(location.hostname);
const useEnEstaPc = () => useSyncExternalStore(sinCambios, enEstaPc, () => false);

export function VerIslote(p: { cerrado: boolean; alAbrir: () => void }) {
  return useEnEstaPc() ? <Boton {...p} /> : null;
}

function Boton({ cerrado, alAbrir }: { cerrado: boolean; alAbrir: () => void }) {
  const t = useTranslations("barra");
  const fr = useFraseServidor();
  const { datos } = useSondeo<EstadoIslote>(URL, Infinity, undefined, { recordar: true });
  const [abriendo, setAbriendo] = useState(false);
  if (!datos?.instalado) return null;

  async function mostrar() {
    setAbriendo(true);
    try {
      await postJson(URL, { accion: "mostrar" });
      alAbrir();
    } catch (e) {
      publicarAviso({ tipo: "error", texto: fr(e instanceof Error ? e.message : String(e), true) });
    }
    setAbriendo(false);
  }

  return (
    <li>
      <button type="button" className="panel-enlace w-full text-left" disabled={abriendo} aria-busy={abriendo} title={cerrado ? t("islote") : t("isloteAyuda")} onClick={() => void mostrar()}>
        <Icono ruta="islote" />
        <span className="panel-nombre">{t(abriendo ? "abriendoIslote" : "islote")}</span>
      </button>
    </li>
  );
}

/** En Configuración → General. */
export function FilaIslote() {
  return useEnEstaPc() ? <Encender /> : null;
}

function Encender() {
  const t = useTranslations("ajustes.islote");
  const fr = useFraseServidor();
  const { datos, recargar } = useSondeo<EstadoIslote>(URL, 15_000);
  const [pedido, setPedido] = useState<boolean | null>(null);
  const [error, setError] = useState<string | null>(null);
  if (!datos?.instalado) return null;

  async function cambiar(encender: boolean) {
    if (pedido !== null) return;
    setPedido(encender);
    setError(null);
    try {
      await postJson(URL, { accion: encender ? "mostrar" : "apagar" });
    } catch (e) {
      setError(fr(e instanceof Error ? e.message : String(e), true));
    }
    await recargar();
    setPedido(null);
  }

  return (
    <>
      <Fila titulo={t("titulo")} ayuda={t("ayuda")}>
        <Interruptor etiqueta={t("titulo")} activo={pedido ?? datos.abierto} cambiar={(v) => void cambiar(v)} />
      </Fila>
      {error && <div className="px-4 pb-3"><Aviso tipo="error">{error}</Aviso></div>}
    </>
  );
}
