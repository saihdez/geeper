"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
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
      const t = await pedir<{ cambios: string[]; avisos: string[] }>(`/api/invitaciones/${slug}/avnac`, init);
      setTraido(t);
      if (t.cambios.length) alTraer(t.avisos);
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
      <h2 className="font-medium">Diseñarla a tu gusto en Avnac Studio</h2>
      <p className="text-sm text-tenue">
        Cada parte de la invitación entra como una página, con todo suelto: textos, foto, QR, botones, adornos y colores. Muévelos,
        cámbialos o agrega lo que quieras, y guárdala como imagen o PDF (para imprimir, estados o mandarla como foto). La página
        interactiva —sobre, música, cuenta atrás y WhatsApp— se corrige con «Corregir textos».
      </p>
      <div className="flex flex-wrap gap-2">
        <button type="button" className="boton boton-primario" disabled={ocupado} onClick={abrir}>{ocupado ? "Preparando…" : "Abrir en Avnac Studio"}</button>
        <a className="boton" href={ruta(`/api/invitaciones/${slug}/avnac`)} download>Descargar el diseño</a>
      </div>
      <div className="space-y-2 border-t border-white/10 pt-3">
        <p className="text-sm">
          ¿Ya la cambiaste en Avnac? Trae los cambios a la página interactiva: los textos, las partes que borraste, los colores, las
          letras y la foto del sobre. Las posiciones y los tamaños no pasan: la página se acomoda sola a cada teléfono.
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className="boton" disabled={trayendo} onClick={() => traer()}>{trayendo ? "Trayendo…" : "Traer los cambios de Avnac"}</button>
          <label className="boton cursor-pointer">
            Subir un archivo de Avnac
            <input type="file" className="sr-only" accept=".avnac,.json,application/json" disabled={trayendo} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void traer(f); }} />
          </label>
        </div>
        {traido && (traido.cambios.length
          ? <Aviso tipo="info">Listo, pasé a la invitación: {traido.cambios.join(", ")}. Ya se ve en el teléfono de la izquierda; vuelve a descargar el .zip para subirla.</Aviso>
          : <Aviso tipo="info">No encontré cambios en los textos, colores, letras, foto o partes. Recuerda que las posiciones y los tamaños no pasan a la página.</Aviso>)}
        {traido?.avisos.map((a) => <Aviso key={a} tipo="alerta">{a}</Aviso>)}
      </div>
      {falla && <Aviso tipo="error">{falla}</Aviso>}
      {r && r.abierta && (
        <Aviso tipo="info">
          <p>Se abrió Avnac Studio y la carpeta con tu diseño. Para cargarlo, sólo la primera vez:</p>
          <ol className="mt-1 list-decimal pl-5">
            <li>En Avnac, en la pantalla de archivos, toca <b>Import</b>.</li>
            <li>Elige <b>{r.archivo}</b> (está en la carpeta que se abrió: Geeper → Avnac).</li>
            <li>Queda en tu lista de Avnac con todas sus páginas. Para sacar la imagen o el PDF, usa <b>Export</b>.</li>
          </ol>
        </Aviso>
      )}
      {r && !r.abierta && (
        <Aviso tipo="alerta">
          <p>{r.motivo}</p>
          <p className="mt-1">
            El diseño ya quedó listo en la carpeta Geeper → Avnac (<b>{r.archivo}</b>).{" "}
            <Link className="underline" href="/media">Instala Avnac Studio en Media</Link> (Imagen y diseño) y vuelve a tocar «Abrir en Avnac Studio».
          </p>
        </Aviso>
      )}
    </section>
  );
}
