"use client";
import { useTranslations } from "next-intl";
import { familias, negocioActivo } from "@/lib/negocios";
import { cambiarNegociosCliente } from "@/lib/perfil-cliente";
import { useNegocios } from "./use-negocios";

/** Con más de un negocio: con cuál estás trabajando, a la vista en el menú. */
export function SelectorNegocio() {
  const t = useTranslations("ajustes.selectorNegocio");
  const { lista } = useNegocios();
  if (!lista || lista.negocios.length < 2) return null;
  return (
    <label className="panel-negocio">
      <span className="etiqueta">{t("trabajandoCon")}</span>
      <select className="campo" value={negocioActivo(lista)?.id} onChange={(e) => {
        // Los formularios toman sus valores al abrirse: se recarga para que usen el elegido.
        void cambiarNegociosCliente({ accion: "activar", id: e.target.value }).then(() => window.location.reload(), (err: unknown) => alert(err instanceof Error ? err.message : String(err)));
      }}>
        {familias(lista).flatMap(({ negocio, productos }) => [
          <option key={negocio.id} value={negocio.id}>{negocio.nombre}</option>,
          ...productos.map((n) => <option key={n.id} value={n.id}>{`\u00a0\u00a0↳ ${n.nombre}`}</option>),
        ])}
      </select>
    </label>
  );
}
