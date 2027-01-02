"use client";
/**
 * El piloto en la página de un negocio: crear la campaña del mes, «Hazla toda» en cada campaña suya y el
 * camino a «Aprueba la semana». Nada se genera ni se publica sin pulsar (src/servicios/marketing/piloto.ts).
 */
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { lunesDe, sumarDias } from "@/lib/anuncios/agenda-vista";
import type { MarketingNegocio } from "@/lib/marketing/esquema";
import type { Negocio } from "@/lib/negocios";
import { Aviso, postJson, useSondeo } from "./comun";
import { Seccion } from "./anuncios/ui";

interface CampanaLista {
  id: string;
  nombre: string;
  estado: string;
  negocioId: string | null;
  conceptos: number;
  conVideo: number;
}

const dos = (n: number) => String(n).padStart(2, "0");
const hoy = () => {
  const d = new Date();
  return `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())}`;
};

export function PilotoNegocio({ negocioId, negocio, marketing, cambiar }: { negocioId: string; negocio: Negocio; marketing: MarketingNegocio; cambiar: (f: (x: MarketingNegocio) => MarketingNegocio) => void }) {
  const t = useTranslations("ajustes.marketing.piloto");
  const router = useRouter();
  const { datos, recargar } = useSondeo<{ campanas: CampanaLista[] }>("/api/anuncios", 30_000);
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [aviso, setAviso] = useState<{ tipo: "ok" | "error" | "info"; texto: string } | null>(null);
  const suyas = (datos?.campanas ?? []).filter((c) => c.negocioId === negocioId && c.estado !== "archivada");

  async function campanaDelMes() {
    setOcupado("mes");
    setAviso(null);
    try {
      // Empieza el lunes que viene: da tiempo a hacer los videos.
      const r = await postJson<{ campana: { id: string } }>("/api/negocios/plan", { negocio: negocioId, inicio: sumarDias(lunesDe(hoy()), 7) });
      router.push(`/anuncios/${r.campana.id}?pestana=calendario`);
    } catch (e) {
      setAviso({ tipo: "error", texto: e instanceof Error ? e.message : String(e) });
      setOcupado(null);
    }
  }

  async function hazlaToda(c: CampanaLista) {
    if (!confirm(t("confirmarHazla", { nombre: c.nombre }))) return;
    setOcupado(c.id);
    setAviso(null);
    try {
      const r = await postJson<{ generados: string[]; noSe: { idea: string; motivo: string }[]; otras: { idea: string }[] }>(`/api/anuncios/${c.id}/accion`, { tipo: "hazlaToda" });
      const partes = [t("generados", { n: r.generados.length })];
      if (r.noSe.length) partes.push(t("noSe", { lista: r.noSe.map((x) => `«${x.idea}»: ${x.motivo}`).join("; ") }));
      if (r.otras.length) partes.push(t("otras", { n: r.otras.length }));
      setAviso({ tipo: r.noSe.length ? "info" : "ok", texto: partes.join(" ") });
      await recargar();
    } catch (e) {
      setAviso({ tipo: "error", texto: e instanceof Error ? e.message : String(e) });
    } finally {
      setOcupado(null);
    }
  }

  return (
    <Seccion titulo={t("titulo")} descripcion={t("descripcion", { nombre: negocio.nombre })}>
      {!marketing.piloto.activo && <p className="text-sm text-tenue">{t("apagado")}</p>}
      <div className="flex flex-wrap gap-2">
        <button type="button" className="boton boton-primario" disabled={ocupado !== null} onClick={() => void campanaDelMes()}>{ocupado === "mes" ? t("armando") : t("campanaDelMes")}</button>
        <Link className="boton" href="/anuncios/semana">{t("apruebaSemana")}</Link>
      </div>
      {aviso && <Aviso tipo={aviso.tipo}>{aviso.texto}</Aviso>}
      {suyas.length > 0 && (
        <ul className="divide-y divide-borde">
          {suyas.map((c) => (
            <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
              <div className="min-w-0">
                <Link className="font-medium hover:underline" href={`/anuncios/${c.id}`}>{c.nombre}</Link>
                <p className="text-xs text-tenue">{t("conVideo", { conVideo: c.conVideo, total: c.conceptos })}</p>
              </div>
              {c.conVideo < c.conceptos && (
                <button type="button" className="boton" disabled={ocupado !== null} onClick={() => void hazlaToda(c)}>{ocupado === c.id ? t("encolando") : t("hazlaToda")}</button>
              )}
            </li>
          ))}
        </ul>
      )}
      {datos && !suyas.length && <p className="text-sm text-tenue">{t("sinCampanas")}</p>}
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" className="size-4" checked={marketing.piloto.activo} onChange={(e) => cambiar((x) => ({ ...x, piloto: { ...x.piloto, activo: e.target.checked } }))} />
        <span>{t("activo")}</span>
      </label>
    </Seccion>
  );
}
