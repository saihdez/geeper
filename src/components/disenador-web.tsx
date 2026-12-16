"use client";
/**
 * «Diseñar a mano»: arrastrar y soltar con GrapesJS (BSD-3, sin nube, telemetría apagada). Los paneles
 * del editor se montan en la interfaz de Geeper; el estilo de la web (letras y colores) es el kit global
 * y se cambia aquí mismo. Guarda solo, un momento después de cada cambio.
 */
import "grapesjs/dist/css/grapes.min.css";
import "./disenador-web.css";
import type { Editor, ProjectData } from "grapesjs";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { ESTILOS } from "@/lib/webs/catalogo";
import { cuentaRegresiva } from "@/lib/webs/disenador-cuenta";
import { DISPOSITIVOS, MENSAJES_ES, sectores, type IdDispositivo } from "@/lib/webs/disenador-config";
import type { Bloque } from "@/lib/webs/diseno";
import { TEMAS, type IdTema, type Web } from "@/lib/webs/esquema";
import { Aviso, pedir } from "./comun";
import { AsistenteIa } from "./disenador-ia";

interface Abrir {
  web: Web;
  proyecto: ProjectData | null;
  inicial: string | null;
  bloques: Bloque[];
  familias: string[];
  plantillas: PlantillaLista[];
}

interface PlantillaLista {
  id: string;
  nombre: string;
  descripcion: string;
  recomendada: boolean;
  html: string;
  css: string;
}

type Estado = "cargando" | "guardado" | "pendiente" | "guardando" | "error";
const ESPERA_GUARDAR = 1200;
const mensaje = (e: unknown) => (e instanceof Error ? e.message : String(e));
const PANTALLA_ANGOSTA = "(max-width: 1023px)";
const escucharPantalla = (aviso: () => void) => {
  const m = matchMedia(PANTALLA_ANGOSTA);
  m.addEventListener("change", aviso);
  return () => m.removeEventListener("change", aviso);
};

