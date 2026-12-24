"use client";
/**
 * En la web (src/lib/web.ts), las páginas con una parte variable se exportan una sola vez con un marcador:
 * esta pieza lee el valor real de la dirección y monta la página de siempre con él. En la PC no se usa.
 */
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { useTranslations } from "next-intl";
import { AbrirEnFilmcraft } from "./abrir-filmcraft";
import { Campana } from "./anuncios/campana";
import { Aviso } from "./comun";
import { JuegoConsola } from "./consola";
import { Cuentas } from "./cuentas";
import { DesdeFormulario } from "./invitacion-desde-formulario";
import { Negocios } from "./negocios";
import { EditorProyecto } from "./editor-proyecto";
import { InvitacionAMano } from "./invitacion-a-mano";
import { EditarInvitacion, VistaInvitacion } from "./invitaciones";
import { Juego } from "./juego";
import { AppCraftAbierta } from "./media";
import { DisenadorWeb } from "./disenador-web";
import { VistaWeb } from "./webs";
import { valorDeRuta } from "@/lib/web";

const PAGINAS = {
  proyecto: { patron: "/proyectos/*", pintar: (v: string) => <EditorProyecto id={v} /> },
  filmcraft: { patron: "/proyectos/*/filmcraft", pintar: (v: string) => <AbrirEnFilmcraft proyectoId={v} /> },
  campana: { patron: "/anuncios/*", pintar: (v: string) => <Campana key={v} id={v} /> },
  juego: { patron: "/juegos/*", pintar: (v: string) => <Juego id={v} /> },
  consola: { patron: "/juegos/consola/*", pintar: (v: string) => <JuegoConsola id={v} /> },
  invitacion: { patron: "/invitaciones/*", pintar: (v: string) => <VistaInvitacion slug={v} /> },
  "invitacion-editar": { patron: "/invitaciones/*/editar", pintar: (v: string) => <EditarInvitacion slug={v} /> },
  "invitacion-a-mano": { patron: "/invitaciones/*/a-mano", pintar: (v: string) => <InvitacionAMano slug={v} /> },
  web: { patron: "/webs/*", pintar: (v: string) => <VistaWeb key={v} id={v} /> },
  "web-disenar": { patron: "/webs/*/disenar", pintar: (v: string) => <DisenadorWeb key={v} id={v} /> },
  "media-app": { patron: "/media/*", pintar: (v: string) => <AppCraftWeb app={v} /> },
} as const;

export type PaginaConValor = keyof typeof PAGINAS;

export function PaginaWeb({ tipo }: { tipo: PaginaConValor }) {
  const t = useTranslations("editor.paginaWeb");
  // En el HTML exportado no hay dirección real: se lee al hidratar (sin diferencias entre servidor y navegador).
  const pathname = useSyncExternalStore(sinCambios, () => window.location.pathname, () => null);
  if (pathname === null) return null;
  const valor = valorDeRuta(pathname, PAGINAS[tipo].patron);
  if (valor === null) return <Aviso tipo="error">{t("direccionNoExiste")}</Aviso>;
  return PAGINAS[tipo].pintar(valor);
}

/** Cuentas lee el resultado de conectar una red de los parámetros de la dirección. */
export function CuentasWeb() {
  const q = useParametros();
  if (!q) return null;
  return <Cuentas ok={q.get("ok")} error={q.get("error")} aviso={q.get("aviso")} para={q.get("para")} />;
}

/** Una app Craft: nombre y versión instalada vienen del motor (en la PC los lee la página en el servidor). */
function AppCraftWeb({ app }: { app: string }) {
  const t = useTranslations("editor.paginaWeb");
  const [a, setA] = useState<{ nombre: string; instalada: string | null } | null | undefined>(undefined);
  useEffect(() => {
    fetch("/api/media")
      .then((r) => (r.ok ? r.json() : []))
      .then((lista: { app: string; nombre: string; instalada: string | null }[]) => setA(lista.find((x) => x.app === app) ?? null))
      .catch(() => setA(null));
  }, [app]);
  if (a === undefined) return null;
  if (a === null) return <Aviso tipo="error">{t("appNoExiste")}</Aviso>;
  return <AppCraftAbierta app={app} nombre={a.nombre} version={a.instalada} />;
}

/** «Mi negocio» con «?nueva»: abre el formulario de un estilo nuevo. */
export function NegociosWeb() {
  const q = useParametros();
  return q ? <Negocios nuevoEstilo={q.has("nueva")} /> : null;
}

/** Nueva invitación desde un Google Form («?formulario=<id>») o desde cero. */
export function NuevaInvitacionWeb({ desdeCero }: { desdeCero: React.ReactNode }) {
  const q = useParametros();
  if (!q) return null;
  const formulario = q.get("formulario");
  return formulario ? <DesdeFormulario id={formulario} /> : <>{desdeCero}</>;
}

/** La dirección no cambia sin recargar la página (las páginas de la web navegan con recarga o con <Link>). */
const sinCambios = () => () => {};

function useParametros(): URLSearchParams | null {
  const search = useSyncExternalStore(sinCambios, () => window.location.search, () => null);
  return useMemo(() => (search === null ? null : new URLSearchParams(search)), [search]);
}
