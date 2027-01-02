"use client";
import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { useFraseServidor } from "@/i18n/textos";
import type { EstiloPlantilla } from "@/lib/estilos-plantilla";
import { Aviso, Cargando, pedir, postJson, useSondeo } from "./comun";
import { AL_CAMBIAR_IDENTIDADES } from "./identidad-marca";
import { EditorPlantilla, EstilosDePartida, MarcaDeWeb, type FilaPlantilla, type IdEstilo, type RespuestaMarcaWeb } from "./editor-plantilla";
import { EncabezadoSeccion, FilaMarca, Insignia, MuestraColores } from "./fila-marca";
import { MenuOpciones } from "./menu-opciones";
import { AparienciaPlantilla } from "./apariencia-plantilla";
import { useNegocios } from "./use-negocios";
import { usePerfil } from "./use-perfil";
import { ES_WEB } from "@/lib/web";
import { esNombreDeRelleno } from "@/lib/perfil";
import { ESTILO_INICIAL, ESTILO_NEGOCIO } from "@/lib/presets";

function Resumen({ p, laUsan, abierta, alEditar, alDuplicar, alColor, alEliminar }: {
  p: FilaPlantilla; laUsan: string[]; abierta: boolean;
  alEditar: () => void; alDuplicar: () => void; alColor: () => void; alEliminar: () => void;
}) {
  const t = useTranslations("editor.plantillas");
  const fr = useFraseServidor();
  const c = p.datos.colores;
  return (
    <FilaMarca muestra={<MuestraColores colores={[c.acento1, c.acento2, c.activa, c.tinta]} />} nombre={fr(p.nombre)}
      insignia={p.slug === ESTILO_INICIAL && <Insignia tono="neutro">{t("dePartida")}</Insignia>}
      detalle={`${p.datos.tipografia.titulos} · ${t("usos", { n: p.usos })}${laUsan.length ? ` · ${t("laUsan", { marcas: laUsan.join(", ") })}` : ""}${p.datos.descripcion ? ` · ${fr(p.datos.descripcion)}` : ""}`}>
      <button type="button" className="boton" aria-expanded={abierta} onClick={alEditar}>{t(abierta ? "ocultarEditor" : "editar")}</button>
      <MenuOpciones etiqueta={t("masOpciones", { nombre: fr(p.nombre) })} opciones={[
        { texto: t("colorPortada"), alPulsar: alColor },
        { texto: t("duplicar"), alPulsar: alDuplicar },
        ...(!p.negocio ? [{ texto: t("eliminar"), alPulsar: alEliminar, peligro: true }] : []),
      ]} />
    </FilaMarca>
  );
}

/** Nombre propuesto para la copia: «<nombre> (copia)», sin pasar de las 80 letras que acepta la API. */
export function nombreCopia(nombre: string, sufijo = " (copia)"): string {
  return nombre.trim().slice(0, 80 - sufijo.length) + sufijo;
}

type Camino = "web" | "estilo" | "copia";

const CAMINOS: { id: Camino; recomendado?: boolean }[] = [{ id: "web", recomendado: true }, { id: "estilo" }, { id: "copia" }];

