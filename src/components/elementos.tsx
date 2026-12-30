"use client";
/** «Elementos» (/elementos): guardar una persona, un producto o un lugar, y el selector para usarlos al crear (src/lib/elementos.ts). */
import { useTranslations } from "next-intl";
import { useId, useState } from "react";
import { MAX_DETALLE_ELEMENTO, MAX_ELEMENTOS, MAX_FOTOS_ELEMENTO, MAX_NOMBRE_ELEMENTO, TIPOS_ELEMENTO, type ElementoVisto, type TipoElemento } from "@/lib/elementos";
import { ruta } from "@/lib/web";
import { Aviso, LineaFalta, pedir, postJson, useSondeo } from "./comun";
import { useDeNegocio } from "./de-negocio";
import { CabeceraEstudio, ElegirImagen, urlImagen } from "./estudio-comun";
import { usePaginado } from "./ventanas";
import { Pastillas } from "./video-modelo";

const useElementos = () => useSondeo<{ elementos: ElementoVisto[] }>("/api/elementos", 30_000, undefined, { recordar: true });

function FormElemento({ alGuardar, tipos = TIPOS_ELEMENTO, cerrar }: { alGuardar: (e: ElementoVisto) => void; tipos?: readonly TipoElemento[]; cerrar?: () => void }) {
  const t = useTranslations("elementos");
  const id = useId();
  const [tipo, setTipo] = useState<TipoElemento>(tipos[0]!);
  const [nombre, setNombre] = useState("");
  const [detalle, setDetalle] = useState("");
  const [fotos, setFotos] = useState<string[]>([]);
  const [permiso, setPermiso] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const faltan = [!fotos.length && t("faltaFoto"), !nombre.trim() && t("faltaNombre"), tipo === "persona" && !permiso && t("faltaPermiso")].filter((x) => x !== false);

  // Un botón y no un <form>: también se abre dentro del formulario de «Crear una imagen».
  async function guardar() {
    if (enviando || faltan.length) return;
    setEnviando(true);
    setError(null);
    try {
      const r = await postJson<{ elemento: ElementoVisto }>("/api/elementos", { tipo, nombre, detalle, fotos, permiso });
      setNombre("");
      setDetalle("");
      setFotos([]);
      setPermiso(false);
      alGuardar(r.elemento);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setEnviando(false);
    }
  }

  return (
    <div className="tarjeta space-y-3 p-3" role="group" aria-label={t("nuevo")}>
      {tipos.length > 1 && <Pastillas nombre={`${id}-tipo`} titulo={t("queEs")} valor={tipo} opciones={tipos.map((x) => [x, t(`tipos.${x}`)])} elegir={setTipo} />}
      <div>
        <label className="etiqueta" htmlFor={`${id}-nombre`}>{t("nombre")}</label>
        <input id={`${id}-nombre`} className="campo" maxLength={MAX_NOMBRE_ELEMENTO} value={nombre} placeholder={t(`ejemplo.${tipo}`)} onChange={(e) => setNombre(e.target.value)} />
      </div>
      <div>
        <label className="etiqueta" htmlFor={`${id}-detalle`}>{t("detalle")}</label>
        <input id={`${id}-detalle`} className="campo" maxLength={MAX_DETALLE_ELEMENTO} value={detalle} placeholder={t(`detalleEjemplo.${tipo}`)} onChange={(e) => setDetalle(e.target.value)} />
      </div>
      <div className="max-h-60 overflow-y-auto pr-1 [&_ul]:grid-cols-4!">
        <ElegirImagen titulo={t("fotos", { n: MAX_FOTOS_ELEMENTO })} elegidas={fotos} alElegir={({ token }) => setFotos((f) => (f.includes(token) ? f.filter((x) => x !== token) : [...f, token].slice(-MAX_FOTOS_ELEMENTO)))} />
      </div>
      {tipo === "persona" && <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1" checked={permiso} onChange={(e) => setPermiso(e.target.checked)} />{t("permiso")}</label>}
      {error && <Aviso tipo="error">{error}</Aviso>}
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className="boton boton-primario" disabled={enviando || faltan.length > 0} aria-describedby={`${id}-falta`} onClick={() => void guardar()}>{enviando ? t("guardando") : t("guardar")}</button>
        {cerrar && <button type="button" className="boton" onClick={cerrar}>{t("cancelar")}</button>}
      </div>
      <LineaFalta id={`${id}-falta`} faltan={faltan} />
    </div>
  );
}

/** `sinReales`: sólo personas inventadas. */
export function ElegirElementos({ valor, cambiar, tipos = TIPOS_ELEMENTO, sinReales = false, nota }: {
  valor: string[]; cambiar: (ids: string[], elegidos: ElementoVisto[]) => void; tipos?: readonly TipoElemento[]; sinReales?: boolean; nota?: string;
}) {
  const t = useTranslations("elementos");
  const { datos, recargar } = useElementos();
  const [nuevo, setNuevo] = useState(false);
  const [todos, setTodos] = useState(false);
  const suyos = (datos?.elementos ?? []).filter((e) => tipos.includes(e.tipo) && !(sinReales && e.real));
  const { visibles = [] } = useDeNegocio(suyos, { siVacio: "todo" });
  // Lo elegido siempre a la vista, aunque sea de otra marca.
  const lista = [...suyos.filter((e) => valor.includes(e.id) && !visibles.includes(e)), ...visibles];
  const vistos = todos ? lista : lista.filter((e, i) => i < 7 || valor.includes(e.id));
  const poner = (ids: string[], extra?: ElementoVisto) => cambiar(ids, [...suyos, ...(extra ? [extra] : [])].filter((e) => ids.includes(e.id)));
  return (
    <fieldset className="min-w-0 space-y-2">
      <legend className="etiqueta">{t("usar")}</legend>
      <ul className="flex list-none flex-wrap gap-2 p-0">
        {vistos.map((e) => {
          const puesto = valor.includes(e.id);
          return (
            <li key={e.id}>
              <button type="button" aria-pressed={puesto} disabled={!puesto && valor.length >= MAX_ELEMENTOS} title={e.nombre} onClick={() => poner(puesto ? valor.filter((x) => x !== e.id) : [...valor, e.id])} className="opcion-tarjeta w-20 overflow-hidden disabled:opacity-50">
                {/* eslint-disable-next-line @next/next/no-img-element -- miniatura local */}
                <img src={e.miniatura} alt="" className="h-14 w-full object-cover" />
                <span className="block truncate px-1 py-0.5 text-xs">{e.nombre}</span>
              </button>
            </li>
          );
        })}
        {!nuevo && <li><button type="button" className="opcion-tarjeta grid h-full min-h-14 w-20 place-items-center p-1 text-center text-xs text-tenue" onClick={() => setNuevo(true)}>{t("guardarNuevo")}</button></li>}
      </ul>
      {lista.length > vistos.length && <button type="button" className="text-xs text-acento underline" onClick={() => setTodos(true)}>{t("verTodos", { n: lista.length })}</button>}
      <p className="text-xs text-tenue">{nota ?? t("usarNota")}</p>
      {nuevo && <FormElemento tipos={tipos.filter((x) => !(sinReales && x === "persona"))} cerrar={() => setNuevo(false)} alGuardar={(e) => { setNuevo(false); poner([...valor, e.id].slice(-MAX_ELEMENTOS), e); void recargar(); }} />}
    </fieldset>
  );
}

export function PaginaElementos() {
  const t = useTranslations("elementos");
  const { datos, error, recargar } = useElementos();
  const [tipo, setTipo] = useState<TipoElemento | "todos">("todos");
  const [fallo, setFallo] = useState<string | null>(null);
  const { visibles = [], barra, vacio } = useDeNegocio(datos?.elementos.filter((e) => tipo === "todos" || e.tipo === tipo), { siVacio: "todo" });
  const paginas = usePaginado(visibles, [9, 4], tipo, undefined, "geeper:por-ventana:elementos");
  async function borrar(e: ElementoVisto) {
    if (!confirm(t("confirmar", { nombre: e.nombre }))) return;
    setFallo(null);
    await pedir(`/api/elementos/${e.id}`, { method: "DELETE" }).catch((x: Error) => setFallo(x.message));
    await recargar();
  }
  return (
    <div className="space-y-4">
      <CabeceraEstudio titulo={t("titulo")} texto={t("texto")} />
      <div className="grid gap-5 lg:grid-cols-[22rem_minmax(0,1fr)] lg:items-start">
        <FormElemento alGuardar={() => void recargar()} />
        <section className="space-y-3" aria-label={t("tusElementos")}>
          <Pastillas nombre="ver-tipo" titulo={t("ver")} valor={tipo} opciones={(["todos", ...TIPOS_ELEMENTO] as const).map((x) => [x, t(`tipos.${x}`)])} elegir={setTipo} />
          {barra}
          {vacio}
          {(error || fallo) && <Aviso tipo="error">{error ?? fallo}</Aviso>}
          {!datos && !error && <p role="status" className="text-sm text-tenue">{t("cargando")}</p>}
          {datos && !visibles.length && !vacio && <p className="text-sm text-tenue">{t("sinElementos")}</p>}
          <ul className="grid list-none grid-cols-2 gap-3 p-0 sm:grid-cols-3">
            {paginas.pagina.map((e) => (
              <li key={e.id} className="tarjeta min-w-0 overflow-hidden">
                {/* eslint-disable-next-line @next/next/no-img-element -- miniatura local */}
                <img src={e.fotos[0] ? urlImagen(e.fotos[0], true) : e.miniatura} alt="" className="aspect-[4/3] w-full bg-fondo object-contain" />
                <div className="space-y-1 p-2 text-sm">
                  <p className="truncate font-medium" title={e.nombre}>{e.nombre}</p>
                  <div className="flex items-center justify-between gap-2 text-xs text-tenue">
                    <span>{t(`tipos.${e.tipo}`)}</span>
                    {e.fotos.length > 0 ? <button type="button" className="min-h-8 hover:text-red-200" onClick={() => void borrar(e)}>{t("borrar")}</button> : <a href={ruta("/avatares")} className="text-enlace underline">{t("esAvatar")}</a>}
                  </div>
                </div>
              </li>
            ))}
          </ul>
          {paginas.botones}
        </section>
      </div>
    </div>
  );
}
