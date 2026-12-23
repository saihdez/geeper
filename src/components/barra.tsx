"use client";
/**
 * Panel de la izquierda: todas las secciones a un clic, cada una con su icono, y marca en la que estás.
 *
 * - En una pantalla ancha queda fijo a la izquierda. El botón de arriba lo cierra (quedan sólo los
 *   iconos, con el nombre al pasar el ratón) o lo vuelve a abrir; se recuerda (src/lib/panel.ts).
 * - En un teléfono es una franja arriba con el botón de menú, «Geeper» y la lupa; el menú abre las
 *   secciones encima de la página y se cierra al elegir una, con Escape o tocando fuera.
 * Los estilos están en globals.css («Panel de la izquierda»).
 */
import { BotonActualizar } from "@/components/actualizar-geeper";
import { useSondeo } from "@/components/comun";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useId, useState, useSyncExternalStore } from "react";
import { Icono, IconoMenu, IconoPanel } from "@/components/iconos-secciones";
import { BotonCuentanos } from "@/components/dialogo-opinion";
import { AccionesGlobales, useEsAncha } from "@/components/cabecera";
import { AvisoMotor } from "@/components/motor";
import { Paleta } from "@/components/paleta";
import { SelectorNegocio } from "@/components/selector-negocio";
import { destinoActual, destinosDe, GRUPOS, type GrupoDestino } from "@/lib/destinos";
import { CLAVE_PANEL } from "@/lib/panel";
import { useTextoDestino } from "@/i18n/destinos";
import { useTranslations } from "next-intl";

const AL_PLEGAR = "geeper-panel";

function suscribir(avisar: () => void) {
  window.addEventListener(AL_PLEGAR, avisar);
  return () => window.removeEventListener(AL_PLEGAR, avisar);
}
const estaCerrado = () => document.documentElement.dataset.panel === "cerrado";

function plegar(cerrar: boolean) {
  document.documentElement.dataset.panel = cerrar ? "cerrado" : "abierto";
  try {
    localStorage.setItem(CLAVE_PANEL, cerrar ? "cerrado" : "abierto");
  } catch {
    // Sin almacenamiento (modo privado estricto): vale para esta visita.
  }
  window.dispatchEvent(new Event(AL_PLEGAR));
}