export function DisenadorWeb({ id }: { id: string }) {
  const router = useRouter();
  const lienzo = useRef<HTMLDivElement>(null);
  const bloques = useRef<HTMLDivElement>(null);
  const capas = useRef<HTMLDivElement>(null);
  const estilos = useRef<HTMLDivElement>(null);
  const clases = useRef<HTMLDivElement>(null);
  const ajustes = useRef<HTMLDivElement>(null);
  const editorRef = useRef<Editor | null>(null);
  const guardarYa = useRef<() => Promise<void>>(async () => {});
  const versionHoja = useRef(0);
  const [web, setWeb] = useState<Web | null>(null);
  const [estado, setEstado] = useState<Estado>("cargando");
  const [falla, setFalla] = useState<string | null>(null);
  const [izquierda, setIzquierda] = useState<"plantillas" | "agregar" | "capas">("agregar");
  const [plantillas, setPlantillas] = useState<PlantillaLista[]>([]);
  const [derecha, setDerecha] = useState<"estilo" | "ajustes" | "web">("estilo");
  const [dispositivo, setDispositivo] = useState<IdDispositivo>("computadora");
  const [editorListo, setEditorListo] = useState<Editor | null>(null);
  const [hayElegida, setHayElegida] = useState(false);
  const angosta = useSyncExternalStore(escucharPantalla, () => matchMedia(PANTALLA_ANGOSTA).matches, () => false);

  useEffect(() => {
    if (matchMedia(PANTALLA_ANGOSTA).matches) return;
    let editor: Editor | null = null;
    let cancelado = false;
    let pendiente: ProjectData | null = null;
    let reloj: ReturnType<typeof setTimeout> | undefined;

    async function enviar() {
      clearTimeout(reloj);
      if (!editor || !pendiente) return;
      const proyecto = pendiente;
      pendiente = null;
      setEstado("guardando");
      try {
        await pedir(`/api/webs/${id}/diseno`, {
          method: "PUT",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ proyecto, html: editor.getHtml(), css: editor.getCss() ?? "" }),
        });
        setEstado(pendiente ? "pendiente" : "guardado");
        setFalla(null);
      } catch (e) {
        pendiente ??= proyecto;
        setEstado("error");
        setFalla(`No se pudo guardar: ${mensaje(e)}`);
      }
    }
    guardarYa.current = enviar;

    void (async () => {
      try {
        const [{ default: grapesjs }, { default: fondos }, { default: lectorCss }, datos] = await Promise.all([
          import("grapesjs"),
          import("grapesjs-style-bg"),
          // El lector del navegador pierde `background`, `border` o `font` con var(--…): éste los deja como están.
          import("grapesjs-parser-postcss"),
          pedir<Abrir>(`/api/webs/${id}/diseno`),
        ]);
        if (cancelado || !lienzo.current) return;
        setWeb(datos.web);
        setPlantillas(datos.plantillas);
        if (new URLSearchParams(location.search).has("plantillas")) setIzquierda("plantillas");
        editor = grapesjs.init({
          container: lienzo.current,
          height: "100%",
          width: "auto",
          telemetry: false,
          noticeOnUnload: false,
          projectData: datos.proyecto ?? { pages: [{ component: datos.inicial ?? "" }] },
          storageManager: { type: "geeper", autoload: false, autosave: true, stepsBeforeSave: 1 },
          i18n: { locale: "es", detectLocale: false, localeFallback: "en", messages: { es: MENSAJES_ES } },
          panels: { defaults: [] },
          blockManager: { appendTo: bloques.current!, blocks: [] },
          layerManager: { appendTo: capas.current! },
          styleManager: { appendTo: estilos.current!, sectors: sectores(datos.familias) },
          selectorManager: { appendTo: clases.current!, componentFirst: true },
          traitManager: { appendTo: ajustes.current! },
          deviceManager: { devices: DISPOSITIVOS.map((d) => ({ ...d })) },
          assetManager: { upload: `/api/webs/${id}/medios`, uploadName: "archivos", multiUpload: true, autoAdd: true },
          canvas: { styles: [`/api/webs/${id}/hoja`] },
          parser: { optionsHtml: { allowScripts: false } },
          plugins: [
            (ed) => lectorCss(ed, {}),
            (ed) => fondos(ed, {}),
            cuentaRegresiva,
            (ed) =>
              ed.Storage.add("geeper", {
                async load() {
                  return {};
                },
                async store(proyecto) {
                  pendiente = proyecto as ProjectData;
                  setEstado("pendiente");
                  clearTimeout(reloj);
                  reloj = setTimeout(() => void enviar(), ESPERA_GUARDAR);
                },
              }),
          ],
        });
        editorRef.current = editor;
        editor.on("load", () => {
          // El cuerpo se exporta sin su etiqueta: su estilo se perdería. El fondo va en las secciones.
          editor?.getWrapper()?.set({ stylable: false });
          if (!cancelado) {
            setEstado("guardado");
            setEditorListo(editor);
            // Sin pieza elegida, GrapesJS deja a la vista los valores de la última: mejor una indicación.
            editor?.on("component:toggled", () => setHayElegida(!!editor?.getSelected()));
          }
        });
        for (const b of datos.bloques) {
          editor.Blocks.add(b.id, { label: b.nombre, category: b.categoria, content: b.html, activate: b.activar, select: true });
        }
        const imagenes = await pedir<{ data: { src: string; name: string }[] }>(`/api/webs/${id}/medios`).catch(() => ({ data: [] }));
        editor.Assets.add(imagenes.data);
      } catch (e) {
        if (!cancelado) {
          setEstado("error");
          setFalla(mensaje(e));
        }
      }
    })();

    const alSalir = (e: BeforeUnloadEvent) => {
      if (pendiente) e.preventDefault();
    };
    addEventListener("beforeunload", alSalir);
    return () => {
      cancelado = true;
      removeEventListener("beforeunload", alSalir);
      void enviar().finally(() => editor?.destroy());
      editorRef.current = null;
      setEditorListo(null);
    };
  }, [id]);

  function verEn(d: IdDispositivo) {
    setDispositivo(d);
    editorRef.current?.setDevice(d);
  }

  function refrescarHoja() {
    const link = editorRef.current?.Canvas.getDocument()?.querySelector<HTMLLinkElement>(`link[href*="/api/webs/${id}/hoja"]`);
    if (link) link.href = `/api/webs/${id}/hoja?v=${++versionHoja.current}`;
  }

  async function cambiarWeb(cambio: object) {
    try {
      const r = await pedir<{ web: Web }>(`/api/webs/${id}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify(cambio) });
      setWeb(r.web);
      refrescarHoja();
    } catch (e) {
      setFalla(mensaje(e));
    }
  }

  async function volverAlGuiado() {
    if (!confirm("¿Volver al modo guiado? Tu web vuelve a armarse con las secciones de antes. Este diseño queda guardado aparte por si lo necesitas.")) return;
    try {
      await pedir(`/api/webs/${id}/diseno`, { method: "DELETE" });
      router.push(`/webs/${id}`);
    } catch (e) {
      setFalla(mensaje(e));
    }
  }

  function usarPlantilla(p: PlantillaLista) {
    const ed = editorRef.current;
    if (!ed) return;
    if (!confirm(`¿Cambiar toda tu página por «${p.nombre}»? Si no te convence, pulsa «Deshacer».`)) return;
    ed.setComponents(p.html);
    ed.setStyle(p.css);
    setIzquierda("agregar");
  }

  async function irA(href: string) {
    await guardarYa.current();
    router.push(href);
  }

  if (angosta) {
    return (
      <div className="space-y-4">
        <Link href={`/webs/${id}`} className="text-xs text-tenue hover:text-white">← Volver a tu web</Link>
        <Aviso tipo="info">El diseñador necesita una pantalla grande: ábrelo en una computadora o una tableta acostada. En el teléfono puedes seguir con el modo guiado.</Aviso>
      </div>
    );
  }

  return (
    <div className="disenador flex h-[calc(100dvh-4rem)] min-h-[32rem] flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className="text-xs text-tenue hover:text-white" onClick={() => void irA(`/webs/${id}`)}>← {web?.negocio.nombre ?? "Tu web"}</button>
        <span className="mx-1 h-5 w-px bg-borde" aria-hidden />
        <div className="flex gap-1" role="group" aria-label="Ver en">
          {DISPOSITIVOS.map((d) => (
            <button key={d.id} type="button" className="opcion" aria-pressed={dispositivo === d.id} onClick={() => verEn(d.id)}>{d.name}</button>
          ))}
        </div>
        <span className="mx-1 h-5 w-px bg-borde" aria-hidden />
        <button type="button" className="boton" title="Deshacer (Ctrl+Z)" onClick={() => editorRef.current?.UndoManager.undo()}>↩ Deshacer</button>
        <button type="button" className="boton" title="Rehacer (Ctrl+Mayús+Z)" onClick={() => editorRef.current?.UndoManager.redo()}>↪ Rehacer</button>
        <span className="ml-auto text-xs text-tenue" role="status">
          {estado === "cargando" ? "Abriendo…" : estado === "guardando" ? "Guardando…" : estado === "pendiente" ? "Cambios sin guardar" : estado === "error" ? "Sin guardar" : "Guardado"}
        </span>
        <button type="button" className="boton" onClick={async () => { await guardarYa.current(); window.open(`/api/webs/${id}/vista`, "_blank", "noopener"); }}>Ver cómo queda</button>
        <button type="button" className="boton boton-primario" onClick={() => void irA(`/webs/${id}?paso=3`)}>Listo: publicar</button>
      </div>
      {falla && <Aviso tipo="error">{falla}</Aviso>}

      <div className="grid min-h-0 flex-1 grid-cols-[16rem_minmax(0,1fr)_17rem] gap-2">
        <aside className="tarjeta flex min-h-0 flex-col overflow-hidden" aria-label="Piezas y capas">
          <div className="flex gap-1 border-b border-borde p-1.5">
            <button type="button" className="opcion flex-1 px-1" aria-pressed={izquierda === "plantillas"} onClick={() => setIzquierda("plantillas")}>Páginas</button>
            <button type="button" className="opcion flex-1 px-1" aria-pressed={izquierda === "agregar"} onClick={() => setIzquierda("agregar")}>Agregar</button>
            <button type="button" className="opcion flex-1 px-1" aria-pressed={izquierda === "capas"} onClick={() => setIzquierda("capas")}>Capas</button>
          </div>
          {izquierda === "plantillas" && (
            <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-2">
              <p className="px-1 text-xs text-tenue">Páginas completas, listas con tus datos. Después cambias cada pieza a tu gusto.</p>
              {plantillas.map((p) => (
                <div key={p.id} className="space-y-1.5 rounded-[10px] border border-borde p-2">
                  <div className="pointer-events-none relative h-36 overflow-hidden rounded-md bg-white" aria-hidden>
                    <iframe title={`Vista de la página ${p.nombre}`} src={`/api/webs/${id}/plantilla/${p.id}`} loading="lazy" tabIndex={-1}
                      className="absolute left-0 top-0 h-[852px] w-[1280px] origin-top-left scale-[0.18] border-0" sandbox="allow-scripts" />
                  </div>
                  <p className="text-sm font-medium">{p.nombre}{p.recomendada && <span className="ml-1 text-xs font-normal text-acento">Recomendada</span>}</p>
                  <p className="text-xs text-tenue">{p.descripcion}</p>
                  <button type="button" className="boton w-full" onClick={() => usarPlantilla(p)}>Usar esta</button>
                </div>
              ))}
            </div>
          )}
          {izquierda === "agregar" && <p className="px-3 pt-2 text-xs text-tenue">Arrastra una pieza a la página.</p>}
          <div ref={bloques} className="min-h-0 flex-1 overflow-y-auto" hidden={izquierda !== "agregar"} />
          <div ref={capas} className="min-h-0 flex-1 overflow-y-auto" hidden={izquierda !== "capas"} />
        </aside>

        <div className="flex min-h-0 flex-col gap-2">
          <div ref={lienzo} className="min-h-0 flex-1 overflow-hidden rounded-[10px] border border-borde" />
          <AsistenteIa id={id} editor={editorListo} web={web} pantalla={dispositivo} paginas={plantillas} cambiarWeb={cambiarWeb} />
        </div>

        <aside className="tarjeta flex min-h-0 flex-col overflow-hidden" aria-label="Cambiar lo elegido">
          <div className="flex gap-1 border-b border-borde p-1.5">
            {(["estilo", "ajustes", "web"] as const).map((p) => (
              <button key={p} type="button" className="opcion flex-1" aria-pressed={derecha === p} onClick={() => setDerecha(p)}>
                {p === "estilo" ? "Estilo" : p === "ajustes" ? "Ajustes" : "Tu web"}
              </button>
            ))}
          </div>
          {!hayElegida && (derecha === "estilo" || derecha === "ajustes") && (
            <p className="p-3 text-sm text-tenue">Toca una pieza de la página para cambiar {derecha === "estilo" ? "cómo se ve" : "sus ajustes"}. También puedes pedírselo a la IA, abajo.</p>
          )}
          <div className="min-h-0 flex-1 overflow-y-auto" hidden={derecha !== "estilo" || !hayElegida}>
            <div ref={estilos} />
            <details className="border-t border-borde p-2 text-xs">
              <summary className="cursor-pointer text-tenue">Avanzado: clases y estados</summary>
              <p className="mt-1 text-tenue">Para cambiar a la vez todas las piezas con la misma clase, o cómo se ven al pasar el ratón.</p>
              <div ref={clases} className="mt-2" />
            </details>
          </div>
          <div ref={ajustes} className="min-h-0 flex-1 overflow-y-auto" hidden={derecha !== "ajustes" || !hayElegida} />
          {derecha === "web" && web && (
            <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-3 text-sm">
              <section className="space-y-2">
                <h2 className="font-medium">Estilo de la web</h2>
                <p className="text-xs text-tenue">Letras y colores de toda la página. Lo que cambies a mano en una pieza se queda.</p>
                <div className="grid gap-1.5">
                  {TEMAS.map((t: IdTema) => (
                    <button key={t} type="button" className="opcion text-left" aria-pressed={web.estilo.tema === t} onClick={() => void cambiarWeb({ accion: "estilo", tema: t })}>
                      <b>{ESTILOS[t].nombre}</b> · <span className="text-tenue">{ESTILOS[t].descripcion}</span>
                    </button>
                  ))}
                </div>
              </section>
              <section className="space-y-2">
                <h2 className="font-medium">Movimiento al bajar</h2>
                <button type="button" className="boton" aria-pressed={web.estilo.movimiento === "suave"}
                  onClick={() => void cambiarWeb({ accion: "movimiento", movimiento: web.estilo.movimiento === "suave" ? "ninguno" : "suave" })}>
                  {web.estilo.movimiento === "suave" ? "Sí, suave" : "No"}
                </button>
                <p className="text-xs text-tenue">Las secciones de Geeper aparecen con suavidad al bajar. Se apaga solo para quien pidió menos movimiento en su equipo.</p>
              </section>
              <section className="space-y-2 border-t border-borde pt-3">
                <h2 className="font-medium">Modo guiado</h2>
                <p className="text-xs text-tenue">Vuelve a las secciones con «Otra versión» y «Cambiar texto». Este diseño queda guardado aparte.</p>
                <button type="button" className="boton" onClick={() => void volverAlGuiado()}>Volver al modo guiado</button>
              </section>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