/** «Nueva identidad» en dos pasos: cómo empezar → crear. Al crearla se abre el editor para revisarla. */
function NuevaPlantilla({ plantillas, alCrear, alCerrar }: { plantillas: FilaPlantilla[]; alCrear: (slug: string) => void; alCerrar: () => void }) {
  const t = useTranslations("editor.plantillas");
  const te = useTranslations("editor.editorPlantilla");
  const fr = useFraseServidor();
  const [camino, setCamino] = useState<Camino | null>(null);
  const [nombre, setNombre] = useState("");
  const [copia, setCopia] = useState(plantillas[0]?.slug ?? "");
  const [creando, setCreando] = useState(false);
  const [fallo, setFallo] = useState<string | null>(null);

  async function crear(cuerpo: Record<string, unknown>, nombrePorDefecto: string) {
    setCreando(true);
    setFallo(null);
    try {
      const r = await postJson<{ plantilla: { slug: string } }>("/api/plantillas", { nombre: nombre.trim() || nombrePorDefecto, ...cuerpo });
      alCrear(r.plantilla.slug);
    } catch (e) {
      setFallo(e instanceof Error ? e.message : String(e));
    } finally {
      setCreando(false);
    }
  }

  const desdeWeb = (r: RespuestaMarcaWeb) => {
    const m = r.lectura.marca;
    void crear({ web: { url: r.lectura.url, marca: m.nombre, roles: m.roles, titulos: m.tipografia.titulos.fuente, texto: m.tipografia.texto.fuente, logo: r.logo?.ruta ?? null, cta: r.lectura.cta } }, m.nombre || t("miCanal"));
  };
  // El nombre y el color de «Tu negocio» son el punto de partida del estilo propio.
  const { perfil } = usePerfil();
  const negocio = perfil && !esNombreDeRelleno(perfil.nombre) ? perfil.nombre : "";
  const [colorElegido, setColorElegido] = useState("");
  const color = colorElegido || perfil?.colores?.principal;
  const desdeEstilo = (e: EstiloPlantilla) => void crear({ estilo: e.id, color }, negocio || te(`estilos.${e.id as IdEstilo}.nombre`));

  return (
    <div className="tarjeta space-y-4 border-cyan-900 p-4">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h2 className="font-semibold">{t("nuevoEstilo")}</h2>
          <p className="text-sm text-tenue">{camino ? t("paso2") : t("paso1")} {t("despuesCambiar")}</p>
        </div>
        <button type="button" className="boton" onClick={alCerrar}>{t("cancelar")}</button>
      </div>
      {!camino && (
        <div className="grid gap-2 sm:grid-cols-3">
          {CAMINOS.map((c) => (
            <button key={c.id} type="button" onClick={() => setCamino(c.id)} className="rounded-lg border border-borde bg-fondo p-3 text-left hover:border-slate-500">
              <span className="block font-medium">{t(`caminos.${c.id}.titulo`)}{c.recomendado && <span className="ml-2 rounded bg-cyan-900/60 px-1.5 py-0.5 text-xs text-cyan-200">{t("recomendado")}</span>}</span>
              <span className="block text-xs text-tenue">{t(`caminos.${c.id}.detalle`)}</span>
            </button>
          ))}
        </div>
      )}
      {camino && (
        <div className="space-y-3">
          <button type="button" className="text-sm text-tenue underline" onClick={() => { setCamino(null); setFallo(null); }}>{t("otraForma")}</button>
          <label className="block text-sm">
            <span className="etiqueta">{t("nombreOpcional")}</span>
            <input className="campo" value={nombre} maxLength={80} onChange={(e) => setNombre(e.target.value)} placeholder={camino === "web" ? t("phWeb") : camino === "estilo" ? (negocio ? t("phEstiloNegocio", { negocio }) : t("phEstilo")) : t("phCopia")} />
          </label>
          {camino === "web" && <MarcaDeWeb alUsar={desdeWeb} textoUsar={creando ? t("creando") : t("crearConEsto")} />}
          {camino === "estilo" && (
            <>
              <p className="text-sm text-tenue">{t("tocaEstilo")}</p>
              <label className="flex items-center gap-2 text-sm">
                <input type="color" className="h-9 w-14 rounded border border-borde bg-transparent" value={color ?? "#0369a1"} onChange={(e) => setColorElegido(e.target.value)} />
                {t("colorPrincipal")}{color ? "" : t("colorDelEstilo")}
              </label>
              <EstilosDePartida alElegir={desdeEstilo} />
            </>
          )}
          {camino === "copia" && (
            <div className="flex flex-wrap items-end gap-2">
              <label className="block min-w-0 flex-1 text-sm">
                <span className="etiqueta">{t("cualCopiar")}</span>
                <select className="campo" value={copia} onChange={(e) => setCopia(e.target.value)}>
                  {plantillas.map((p) => <option key={p.slug} value={p.slug}>{fr(p.nombre)}</option>)}
                </select>
              </label>
              <button type="button" className="boton boton-primario" disabled={!copia || creando} onClick={() => void crear({ base: copia }, `${plantillas.find((p) => p.slug === copia)?.nombre ?? t("estiloPorDefecto")}${t("sufijoCopia")}`)}>
                {creando ? t("creando") : t("crearCopia")}
              </button>
            </div>
          )}
          {creando && camino === "estilo" && <p className="text-sm text-tenue">{t("creandoEstilo")}</p>}
          {fallo && <Aviso tipo="error">{fallo}</Aviso>}
        </div>
      )}
    </div>
  );
}

