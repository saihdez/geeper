"use client";
import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { useFraseServidor } from "@/i18n/textos";
import type { EstiloPlantilla } from "@/lib/estilos-plantilla";
import { Aviso, Cargando, postJson, useSondeo } from "./comun";
import { EditorPlantilla, EstilosDePartida, MarcaDeWeb, type FilaPlantilla, type IdEstilo, type RespuestaMarcaWeb } from "./editor-plantilla";
import { AparienciaPlantilla } from "./apariencia-plantilla";
import { usePerfil } from "./use-perfil";
import { ES_WEB } from "@/lib/web";
import { ESTILO_INICIAL } from "@/lib/presets";

function Resumen({ p, abierta, alEditar, alDuplicar, alColor }: { p: FilaPlantilla; abierta: boolean; alEditar: () => void; alDuplicar: () => void; alColor: () => void }) {
  const t = useTranslations("editor.plantillas");
  const fr = useFraseServidor();
  const c = p.datos.colores;
  return (
    <div className="flex flex-wrap items-center gap-3">
      <div className="flex -space-x-1" aria-hidden>
        {[c.acento1, c.acento2, c.activa, c.tinta].map((x, i) => <span key={i} className="h-6 w-6 rounded-full border-2 border-[#141821]" style={{ background: x }} />)}
      </div>
      <div className="min-w-0 flex-1 basis-40">
        <h3 className="font-medium">
          {fr(p.nombre)}
          {p.slug === ESTILO_INICIAL && <span className="ml-2 rounded bg-[rgb(var(--tinta)/.08)] px-1.5 py-0.5 text-xs font-normal text-tenue">{t("dePartida")}</span>}
        </h3>
        <p className="line-clamp-2 text-xs text-tenue">
          {p.datos.tipografia.titulos} · {t("usos", { n: p.usos })}{p.datos.descripcion ? ` · ${fr(p.datos.descripcion)}` : ""}
        </p>
      </div>
      {!abierta && <button type="button" className="boton" onClick={alEditar}>{t("editar")}</button>}
      <button type="button" className="boton" onClick={alColor} title={t("colorPortadaAyuda")}>{t("colorPortada")}</button>
      <button type="button" className="boton" onClick={alDuplicar} title={t("duplicarAyuda")}>{t("duplicar")}</button>
    </div>
  );
}

/** Nombre propuesto para la copia: «<nombre> (copia)», sin pasar de las 80 letras que acepta la API. */
export function nombreCopia(nombre: string, sufijo = " (copia)"): string {
  return nombre.trim().slice(0, 80 - sufijo.length) + sufijo;
}

type Camino = "web" | "estilo" | "copia";

const CAMINOS: { id: Camino; recomendado?: boolean }[] = [{ id: "web", recomendado: true }, { id: "estilo" }, { id: "copia" }];

/** «Nuevo estilo» en dos pasos: cómo empezar → crear. Al crearla se abre el editor para revisarla. */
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
  const negocio = perfil && perfil.nombre !== "Mi negocio" ? perfil.nombre : "";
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

/** Los estilos que no son de ninguna marca (una serie, un canal aparte). El de cada marca se cambia en ella. */
export function Plantillas({ abrirNueva = false, abrirEstilo }: { abrirNueva?: boolean; abrirEstilo?: string }) {
  const t = useTranslations("editor.plantillas");
  const { datos, recargar } = useSondeo<{ plantillas: FilaPlantilla[] }>("/api/plantillas", 600_000);
  const [abierta, setAbierta] = useState<string | null>(abrirEstilo ?? null);
  // «Color y portada» y el editor no se abren a la vez: el editor guarda la plantilla entera desde su copia.
  const [color, setColor] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  // En la web los negocios viven en el navegador y no se sabe de cuál es cada estilo: se muestran todos.
  const sueltos = datos?.plantillas.filter((p) => ES_WEB || !p.negocio);
  const listo = !!datos;
  useEffect(() => {
    if (listo && window.location.hash === "#estilos") document.getElementById("estilos")?.scrollIntoView();
  }, [listo]);
  // «Nuevo» enlaza a /negocios?nueva=1#estilos para abrir «Nuevo estilo» directo.
  const [nueva, setNueva] = useState(abrirNueva);

  // «Duplicar» abre un campo en la tarjeta: la ventanita del navegador para pedir un texto no existe en la app de escritorio (el botón no hacía nada).
  const [copia, setCopia] = useState<{ base: string; nombre: string } | null>(null);
  const [ocupado, setOcupado] = useState(false);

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

  return (
    <section id="estilos" className="scroll-mt-20 space-y-3 pt-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <h2 className="font-semibold">{t("titulo")}</h2>
          <p className="text-sm text-tenue">{t("intro")}</p>
        </div>
        {!nueva && <button type="button" className="boton" onClick={() => { setAbierta(null); setColor(null); setNueva(true); }}>{t("nuevoEstilo")}</button>}
      </div>
      {nueva && datos && (
        <NuevaPlantilla plantillas={datos.plantillas} alCerrar={() => setNueva(false)}
          alCrear={async (slug) => { setNueva(false); await recargar(); setAbierta(slug); setTimeout(() => document.getElementById(`plantilla-${slug}`)?.scrollIntoView({ behavior: "smooth", block: "start" }), 300); }} />
      )}
      {error && <Aviso tipo="error">{error}</Aviso>}
      {!datos && <Cargando>{t("cargando")}</Cargando>}
      {sueltos?.length === 0 && <p className="text-sm text-tenue">{t("vacio")}</p>}
      {sueltos?.map((p) => (
        <div key={p.slug} id={`plantilla-${p.slug}`} className="tarjeta space-y-4 p-4">
          <Resumen p={p} abierta={abierta === p.slug} alEditar={() => { setColor(null); setAbierta(p.slug); }} alDuplicar={() => setCopia({ base: p.slug, nombre: nombreCopia(p.nombre, t("sufijoCopia")) })} alColor={() => { setAbierta(null); setColor(color === p.slug ? null : p.slug); }} />
          {copia?.base === p.slug && (
            <form className="flex flex-wrap items-end gap-2 border-t border-borde pt-4" onSubmit={(e) => { e.preventDefault(); void duplicar(); }}>
              <label className="min-w-0 flex-1">
                <span className="etiqueta">{t("nombreCopia")}</span>
                <input autoFocus className="campo" value={copia.nombre} maxLength={80} onChange={(e) => setCopia({ ...copia, nombre: e.target.value })} />
              </label>
              <button type="submit" className="boton boton-primario" disabled={ocupado || !copia.nombre.trim()}>{ocupado ? t("creando") : t("crearCopiaForm")}</button>
              <button type="button" className="boton" onClick={() => setCopia(null)}>{t("cancelar")}</button>
              {!copia.nombre.trim() && <p className="w-full text-xs text-tenue">{t("escribeNombre")}</p>}
            </form>
          )}
          {abierta === p.slug && <EditorPlantilla key={p.slug} fila={p} alGuardar={() => void recargar()} alCerrar={() => setAbierta(null)} />}
          {color === p.slug && (
            <div className="space-y-3 border-t border-borde pt-4">
              <AparienciaPlantilla slug={p.slug} alCambiar={() => void recargar()} />
              <button type="button" className="boton" onClick={() => setColor(null)}>{t("cerrar")}</button>
            </div>
          )}
        </div>
      ))}
    </section>
  );
}
