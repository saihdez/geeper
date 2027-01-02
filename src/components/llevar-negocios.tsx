"use client";
/** Llevar empresas a otra PC: se bajan a un archivo y se importan con una vista previa de lo que cambia. */
import { useTranslations } from "next-intl";
import { useRef, useState } from "react";
import { MAX_BYTES_PAQUETE } from "@/lib/paquete-negocios";
import { AL_CAMBIAR_NEGOCIOS } from "@/lib/perfil-cliente";
import { Aviso, fecha, pedir, postJson } from "./comun";
import { AL_CAMBIAR_MEMORIA } from "./use-memoria";

/** Baja el archivo de un negocio y su familia (o de todos). Devuelve los que se fueron sin logo. */
export async function descargarNegocios(id?: string): Promise<string[]> {
  const r = await pedir<{ paquete: unknown; nombre: string; sinLogo: string[] }>(`/api/negocios/paquete${id ? `?negocio=${encodeURIComponent(id)}` : ""}`, { cache: "no-store" });
  const url = URL.createObjectURL(new Blob([JSON.stringify(r.paquete, null, 2)], { type: "application/json" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = r.nombre;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
  return r.sinLogo;
}

interface Vista { exportado: string; nuevos: string[]; actualizados: string[] }

export function LlevarNegocios({ hay, exportar }: { hay: boolean; exportar: () => void }) {
  const t = useTranslations("ajustes.llevarNegocios");
  const entrada = useRef<HTMLInputElement>(null);
  const [pedido, setPedido] = useState<{ paquete: unknown; vista: Vista } | null>(null);
  const [listo, setListo] = useState<{ n: number; avisos: string[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);

  async function correr(hacer: () => Promise<void>) {
    setOcupado(true);
    setError(null);
    try {
      await hacer();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setOcupado(false);
    }
  }
  const elegir = (f: File) => correr(async () => {
    setPedido(null);
    setListo(null);
    if (f.size > MAX_BYTES_PAQUETE) throw new Error(t("muyGrande"));
    const paquete: unknown = await f.text().then(JSON.parse).catch(() => { throw new Error(t("noSirve")); });
    setPedido({ paquete, vista: await postJson<Vista>("/api/negocios/paquete", { paquete, aplicar: false }) });
  });
  const importar = () => correr(async () => {
    if (!pedido) return;
    const r = await postJson<{ nuevos: string[]; actualizados: string[]; avisos: string[] }>("/api/negocios/paquete", { paquete: pedido.paquete, aplicar: true });
    setPedido(null);
    setListo({ n: r.nuevos.length + r.actualizados.length, avisos: r.avisos });
    window.dispatchEvent(new Event(AL_CAMBIAR_NEGOCIOS));
    window.dispatchEvent(new Event(AL_CAMBIAR_MEMORIA));
  });

  return (
    <div className="tarjeta space-y-3 p-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0 flex-1 basis-60">
          <p className="font-medium">{t("titulo")}</p>
          <p className="text-sm text-tenue">{t("intro")}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" className="boton" disabled={ocupado} onClick={() => entrada.current?.click()}>{t("importar")}</button>
          {hay && <button type="button" className="boton" disabled={ocupado} onClick={exportar}>{t("exportarTodo")}</button>}
        </div>
        <input ref={entrada} type="file" accept=".json,application/json" className="hidden" aria-label={t("importar")} onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) void elegir(f);
        }} />
      </div>
      {error && <Aviso tipo="error">{error}</Aviso>}
      {pedido && (
        <div className="space-y-2 border-t border-borde pt-3 text-sm" role="group" aria-label={t("vista")}>
          <p className="text-tenue">{t("exportado", { fecha: fecha(pedido.vista.exportado) })}</p>
          {pedido.vista.nuevos.length > 0 && <p><span className="font-medium">{t("nuevos")}</span> {pedido.vista.nuevos.join(", ")}</p>}
          {pedido.vista.actualizados.length > 0 && (
            <>
              <p><span className="font-medium">{t("actualizados")}</span> {pedido.vista.actualizados.join(", ")}</p>
              <Aviso tipo="alerta">{t("reemplaza")}</Aviso>
            </>
          )}
          <div className="flex flex-wrap gap-2">
            <button type="button" className="boton boton-primario" disabled={ocupado} onClick={() => void importar()}>{ocupado ? t("importando") : t("confirmar")}</button>
            <button type="button" className="boton" disabled={ocupado} onClick={() => setPedido(null)}>{t("cancelar")}</button>
          </div>
        </div>
      )}
      {listo && <Aviso tipo="ok">{t("listo", { n: listo.n })}</Aviso>}
      {listo?.avisos.map((a) => <Aviso key={a} tipo="alerta">{a}</Aviso>)}
    </div>
  );
}
