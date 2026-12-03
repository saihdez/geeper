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
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useId, useState, useSyncExternalStore } from "react";
import { Icono, IconoMenu, IconoPanel } from "@/components/iconos-secciones";
import { AvisoMotor } from "@/components/motor";
import { Paleta } from "@/components/paleta";
import { DESTINOS, destinoActual } from "@/lib/destinos";
import { CLAVE_PANEL } from "@/lib/panel";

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

export function Barra() {
  const ruta = usePathname() ?? "/";
  const idSecciones = useId();
  const cerrado = useSyncExternalStore(suscribir, estaCerrado, () => false);
  // En el teléfono, el menú está abierto en la página donde se abrió: al ir a otra se cierra solo.
  const [abiertoEn, setAbiertoEn] = useState<string | null>(null);
  const menuAbierto = abiertoEn === ruta;

  useEffect(() => {
    if (!menuAbierto) return;
    const tecla = (e: KeyboardEvent) => e.key === "Escape" && setAbiertoEn(null);
    window.addEventListener("keydown", tecla);
    return () => window.removeEventListener("keydown", tecla);
  }, [menuAbierto]);

  // Una app Craft abierta ocupa toda la ventana y trae su propia barra para volver.
  if (ruta.startsWith("/media/")) return null;
  const actual = destinoActual(ruta);

  return (
    <>
      <a href="#contenido" className="sr-only focus:not-sr-only focus:fixed focus:left-2 focus:top-2 focus:z-50 focus:rounded focus:bg-panel focus:px-3 focus:py-2">
        Saltar al contenido
      </a>
      <header className="panel-lateral" data-menu={menuAbierto ? "abierto" : undefined}>
        <div className="panel-cabeza">
          <button type="button" className="panel-menu" aria-expanded={menuAbierto} aria-controls={idSecciones}
            aria-label={menuAbierto ? "Cerrar el menú" : "Abrir el menú"} onClick={() => setAbiertoEn(menuAbierto ? null : ruta)}>
            <IconoMenu abierto={menuAbierto} />
          </button>
          <Link href="/" className="panel-marca">Geeper</Link>
          <Paleta claseBoton="panel-lupa" />
          <button type="button" className="panel-plegar" aria-expanded={!cerrado} aria-controls={idSecciones}
            aria-label={cerrado ? "Mostrar el panel" : "Ocultar el panel"} title={cerrado ? "Mostrar el panel" : "Ocultar el panel"}
            onClick={() => plegar(!cerrado)}>
            <IconoPanel abierto={!cerrado} />
          </button>
        </div>
        <nav id={idSecciones} aria-label="Secciones" className="panel-secciones">
          <ul>
            {DESTINOS.map((d) => {
              const aqui = actual?.ruta === d.ruta;
              return (
                <li key={d.ruta}>
                  <Link href={d.ruta} aria-current={aqui ? "page" : undefined} title={cerrado ? d.titulo : undefined}
                    className="panel-enlace" onClick={() => setAbiertoEn(null)}>
                    <Icono ruta={d.ruta} />
                    <span className="panel-nombre">{d.titulo}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
      </header>
      {menuAbierto && <div className="panel-fondo" aria-hidden="true" onClick={() => setAbiertoEn(null)} />}
      {/* El aviso del motor queda en su lugar (no flota): fijo arriba taparía la página al bajar. */}
      <AvisoMotor />
    </>
  );
}
