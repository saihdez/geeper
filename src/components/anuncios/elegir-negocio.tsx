"use client";
/**
 * «¿De qué negocio es?» y «¿Qué vende?» en el brief: al elegir, la campaña toma la marca, el enlace, las redes,
 * el producto de Dimerso y las afirmaciones de ese negocio (src/lib/marketing/campana.ts). Sólo rellena: lo ya
 * escrito queda.
 */
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useState } from "react";
import type { Negocio } from "@/lib/negocios";
import type { MarketingNegocio } from "@/lib/marketing/esquema";
import { aplicarNegocio } from "@/lib/marketing/campana";
import { Aviso, pedir, useSondeo } from "../comun";
import type { Ctx } from "./campana";
import { Campo } from "./ui";

export interface NegocioConMarketing {
  negocio: Negocio;
  marketing: MarketingNegocio;
}

export function useNegociosMarketing() {
  return useSondeo<{ negocios: NegocioConMarketing[] }>("/api/negocios/marketing", 60_000, undefined, { recordar: true });
}

export function ElegirNegocio({ ctx }: { ctx: Ctx }) {
  const t = useTranslations("anuncios.negocio");
  const { datos } = useNegociosMarketing();
  const [error, setError] = useState<string | null>(null);
  const b = ctx.datos.brief;
  const lista = datos?.negocios ?? [];
  const actual = lista.find((x) => x.negocio.id === b.negocioId) ?? null;

  async function elegir(negocioId: string, productoId: string | null) {
    setError(null);
    if (!negocioId) {
      ctx.cambiar((d) => ({ ...d, brief: { ...d.brief, negocioId: null, productoNegocio: null } }));
      return;
    }
    try {
      // Lo último guardado, no lo de hace un minuto.
      const r = await pedir<NegocioConMarketing>(`/api/negocios/marketing?negocio=${encodeURIComponent(negocioId)}`);
      ctx.cambiar((d) => aplicarNegocio(d, r.negocio, r.marketing, productoId));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }

  if (datos && !lista.length) {
    return <p className="text-sm text-tenue lg:col-span-2">{t.rich("sinNegocios", { enlace: (c) => <Link className="underline" href="/negocios">{c}</Link> })}</p>;
  }
  const productos = actual?.marketing.catalogo.filter((p) => p.activo) ?? [];
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:col-span-2">
      <Campo etiqueta={t("cual")}>
        <select className="campo" value={b.negocioId ?? ""} onChange={(e) => void elegir(e.target.value, null)}>
          <option value="">{t("ninguno")}</option>
          {lista.map((x) => <option key={x.negocio.id} value={x.negocio.id}>{x.negocio.nombre}</option>)}
        </select>
      </Campo>
      {actual && (
        <Campo etiqueta={t("queVende")}>
          {productos.length ? (
            <select className="campo" value={b.productoNegocio ?? ""} onChange={(e) => void elegir(actual.negocio.id, e.target.value || null)}>
              <option value="">{t("todo")}</option>
              {productos.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}
            </select>
          ) : (
            <p className="py-2 text-sm text-tenue">{t.rich("sinCatalogo", { enlace: (c) => <Link className="underline" href={`/negocios/marketing?negocio=${actual.negocio.id}`}>{c}</Link> })}</p>
          )}
        </Campo>
      )}
      {error && <div className="sm:col-span-2"><Aviso tipo="error">{error}</Aviso></div>}
    </div>
  );
}
