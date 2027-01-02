"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { clientesDe, familias, negocioActivo, type ListaNegocios, type Negocio } from "@/lib/negocios";
import { cambiarNegociosCliente } from "@/lib/perfil-cliente";
import { Icono } from "./iconos-secciones";
import { useNegocios } from "./use-negocios";

/** Se recarga con la marca elegida, sin la que pedía la dirección (`?negocio=`). */
function recargar() {
  const url = new URL(window.location.href);
  if (!url.searchParams.has("negocio")) return window.location.reload();
  url.searchParams.delete("negocio");
  window.location.replace(url);
}

/** El mismo selector en Inicio y en el panel, con los productos y los clientes debajo de su marca. */
export function CambiarNegocio({ lista, enPortada = false }: { lista: ListaNegocios; enPortada?: boolean }) {
  const t = useTranslations("ajustes.selectorNegocio");
  const ruta = usePathname();
  const [pendiente, setPendiente] = useState<string | null>(null);
  const [fallo, setFallo] = useState(false);
  const activo = negocioActivo(lista);
  const opcion = (n: Negocio, nivel: number) => (
    <option key={n.id} value={n.id}>{`${"\u00a0\u00a0".repeat(nivel)}${nivel ? "↳ " : ""}${n.clienteDe ? t("cliente", { nombre: n.nombre }) : n.nombre}`}</option>
  );

  async function activar(id: string) {
    if (pendiente || activo?.id === id) return;
    if (ruta !== "/" && !window.dispatchEvent(new Event("geeper:antes-de-cambiar-negocio", { cancelable: true }))
      && !window.confirm(t("textoPendiente"))) return;
    setFallo(false);
    setPendiente(id);
    try {
      await cambiarNegociosCliente({ accion: "activar", id });
      // Los formularios de otras pantallas toman el perfil al abrirse. Inicio conserva su búsqueda.
      if (ruta !== "/") recargar();
    } catch {
      setFallo(true);
    } finally {
      setPendiente(null);
    }
  }

  return (
    <>
      <select
        id={enPortada ? "negocio-inicio" : "negocio-en-uso"}
        aria-label={enPortada ? t("cambiar") : undefined}
        title={activo?.nombre}
        className={enPortada
          ? "campo min-w-0 cursor-pointer truncate font-semibold text-enlace disabled:cursor-wait disabled:opacity-60 max-sm:flex-1 sm:w-auto! sm:min-w-32 sm:max-w-56"
          : "campo min-w-0 cursor-pointer disabled:cursor-wait disabled:opacity-60"}
        value={pendiente ?? activo?.id}
        disabled={pendiente !== null}
        aria-busy={pendiente !== null}
        onChange={(e) => void activar(e.target.value)}
      >
        {familias(lista).flatMap(({ negocio, productos }) => [
          opcion(negocio, 0),
          ...clientesDe(lista, negocio.id).map((c) => opcion(c, 1)),
          ...productos.flatMap((n) => [opcion(n, 1), ...clientesDe(lista, n.id).map((c) => opcion(c, 2))]),
        ])}
      </select>
      {fallo && <p role="alert" className="col-span-full w-full text-sm text-red-400">{t("error")}</p>}
    </>
  );
}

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
      <CambiarNegocio lista={lista} />
      </>)}
      <Link href="/negocios" aria-current={aqui ? "page" : undefined} title={tDestino("titulo")} className="panel-enlace" onClick={alAbrir}>
        <Icono ruta="/negocios" />
        <span className="panel-nombre">{tDestino("titulo")}</span>
      </Link>
    </div>
  );
}
