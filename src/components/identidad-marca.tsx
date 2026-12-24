"use client";
/** Con qué identidad trabaja una marca: la suya, la de otra marca o una aparte. */
import { useTranslations } from "next-intl";
import { useState } from "react";
import { useFraseServidor } from "@/i18n/textos";
import { identidadesPosibles, type Negocio } from "@/lib/negocios";
import { cambiarNegociosCliente } from "@/lib/perfil-cliente";
import { Aviso, useSondeo } from "./comun";
import type { FilaPlantilla } from "./editor-plantilla";
import { useNegocios } from "./use-negocios";

/** El nombre de la identidad que usa cada marca, si no es la suya. */
export function useIdentidades() {
  const fr = useFraseServidor();
  const { lista } = useNegocios();
  const { datos } = useSondeo<{ plantillas: FilaPlantilla[] }>("/api/plantillas", 600_000);
  const sueltas = datos?.plantillas.filter((p) => !p.negocio).map((p) => ({ id: p.slug, nombre: fr(p.nombre) })) ?? [];
  const nombre = (id: string | undefined) => (id ? (lista?.negocios.find((n) => n.id === id)?.nombre ?? sueltas.find((s) => s.id === id)?.nombre) : undefined);
  return { lista, sueltas, nombre };
}

export function ElegirIdentidad({ negocio }: { negocio: Negocio }) {
  const t = useTranslations("ajustes.identidad");
  const { lista, sueltas } = useIdentidades();
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!lista) return null;
  const marcas = identidadesPosibles(lista, negocio.id);
  const laUsan = lista.negocios.filter((n) => n.identidad === negocio.id).map((n) => n.nombre);

  async function elegir(identidad: string | null) {
    setOcupado(true);
    setError(null);
    try {
      await cambiarNegociosCliente({ accion: "identidad", id: negocio.id, identidad });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setOcupado(false);
    }
  }

  if (laUsan.length) return <p className="text-sm text-tenue">{t("laUsan", { n: laUsan.length, marcas: laUsan.join(", ") })}</p>;
  return (
    <div className="space-y-1">
      <label className="block text-sm">
        <span className="etiqueta">{t("pregunta")}</span>
        <select className="campo" value={negocio.identidad ?? ""} disabled={ocupado} onChange={(e) => void elegir(e.target.value || null)}>
          <option value="">{t("suya")}</option>
          {marcas.length > 0 && <optgroup label={t("deMarcas")}>{marcas.map((n) => <option key={n.id} value={n.id}>{n.nombre}</option>)}</optgroup>}
          {sueltas.length > 0 && <optgroup label={t("aparte")}>{sueltas.map((s) => <option key={s.id} value={s.id}>{s.nombre}</option>)}</optgroup>}
        </select>
      </label>
      <p className="text-xs text-tenue">{negocio.identidad ? t("comparte") : t("ayuda")}</p>
      {error && <Aviso tipo="error">{error}</Aviso>}
    </div>
  );
}