export function Barra({ donde = null }: { donde?: string | null }) {
  const ruta = usePathname() ?? "/";
  const t = useTranslations("barra");
  const tGrupo = useTranslations("grupos");
  const texto = useTextoDestino();
  const idSecciones = useId();
  const cerrado = useSyncExternalStore(suscribir, estaCerrado, () => false);
  const ancha = useEsAncha();
  // En el teléfono, el menú está abierto en la página donde se abrió: al ir a otra se cierra solo.
  const [abiertoEn, setAbiertoEn] = useState<string | null>(null);
  const menuAbierto = abiertoEn === ruta;
  // Cuántas tareas corren o esperan: la insignia de «En marcha».
  const { datos: activos } = useSondeo<{ trabajos: { estado: string }[] }>("/api/trabajos/activos", (d) => (d?.trabajos.length ? 5000 : 30_000), ["trabajos"], { recordar: true });
  const enMarcha = activos?.trabajos.filter((t) => t.estado === "corriendo" || t.estado === "pendiente").length ?? 0;
  // Los grupos que la persona abrió a mano, por página: al ir a otra vuelve a abrirse sólo el de esa página.
  const [abiertos, setAbiertos] = useState<{ ruta: string; grupos: GrupoDestino[] }>({ ruta: "", grupos: [] });

  useEffect(() => {
    if (!menuAbierto) return;
    const tecla = (e: KeyboardEvent) => e.key === "Escape" && setAbiertoEn(null);
    window.addEventListener("keydown", tecla);
    return () => window.removeEventListener("keydown", tecla);
  }, [menuAbierto]);

  // Una app Craft abierta ocupa toda la ventana y trae su propia barra para volver.
  if (ruta.startsWith("/media/")) return null;
  const actual = destinoActual(ruta);

  function menuSecciones() {
    return (
      <nav id={idSecciones} aria-label={t("secciones")} className="panel-secciones">
        <SelectorNegocio />
        <BotonActualizar alAbrir={() => setAbiertoEn(null)} />
        {GRUPOS.map((id) => {
          const g = { id, titulo: tGrupo(id) };
          const items = destinosDe(g.id);
          const hayActual = actual?.grupo === g.id;
          // «Inicio» y los de un solo enlace van a la vista; el resto se pliega, salvo el grupo donde estás y con el panel cerrado (sólo iconos).
          const plegable = g.id !== "inicio" && items.length > 1;
          const manual = abiertos.ruta === ruta && abiertos.grupos.includes(g.id);
          const abierto = !plegable || cerrado || hayActual || manual;
          const idLista = `${idSecciones}-${g.id}`;
          return (
            <div key={g.id} className="panel-grupo" data-grupo={g.id}>
              {plegable && (
                <button type="button" className="panel-grupo-titulo" aria-expanded={abierto} aria-controls={idLista} disabled={hayActual || cerrado}
                  onClick={() => setAbiertos((a) => {
                    const base = a.ruta === ruta ? a.grupos : [];
                    return { ruta, grupos: base.includes(g.id) ? base.filter((x) => x !== g.id) : [...base, g.id] };
                  })}>
                  <span>{g.titulo}</span>
                  <span aria-hidden="true">{abierto ? "▾" : "▸"}</span>
                </button>
              )}
              <ul id={idLista} hidden={!abierto}>
                {items.map((d) => {
                  const aqui = actual?.ruta === d.ruta;
                  return (
                    <li key={d.ruta}>
                      <Link href={d.ruta} aria-current={aqui ? "page" : undefined} title={cerrado ? texto(d).titulo : undefined}
                        className="panel-enlace" onClick={() => setAbiertoEn(null)}>
                        <Icono ruta={d.seccion ?? d.ruta} />
                        <span className="panel-nombre">{texto(d).titulo}</span>
                        {d.ruta === "/trabajos" && enMarcha > 0 && <span className="panel-insignia">{enMarcha}</span>}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          );
        })}
        {destinosDe("pie").map((d) => (
          <Link key={d.ruta} href={d.ruta} aria-current={actual?.ruta === d.ruta ? "page" : undefined} title={cerrado ? texto(d).titulo : undefined}
            className="panel-enlace" onClick={() => setAbiertoEn(null)}>
            <Icono ruta={d.seccion ?? d.ruta} />
            <span className="panel-nombre">{texto(d).titulo}</span>
          </Link>
        ))}
        <BotonCuentanos alAbrir={() => setAbiertoEn(null)} />
      </nav>
    );
  }

  return (
    <>
      <a href="#contenido" className="sr-only focus:not-sr-only focus:fixed focus:left-2 focus:top-2 focus:z-50 focus:rounded focus:bg-panel focus:px-3 focus:py-2">
        {t("saltar")}
      </a>
      <header className="panel-lateral" data-menu={menuAbierto ? "abierto" : undefined}>
        <div className="panel-cabeza">
          <button type="button" className="panel-menu" aria-expanded={menuAbierto} aria-controls={idSecciones}
            aria-label={menuAbierto ? t("cerrarMenu") : t("abrirMenu")} onClick={() => setAbiertoEn(menuAbierto ? null : ruta)}>
            <IconoMenu abierto={menuAbierto} />
          </button>
          <Link href="/" className="panel-marca">
            Geeper
            {/* Cuál Geeper es (Windows, Linux, Mac o En vivo): con varios en la misma PC se distinguen. */}
            {donde && <span className="ml-1.5 rounded bg-[rgb(var(--tinta)/.08)] px-1.5 py-0.5 align-middle text-[11px] font-medium text-tenue">{donde}</span>}
          </Link>
          {/* En pantallas anchas el buscador va en el encabezado (cabecera.tsx), salvo en una app a pantalla completa. */}
          {(!ancha || ruta.startsWith("/media/")) && <Paleta claseBoton="panel-lupa" />}
          {/* En el teléfono, el asistente, los avisos, el modo y la configuración van aquí (cabecera.tsx). */}
          {!ancha && <div className="ml-auto"><AccionesGlobales compacta /></div>}
          <button type="button" className="panel-plegar" aria-expanded={!cerrado} aria-controls={idSecciones}
            aria-label={cerrado ? t("mostrarPanel") : t("ocultarPanel")} title={cerrado ? t("mostrarPanel") : t("ocultarPanel")}
            onClick={() => plegar(!cerrado)}>
            <IconoPanel abierto={!cerrado} />
          </button>
        </div>
        {menuSecciones()}
      </header>
      {menuAbierto && <div className="panel-fondo" aria-hidden="true" onClick={() => setAbiertoEn(null)} />}
      {/* El aviso del motor queda en su lugar (no flota): fijo arriba taparía la página al bajar. */}
      <AvisoMotor />
    </>
  );
}