/**
 * En la web los negocios viven en el navegador y no se sabe de cuál es cada estilo: se muestran todos.
 * El de una marca borrada sólo sigue aquí si algún video lo usa.
 */
const esSuelta = (p: FilaPlantilla) => ES_WEB || (!p.negocio && !(p.slug.startsWith(`${ESTILO_NEGOCIO}-`) && !p.usos));

/** Las identidades que no son de ninguna marca: para una serie, un canal o varias marcas a la vez. La de cada marca se cambia en ella. */
export function Plantillas({ abrirNueva = false, abrirEstilo }: { abrirNueva?: boolean; abrirEstilo?: string }) {
  const t = useTranslations("editor.plantillas");
  const fr = useFraseServidor();
  const { datos, recargar: leer, error: errorCarga } = useSondeo<{ plantillas: FilaPlantilla[]; papelera?: { slug: string; nombre: string }[] }>("/api/plantillas", 600_000, undefined, { recordar: true });
  const papelera = datos?.papelera ?? [];
  const [eliminar, setEliminar] = useState<string | null>(null);
  const [oculta, setOculta] = useState<string | null>(null);
  async function recargar() {
    await leer();
    window.dispatchEvent(new Event(AL_CAMBIAR_IDENTIDADES));
  }
  const { lista } = useNegocios();
  const [abierta, setAbierta] = useState<string | null>(abrirEstilo ?? null);
  // «Color y portada» y el editor no se abren a la vez: el editor guarda la plantilla entera desde su copia.
  const [color, setColor] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const sueltos = datos?.plantillas.filter(esSuelta);
  const falla = error ?? errorCarga;
  const listo = !!datos;
  useEffect(() => {
    if (listo && window.location.hash === "#estilos") document.getElementById("estilos")?.scrollIntoView();
  }, [listo]);
  // «Nuevo» enlaza a /negocios?nueva=1#estilos para abrir «Nueva identidad» directo.
  const [nueva, setNueva] = useState(abrirNueva);

  // «Duplicar» abre un campo en la tarjeta: la ventanita del navegador para pedir un texto no existe en la app de escritorio (el botón no hacía nada).
  const [copia, setCopia] = useState<{ base: string; nombre: string } | null>(null);
  const [ocupado, setOcupado] = useState(false);

  async function mover(slug: string, restaurar: boolean) {
    setOcupado(true);
    setError(null);
    try {
      await pedir(`/api/plantillas/${encodeURIComponent(slug)}`, restaurar
        ? { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ accion: "restaurar" }) }
        : { method: "DELETE" });
      if (abierta === slug) setAbierta(null);
      if (color === slug) setColor(null);
      if (copia?.base === slug) setCopia(null);
      setEliminar(null);
      if (oculta === slug) setOculta(null);
      await recargar();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setOcupado(false);
    }
  }

  async function duplicar() {
    const nombre = copia?.nombre.trim();
    if (!copia || !nombre) return;
    setError(null);
    setOcupado(true);
    try {
      const r = await postJson<{ plantilla: { slug: string } }>("/api/plantillas", { nombre, base: copia.base });
      await recargar();
      setCopia(null);
      setColor(null);
      setAbierta(r.plantilla.slug);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setOcupado(false);
    }
  }

  function confirmarEliminar(p: FilaPlantilla) {
    return (
      <div className="space-y-2 border-t border-borde pt-3 text-sm" onKeyDown={e => { if (e.key === "Escape" && !ocupado) setEliminar(null); }}>
        <p className="font-semibold">{t("confirmarEliminar", { nombre: fr(p.nombre) })}</p>
        <p className="text-tenue">{t("efectoEliminar")}</p>
        {abierta === p.slug && <p className="text-naranja">{t("perderCambios")}</p>}
        <div className="flex flex-wrap gap-2">
          <button type="button" autoFocus className="boton" disabled={ocupado} onClick={() => setEliminar(null)}>{t("cancelar")}</button>
          <button type="button" className="boton boton-peligro" disabled={ocupado} onClick={() => void mover(p.slug, false)}>{t("eliminar")}</button>
        </div>
      </div>
    );
  }

  function nombrarCopia(copia: { base: string; nombre: string }) {
    return (
      <form className="flex flex-wrap items-end gap-2 border-t border-borde pt-4" onSubmit={(e) => { e.preventDefault(); void duplicar(); }}>
        <label className="min-w-0 flex-1">
          <span className="etiqueta">{t("nombreCopia")}</span>
          <input autoFocus className="campo" value={copia.nombre} maxLength={80} onChange={(e) => setCopia({ ...copia, nombre: e.target.value })} />
        </label>
        <button type="submit" className="boton boton-primario" disabled={ocupado || !copia.nombre.trim()}>{ocupado ? t("creando") : t("crearCopiaForm")}</button>
        <button type="button" className="boton" onClick={() => setCopia(null)}>{t("cancelar")}</button>
        {!copia.nombre.trim() && <p className="w-full text-xs text-tenue">{t("escribeNombre")}</p>}
      </form>
    );
  }

  function tarjeta(p: FilaPlantilla) {
    return (
      <div key={p.slug} id={`plantilla-${p.slug}`} className="tarjeta space-y-4 p-3">
        <Resumen p={p} laUsan={lista?.negocios.filter((n) => n.identidad === p.slug).map((n) => n.nombre) ?? []}
          abierta={abierta === p.slug && oculta !== p.slug}
          alEditar={() => {
            setColor(null);
            setOculta(abierta === p.slug && oculta !== p.slug ? p.slug : null);
            setAbierta(p.slug);
          }}
          alDuplicar={() => setCopia({ base: p.slug, nombre: nombreCopia(p.nombre, t("sufijoCopia")) })}
          alColor={() => { setAbierta(null); setColor(color === p.slug ? null : p.slug); }}
          alEliminar={() => { setError(null); setEliminar(p.slug); }} />
        {eliminar === p.slug && confirmarEliminar(p)}
        {copia?.base === p.slug && nombrarCopia(copia)}
        {abierta === p.slug && <div hidden={oculta === p.slug}><EditorPlantilla fila={p} alGuardar={() => void recargar()} alCerrar={() => setAbierta(null)} /></div>}
        {color === p.slug && (
          <div className="space-y-3 border-t border-borde pt-4">
            <AparienciaPlantilla slug={p.slug} alCambiar={() => void recargar()} />
            <button type="button" className="boton" onClick={() => setColor(null)}>{t("cerrar")}</button>
          </div>
        )}
      </div>
    );
  }

  return (
    <section id="estilos" className="scroll-mt-20 space-y-3">
      <EncabezadoSeccion titulo={t("titulo")} texto={t("intro")}>
        {!nueva && <button type="button" className="boton" onClick={() => { setAbierta(null); setColor(null); setNueva(true); }}>{t("nuevoEstilo")}</button>}
      </EncabezadoSeccion>
      {nueva && datos && (
        <NuevaPlantilla plantillas={datos.plantillas} alCerrar={() => setNueva(false)}
          alCrear={async (slug) => { setNueva(false); await recargar(); setAbierta(slug); setTimeout(() => document.getElementById(`plantilla-${slug}`)?.scrollIntoView({ behavior: "smooth", block: "start" }), 300); }} />
      )}
      {falla && <Aviso tipo="error">{falla}</Aviso>}
      {!datos && !errorCarga && <Cargando>{t("cargando")}</Cargando>}
      {sueltos?.length === 0 && <p className="text-sm text-tenue">{t("vacio")}</p>}
      <div className="space-y-2">
      {sueltos?.map(tarjeta)}
      </div>
      {papelera.length > 0 && (
        <details className="tarjeta p-3">
          <summary className="cursor-pointer text-sm font-medium">{t("papelera", { n: papelera.length })}</summary>
          {papelera.map(p => (
            <div key={p.slug} className="mt-3 flex items-center justify-between gap-2 border-t border-borde pt-3">
              <span className="min-w-0 text-sm">{fr(p.nombre)}</span>
              <button type="button" className="boton" disabled={ocupado} onClick={() => void mover(p.slug, true)}>{t("restaurar")}</button>
            </div>
          ))}
        </details>
      )}
    </section>
  );
}
