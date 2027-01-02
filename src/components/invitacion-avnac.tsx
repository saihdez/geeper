"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { dondeAbrir } from "./abrir-apps";
import { Aviso, pedir } from "./comun";
import { ruta } from "@/lib/web";

interface Resultado {
  archivo: string;
  abierta: boolean;
  /** Avnac quedó abierto dentro de Geeper: se va a su pantalla. */
  dentro?: boolean;
  motivo?: string;
}

/**
 * «Editar en Avnac Studio»: la invitación entra con todas sus piezas sueltas (una página por parte) para
 * diseñarla a gusto y sacar imagen o PDF. La página interactiva se corrige con «Corregir textos».
 */
export function PanelAvnac({ slug, alTraer }: { slug: string; alTraer: (avisos: string[]) => void }) {
  const t = useTranslations("invitaciones.avnac");
  const [ocupado, setOcupado] = useState(false);
  const [r, setR] = useState<Resultado | null>(null);
  const [falla, setFalla] = useState<string | null>(null);
  const [trayendo, setTrayendo] = useState(false);
  const [traido, setTraido] = useState<{ cambios: string[]; avisos: string[] } | null>(null);
  const router = useRouter();

  async function traer(archivo?: File) {
    setTrayendo(true);
    setFalla(null);
    setTraido(null);
    try {
      let init: RequestInit = { method: "PUT" };
      if (archivo) {
        const fd = new FormData();
        fd.set("archivo", archivo);
        init = { method: "PUT", body: fd };
      }
      const res = await pedir<{ cambios: string[]; avisos: string[] }>(`/api/invitaciones/${slug}/avnac`, init);
      setTraido(res);
      if (res.cambios.length) alTraer(res.avisos);
    } catch (e) {
      setFalla(e instanceof Error ? e.message : String(e));
    } finally {
      setTrayendo(false);
    }
  }

  async function abrir() {
    setOcupado(true);
    setFalla(null);
    try {
      const res = await pedir<Resultado>(`/api/invitaciones/${slug}/avnac?donde=${dondeAbrir()}`, { method: "POST" });
      if (res.abierta && res.dentro) {
        router.push(`/media/avnac?importar=${encodeURIComponent(res.archivo)}`);
        return;
      }
      setR(res);
    } catch (e) {
      setFalla(e instanceof Error ? e.message : String(e));
    } finally {
      setOcupado(false);
    }
  }

  return (
    <section className="tarjeta space-y-3 p-4">
      <h2 className="font-medium">{t("titulo")}</h2>
      <p className="text-sm text-tenue">
        {t("intro")}
      </p>
      <div className="flex flex-wrap gap-2">
        <button type="button" className="boton boton-primario" disabled={ocupado} onClick={abrir}>{ocupado ? t("preparando") : t("abrir")}</button>
        <a className="boton" href={ruta(`/api/invitaciones/${slug}/avnac`)} download>{t("descargar")}</a>
      </div>
      <div className="space-y-2 border-t border-white/10 pt-3">
        <p className="text-sm">
          {t("traerIntro")}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className="boton" disabled={trayendo} onClick={() => traer()}>{trayendo ? t("trayendo") : t("traer")}</button>
          <label className="boton cursor-pointer">
            {t("subir")}
            <input type="file" className="sr-only" accept=".avnac,.json,application/json" disabled={trayendo} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void traer(f); }} />
          </label>
        </div>
        {traido && (traido.cambios.length
          ? <Aviso tipo="info">{t("listo", { cambios: traido.cambios.join(", ") })}</Aviso>
          : <Aviso tipo="info">{t("sinCambios")}</Aviso>)}
        {traido?.avisos.map((a) => <Aviso key={a} tipo="alerta">{a}</Aviso>)}
      </div>
      {falla && <Aviso tipo="error">{falla}</Aviso>}
      {r && r.abierta && (
        <Aviso tipo="info">
          <p>{t("seAbrio")}</p>
          <ol className="mt-1 list-decimal pl-5">
            <li>{t.rich("importar1", { b: (c) => <b>{c}</b> })}</li>
            <li>{t.rich("importar2", { archivo: r.archivo, b: (c) => <b>{c}</b> })}</li>
            <li>{t.rich("importar3", { b: (c) => <b>{c}</b> })}</li>
          </ol>
        </Aviso>
      )}
      {r && !r.abierta && (
        <Aviso tipo="alerta">
          <p>{r.motivo}</p>
          <p className="mt-1">
            {t.rich("noAbrio", { archivo: r.archivo, b: (c) => <b>{c}</b>, enlace: (c) => <Link className="underline" href="/media">{c}</Link> })}
          </p>
        </Aviso>
      )}
    </section>
  );
}
