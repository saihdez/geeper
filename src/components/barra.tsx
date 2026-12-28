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
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useId, useRef, useState, useSyncExternalStore } from "react";
import { Icono, IconoMenu, IconoPanel } from "@/components/iconos-secciones";
import { AccionesGlobales, useEsAncha } from "@/components/cabecera";
import { AvisoMotor } from "@/components/motor";
import { Paleta } from "@/components/paleta";
import { SelectorNegocio } from "@/components/selector-negocio";
import { VerIslote } from "@/components/islote";
import { VerTv } from "@/components/ver-tv";
import { destinoActual, destinosDe, entradaDe, GRUPOS, type GrupoDestino } from "@/lib/destinos";
import { CLAVE_PANEL } from "@/lib/panel";
import { ES_WEB } from "@/lib/web";
import { useNombreEnMenu } from "@/i18n/destinos";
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

export function Barra({ donde = null, tele = false }: { donde?: string | null; tele?: boolean }) {
  const ruta = usePathname() ?? "/";
  const t = useTranslations("barra");
  const tGrupo = useTranslations("grupos");
  const nombre = useNombreEnMenu();
  const idSecciones = useId();
  const cerrado = useSyncExternalStore(suscribir, estaCerrado, () => false);
  const ancha = useEsAncha();
  // En el teléfono, el menú está abierto en la página donde se abrió: al ir a otra se cierra solo.
  const [abiertoEn, setAbiertoEn] = useState<string | null>(null);
  const menuAbierto = !ancha && abiertoEn === ruta;
  const botonMenu = useRef<HTMLButtonElement>(null);
  // Todas las herramientas están a la vista hasta que la persona pliega un grupo.
  const [plegados, setPlegados] = useState<GrupoDestino[]>([]);

  useEffect(() => {
    if (!menuAbierto) return;
    const nav = document.getElementById(idSecciones);
    const contenido = document.getElementById("contenido");
    const anterior = contenido?.inert;
    if (contenido) contenido.inert = true;
    nav?.querySelector<HTMLElement>('[aria-current="page"], a[href], select')?.focus({ preventScroll: true });
    const tecla = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented || document.querySelector("dialog[open]")) return;
      setAbiertoEn(null);
      botonMenu.current?.focus();
    };
    window.addEventListener("keydown", tecla);
    return () => {
      if (contenido) contenido.inert = !!anterior;
      window.removeEventListener("keydown", tecla);
    };
  }, [menuAbierto, idSecciones]);

  // Una app Craft abierta ocupa toda la ventana y trae su propia barra para volver.
  if (ruta.startsWith("/media/")) return null;
  const actual = entradaDe(destinoActual(ruta));

  function menuSecciones() {
    return (
      <nav id={idSecciones} aria-label={t("secciones")} className="panel-secciones">
        <SelectorNegocio aqui={actual?.id === "negocio"} alAbrir={() => setAbiertoEn(null)} />
        <BotonActualizar alAbrir={() => setAbiertoEn(null)} />
        {GRUPOS.map((id) => {
          const g = { id, titulo: tGrupo(id) };
          const items = destinosDe(g.id);
          const hayActual = actual?.grupo === g.id;
          const plegable = g.id !== "inicio" && items.length > 1;
          // El destino actual siempre se ve. Con sólo iconos no hay botones de grupo.
          const fijo = hayActual || (ancha && cerrado);
          const abierto = fijo || !plegados.includes(g.id);
          const idLista = `${idSecciones}-${g.id}`;
          return (
            <div key={g.id} className="panel-grupo" data-grupo={g.id}>
              {plegable && (
                <button type="button" className="panel-grupo-titulo" aria-expanded={abierto} aria-controls={idLista} disabled={fijo}
                  onClick={() => setPlegados((lista) => lista.includes(g.id) ? lista.filter((x) => x !== g.id) : [...lista, g.id])}>
                  <span>{g.titulo}</span>
                  <span aria-hidden="true">{abierto ? "▾" : "▸"}</span>
                </button>
              )}
              <ul id={idLista} hidden={!abierto}>
                {items.map((d) => {
                  const aqui = actual?.ruta === d.ruta;
                  return (
                    <li key={d.ruta}>
                      <Link href={d.ruta} aria-current={aqui ? "page" : undefined} title={cerrado ? nombre(d) : undefined}
                        className="panel-enlace" onClick={() => setAbiertoEn(null)}>
                        <Icono ruta={d.seccion ?? d.ruta} />
                        <span className="panel-nombre">{nombre(d)}</span>
                      </Link>
                    </li>
                  );
                })}
                {tele && g.id === "inicio" && <li><VerTv cerrado={cerrado} alAbrir={() => setAbiertoEn(null)} /></li>}
                {!ES_WEB && g.id === "inicio" && <VerIslote cerrado={cerrado} alAbrir={() => setAbiertoEn(null)} />}
              </ul>
            </div>
          );
        })}
        {destinosDe("pie").map((d) => (
          <Link key={d.ruta} href={d.ruta} aria-current={actual?.ruta === d.ruta ? "page" : undefined} title={cerrado ? nombre(d) : undefined}
            className="panel-enlace" onClick={() => setAbiertoEn(null)}>
            <Icono ruta={d.seccion ?? d.ruta} />
            <span className="panel-nombre">{nombre(d)}</span>
          </Link>
        ))}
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
          <button ref={botonMenu} type="button" className="panel-menu" aria-expanded={menuAbierto} aria-controls={idSecciones}
            aria-label={menuAbierto ? t("cerrarMenu") : t("abrirMenu")} onClick={() => setAbiertoEn(menuAbierto ? null : ruta)}>
            <IconoMenu abierto={menuAbierto} />
          </button>
          <Link href="/" className="panel-marca" onClick={() => setAbiertoEn(null)}>
            Geeper
            {/* Cuál Geeper es (Windows, Linux, Mac o En vivo): con varios en la misma PC se distinguen. */}
            {donde && <span className="ml-1.5 rounded bg-[rgb(var(--tinta)/.08)] max-[430px]:sr-only px-1.5 py-0.5 align-middle text-[11px] font-medium text-tenue">{donde}</span>}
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
      {menuAbierto && <div className="panel-fondo" aria-hidden="true" onClick={() => { setAbiertoEn(null); botonMenu.current?.focus(); }} />}
      {/* El aviso del motor queda en su lugar (no flota): fijo arriba taparía la página al bajar. */}
      <AvisoMotor />
    </>
  );
}
