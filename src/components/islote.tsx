"use client";
/** La isla del borde de arriba de la pantalla (src/lib/islote.ts): encenderla y apagarla en Configuración. */
import { useTranslations } from "next-intl";
import { useState, useSyncExternalStore } from "react";
import { useFraseServidor } from "@/i18n/textos";
import type { EstadoIslote } from "@/lib/islote";
import { Aviso, postJson, useSondeo } from "./comun";
import { Fila, Interruptor } from "./media-piezas";

const URL = "/api/islote";
const sinCambios = () => () => {};
// La isla y la tele salen en esta PC: desde otro equipo no se verían.
const enEstaPc = () => ["localhost", "127.0.0.1"].includes(location.hostname);
export const useEnEstaPc = () => useSyncExternalStore(sinCambios, enEstaPc, () => false);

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
