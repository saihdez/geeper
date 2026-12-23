"use client";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { familias, negocioActivo } from "@/lib/negocios";
import { cambiarNegociosCliente } from "@/lib/perfil-cliente";
import { Icono } from "./iconos-secciones";
import { useNegocios } from "./use-negocios";

/** Arriba del menú: «Mi negocio» y, con más de una marca, con cuál estás trabajando. */
export function SelectorNegocio({ aqui, alAbrir }: { aqui: boolean; alAbrir: () => void }) {
  const t = useTranslations("ajustes.selectorNegocio");
  const tDestino = useTranslations("destinos.negocio");
  const { lista } = useNegocios();
  const varias = !!lista && lista.negocios.length > 1;
  return (
    <div className="panel-negocio" data-varias={varias || undefined}>
      {varias && (<>
      <label className="etiqueta" htmlFor="negocio-en-uso">{t("trabajandoCon")}</label>
      <select id="negocio-en-uso" className="campo" value={negocioActivo(lista)?.id} onChange={(e) => {
        // Los formularios toman sus valores al abrirse: se recarga para que usen el elegido.
        void cambiarNegociosCliente({ accion: "activar", id: e.target.value }).then(() => window.location.reload(), (err: unknown) => alert(err instanceof Error ? err.message : String(err)));
      }}>
        {familias(lista).flatMap(({ negocio, productos }) => [
          <option key={negocio.id} value={negocio.id}>{negocio.nombre}</option>,
          ...productos.map((n) => <option key={n.id} value={n.id}>{`\u00a0\u00a0↳ ${n.nombre}`}</option>),
        ])}
      </select>
      </>)}
      <Link href="/negocios" aria-current={aqui ? "page" : undefined} title={tDestino("titulo")} className="panel-enlace" onClick={alAbrir}>
        <Icono ruta="/negocios" />
        <span className="panel-nombre">{tDestino("titulo")}</span>
      </Link>
    </div>
  );
}
