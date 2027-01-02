"use client";
/**
 * ShadyAI → Imágenes: pedir una imagen escribiendo, «Tus imágenes» y «Descubrir» (ideas por tema).
 * Es también la página «Crear una imagen» del menú (/imagen).
 * También exporta `pedirImagen` y `<ImagenDeTrabajo>` para usarlos desde la conversación.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { useExplicarError } from "@/i18n/textos";
import { FORMATOS, CANTIDADES, MAX_PEDIDO, type ListaImagenes, type TrabajoImagen } from "@/servicios/shady/imagenes-tipos";
import { pedirImagen, urlDeImagen, type FormatoImagen } from "@/servicios/shady/imagenes-cliente";
import { ideasValidas, segundosDesde, segundosEstimados, TEMAS_IDEAS, textoSegundos, type TemaIdea } from "@/servicios/shady/imagenes-ideas";
import { galeriaImagenes } from "./galeria-imagenes";
import { useDeNegocio } from "./de-negocio";
import { DestinoCtx, Eliminar, TarjetaCorrida, UsarEnVideo, useRecetasSeccion } from "./workflows";
import { EnlaceDiagnostico, archivo, useSondeo } from "./comun";
import { accionFoto, type IdAccion } from "@/lib/acciones-foto";
import { FormAccionFoto, GaleriaAcciones } from "./acciones-foto";
import { ElegirElementos } from "./elementos";
import { CabeceraEstudio } from "./estudio-comun";
import { useAngosta, usePaginado } from "./ventanas";

export { pedirImagen };

const FIN = ["hecho", "fallido", "cancelado", "interrumpido"];

/** Una hora que avanza cada segundo mientras `activo` (para el contador de «lleva X»). */
function useAhora(activo: boolean): number {
  const [ahora, setAhora] = useState(() => Date.now());
  useEffect(() => {
    if (!activo) return;
    const i = setInterval(() => setAhora(Date.now()), 1000);
    return () => clearInterval(i);
  }, [activo]);
  return ahora;
}

async function pedirJson(url: string, init?: RequestInit) {
  const r = await fetch(url, init);
  if (!r.ok) throw new Error(((await r.json().catch(() => ({}))) as { error?: string }).error || "");
}

/**
 * Un pedido de imagen: mientras se hace muestra el avance y cuánto lleva; al terminar, la imagen con
 * «Abrir» y «Descargar». Pregunta a Geeper cada pocos segundos; no genera nada por su cuenta.
 */
export function ImagenDeTrabajo({ trabajoId, alTerminar, alPedirDeNuevo }: { trabajoId: string; alTerminar?: (t: TrabajoImagen) => void; alPedirDeNuevo?: (pedido: string) => void }) {
  const t = useTranslations("shadyImagenes");
  const explicar = useExplicarError();
  const { datos, error, recargar } = useSondeo<{ trabajo: TrabajoImagen }>(`/api/shady/imagenes/${encodeURIComponent(trabajoId)}`, (d) => (d && FIN.includes(d.trabajo.estado) ? Infinity : 2500));
  const trabajo = datos?.trabajo ?? null;
  const enCurso = !!trabajo && !FIN.includes(trabajo.estado);
  const ahora = useAhora(enCurso);
  const avisado = useRef(false);
  useEffect(() => {
    if (trabajo && FIN.includes(trabajo.estado) && !avisado.current) {
      avisado.current = true;
      alTerminar?.(trabajo);
    }
  }, [trabajo, alTerminar]);

  if (!trabajo) return <p className="text-sm text-tenue" role="status">{error ? t("trabajo.noEsta") : t("cargando")}</p>;
  const pct = Math.round(Math.min(1, Math.max(0, trabajo.progreso)) * 100);
  const lleva = segundosDesde(trabajo.iniciado ?? trabajo.creado, ahora);

  if (trabajo.estado === "hecho" && trabajo.medios.length) {
    return (
      <div className={`grid gap-2 ${trabajo.medios.length > 1 ? "grid-cols-2" : "grid-cols-1"}`}>
        {trabajo.medios.map((token, i) => (
          <figure key={token} className="tarjeta m-0 overflow-hidden">
            <a href={urlDeImagen(token)} target="_blank" rel="noreferrer" className="block bg-fondo">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={urlDeImagen(token)} alt={t("trabajo.imagenAlt", { n: i + 1, total: trabajo.medios.length, pedido: trabajo.pedido })} loading="lazy" className="mx-auto max-h-96 w-auto max-w-full object-contain" />
            </a>
            <figcaption className="flex flex-wrap items-center gap-3 px-3 py-2 text-sm">
              {trabajo.modelos?.[i] && <span className="w-full font-medium">{trabajo.modelos[i]}</span>}
              <a className="text-acento underline" href={urlDeImagen(token)} target="_blank" rel="noreferrer">{t("abrir")}</a>
              <a className="text-acento underline" href={urlDeImagen(token, "descargar")} download>{t("descargar")}</a>
            </figcaption>
          </figure>
        ))}
      </div>
    );
  }

  if (!enCurso) {
    const mensaje = trabajo.estado === "fallido" ? explicar(trabajo.error).simple || t("trabajo.fallido") : t(`trabajo.${trabajo.estado === "hecho" ? "fallido" : trabajo.estado}` as "trabajo.fallido");
    return (
      <div className="tarjeta flex flex-wrap items-center gap-3 p-3 text-sm" role="status">
        <span className="min-w-0 flex-1">{mensaje}</span>
        {trabajo.pedido && alPedirDeNuevo && <button type="button" className="boton" onClick={() => alPedirDeNuevo(trabajo.pedido)}>{t("trabajo.pedirDeNuevo")}</button>}
      </div>
    );
  }

  const progresoTrabajo = function () {
    return (
      <div className="h-1.5 overflow-hidden rounded-full bg-white/10" role="progressbar" aria-label={t("trabajo.progreso")} aria-valuemin={0} aria-valuemax={100} aria-valuenow={trabajo.estado === "pendiente" ? undefined : pct}>
        <div className={`h-full origin-left bg-acento transition-transform duration-300 ease-out motion-reduce:transition-none ${trabajo.estado === "pendiente" ? "w-1/4 animate-pulse motion-reduce:animate-none" : "w-full"}`} style={trabajo.estado === "pendiente" ? undefined : { transform: `scaleX(${Math.max(4, pct) / 100})` }} />
      </div>
    );
  };

  return (
    <div className="tarjeta space-y-2 p-3 text-sm" role="status" aria-live="polite">
      <div className="flex items-center justify-between gap-3">
        <span className="min-w-0 flex-1 truncate font-medium">{trabajo.pedido}</span>
        <button type="button" className="boton" onClick={async () => { await pedirJson(`/api/shady/imagenes/${encodeURIComponent(trabajo.id)}`, { method: "DELETE" }).catch(() => {}); await recargar(); }}>{t("trabajo.cancelar")}</button>
      </div>
      {progresoTrabajo()}
      <p className="text-tenue">
        {t(`trabajo.${trabajo.estado === "corriendo" ? "corriendo" : trabajo.estado === "pausado" ? "pausado" : "pendiente"}` as "trabajo.pendiente")}
        {" · "}{t("trabajo.transcurrido", { tiempo: textoSegundos(lleva) })}
        {" · "}{t("trabajo.aprox", { tiempo: textoSegundos(segundosEstimados(trabajo.cantidad)) })}
      </p>
    </div>
  );
}

/** La foto y la acción que trae el enlace, si son válidas. */
function delEnlace(params: Pick<URLSearchParams, "get">) {
  const foto = params.get("foto");
  return { foto: foto && /^m_[a-f0-9]{32}$/.test(foto) ? foto : null, accion: accionFoto(params.get("accion") ?? "")?.id ?? null };
}

/** El formulario al lado de la galería; en el teléfono, uno por vez. Con una receta abierta es grande: va a todo lo ancho. */
function Disposicion({ pagina, receta, creando, formulario, pestanas, children }: {
  pagina: boolean; receta: boolean; creando: boolean; formulario: React.ReactNode; pestanas: React.ReactNode; children: React.ReactNode;
}) {
  const t = useTranslations("shadyImagenes");
  return (
    <div className="mx-auto w-full min-w-0 max-w-6xl flex-1 space-y-3 lg:space-y-5">
      {!receta && (
        <div className={creando ? undefined : "max-lg:sr-only"}>
          {pagina ? <CabeceraEstudio titulo={t("tituloPagina")} texto={t("intro")} /> : (
            <header>
              <h2 className="text-lg font-semibold">{t("titulo")}</h2>
              <p className="text-sm text-tenue">{t("intro")}</p>
            </header>
          )}
        </div>
      )}

      <div className={`flex flex-col gap-3 ${receta ? "" : "lg:grid lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)] lg:grid-rows-[auto_1fr] lg:items-start lg:gap-x-5"}`}>
        <div className={`order-2 min-w-0 ${receta ? "" : "lg:col-start-1 lg:row-span-2 lg:row-start-1"}${creando ? "" : " max-lg:hidden"}`}>
          {formulario}
        </div>

        {pestanas}

        <div className={`order-3 min-w-0${creando ? " hidden" : ""}`}>
          {children}
        </div>
      </div>
    </div>
  );
}

/** `pagina`: la sección «Crear una imagen» del menú, con el encabezado de las demás páginas. */
export function VistaImagenes({ id, pagina = false }: { id?: string; pagina?: boolean }) {
  const t = useTranslations("shadyImagenes");
  const [pedido, setPedido] = useState("");
  const [formato, setFormato] = useState<FormatoImagen>("cuadrada");
  const [cantidad, setCantidad] = useState<1 | 2 | 4>(1);
  const [elementos, setElementos] = useState<string[]>([]);
  const [comparar, setComparar] = useState<[string, string] | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [fallo, setFallo] = useState<string | null>(null);
  const [mios, setMios] = useState<string[]>(id ? [id] : []);
  // «Crear» es pestaña sólo en el teléfono: en la PC el formulario está siempre al lado.
  const angosta = useAngosta();
  // «Hacer algo con esta foto» llega con `?foto=m_…`; un enlace directo, con `?accion=quitar`.
  const pedida = delEnlace(useSearchParams());
  const [foto, setFoto] = useState(pedida.foto);
  const [accion, setAccion] = useState<IdAccion | null>(pedida.accion);
  const [conFoto, setConFoto] = useState(true);
  const [pestana, setPestana] = useState<"crear" | "tus" | "descubrir">(id ? "tus" : foto && !accion ? "descubrir" : "crear");
  const ta = useTranslations("acciones");
  const actual = !angosta && pestana === "crear" ? "tus" : pestana;
  const [tema, setTema] = useState<TemaIdea>(TEMAS_IDEAS[0]);
  const campo = useRef<HTMLTextAreaElement>(null);
  const { datos, error, recargar } = useSondeo<ListaImagenes>("/api/shady/imagenes", (d) => (d?.trabajos.some((x) => !FIN.includes(x.estado)) ? 4000 : 20_000));

  const [normal, setNormal] = useState(false);
  const recetas = useRecetasSeccion("imagen", () => setPestana("tus"), pagina && !normal);
  const entradas = useMemo(() => galeriaImagenes(datos, mios, recetas.datos), [datos, mios, recetas.datos]);
  const { barra, visibles, vacio } = useDeNegocio(entradas, { inicial: "todo" });
  const tr = useTranslations("escenas.workflows");
  const paginas = usePaginado(visibles ?? [], [6, 4], "", undefined, "geeper:por-ventana:imagenes");

  const crear = useCallback(async () => {
    if (enviando || pedido.trim().length < 3) return;
    setEnviando(true);
    setFallo(null);
    try {
      const trabajo = await pedirImagen(pedido.trim(), { formato, cantidad, ...(comparar ? { comparar } : { elementos }) });
      setPestana("tus");
      setMios((m) => (m.includes(trabajo) ? m : [trabajo, ...m]));
      setPedido("");
      void recargar();
    } catch (e) {
      setFallo(e instanceof Error ? e.message : "");
    } finally {
      setEnviando(false);
    }
  }, [enviando, pedido, formato, cantidad, comparar, elementos, recargar]);

  const abrirAccion = (cual: IdAccion, con = foto) => {
    setNormal(true);
    recetas.editar(null);
    setFoto(con);
    setAccion(cual);
    setPestana("crear");
  };
  const usar = (texto: string) => {
    setNormal(true);
    setAccion(null);
    setPestana("crear");
    recetas.editar(null);
    setPedido(texto.slice(0, MAX_PEDIDO));
    // Dos cuadros: en el teléfono el formulario recién se muestra en el primero.
    requestAnimationFrame(() => requestAnimationFrame(() => { campo.current?.focus(); campo.current?.scrollIntoView({ block: "nearest", behavior: "smooth" }); }));
  };

  const sinWan = datos ? !datos.listo : false;

  function comparadores() {
    const modelos = datos?.modelos ?? [];
    if (modelos.length < 2) return null;
    return (
      <div className="w-full space-y-2 text-sm">
        <label className="flex items-center gap-2"><input type="checkbox" checked={!!comparar} onChange={(e) => setComparar(e.target.checked ? [modelos[0]!.id, modelos[1]!.id] : null)} />{t("comparar")}</label>
        {comparar && (
          <div className="flex flex-wrap gap-2">
            {([0, 1] as const).map((i) => (
              <select key={i} aria-label={t("compararModelo", { n: i + 1 })} className="campo w-auto min-w-0 flex-1 py-1" value={comparar[i]} onChange={(e) => setComparar(i ? [comparar[0], e.target.value] : [e.target.value, comparar[1]])}>
                {modelos.map((m) => <option key={m.id} value={m.id} disabled={m.id === comparar[1 - i]}>{m.nombre}</option>)}
              </select>
            ))}
            <p className="text-xs text-tenue">{t("compararNota")}</p>
          </div>
        )}
      </div>
    );
  }

  function formularioImagen() {
    return (
      <form className="tarjeta space-y-3 p-3 sm:p-4" onSubmit={(e) => { e.preventDefault(); void crear(); }}>
        <label htmlFor="shady-imagen-pedido" className="sr-only">{t("pedidoEtiqueta")}</label>
        <textarea
          id="shady-imagen-pedido"
          ref={campo}
          className="campo min-h-24 resize-y text-base lg:min-h-32"
          rows={3}
          maxLength={MAX_PEDIDO}
          value={pedido}
          placeholder={t("pedidoPlaceholder")}
          onChange={(e) => setPedido(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) { e.preventDefault(); void crear(); } }}
        />
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <fieldset className="flex items-center gap-1.5 border-0 p-0">
            <legend className="sr-only">{t("formatoEtiqueta")}</legend>
            {FORMATOS.map((f) => (
              <button key={f} type="button" aria-pressed={formato === f} onClick={() => setFormato(f)} className={`pastilla-sutil ${formato === f ? "bg-white/15 text-white" : ""}`}>{t(`formato.${f}`)}</button>
            ))}
          </fieldset>
          <label className="flex items-center gap-2 text-sm text-tenue">
            <span>{t("cantidadEtiqueta")}</span>
            <select className="campo w-auto py-1" disabled={!!comparar} value={comparar ? 2 : cantidad} onChange={(e) => setCantidad(Number(e.target.value) as 1 | 2 | 4)}>
              {CANTIDADES.map((n) => <option key={n} value={n}>{t(`cantidad.${n}`)}</option>)}
            </select>
          </label>
          {!comparar && <ElegirElementos valor={elementos} cambiar={setElementos} />}
          {comparadores()}
          <span className="ml-auto text-xs text-tenue" aria-hidden="true">{t("letras", { n: pedido.length, max: MAX_PEDIDO })}</span>
          <button type="submit" className="boton boton-primario" disabled={enviando || pedido.trim().length < 3 || sinWan}>{enviando ? t("creando") : t("crear")}</button>
        </div>
        {fallo !== null && <p role="alert" className="text-sm text-red-300">{fallo || t("trabajo.fallido")}</p>}
        {sinWan && (
          <p className="text-sm text-amber-200">
            {t("falta")} <EnlaceDiagnostico>{t("abrirSistema")}</EnlaceDiagnostico>
          </p>
        )}
        <p className="text-xs text-tenue">{t("aviso")}</p>
      </form>
    );
  }

  const editar = (c: Parameters<typeof recetas.editar>[0]) => { setPestana("crear"); recetas.editar(c); };
  const receta = !!recetas.formulario;
  const abierta = accion && accionFoto(accion);

  function pestanas() {
    return (
      <div role="tablist" aria-label={t("pestanas")} className="order-1 flex gap-1.5 border-b border-borde pb-2">
        {(["crear", "tus", "descubrir"] as const).map((p) => (
          <button key={p} type="button" role="tab" id={`shady-img-tab-${p}`} aria-selected={actual === p} aria-controls={p === "crear" ? undefined : `shady-img-panel-${p}`} onClick={() => setPestana(p)} className={`pastilla-sutil ${p === "crear" ? "lg:hidden! " : ""}${actual === p ? "bg-white/15 text-white" : ""}`}>
            {p === "crear" ? t("pestanaCrear") : p === "tus" ? t("tusImagenes") : t("descubrir")}
          </button>
        ))}
      </div>
    );
  }

  /** Una que se está haciendo, una hecha con una receta o una imagen suelta. */
  function tarjeta(item: (typeof entradas)[number]) {
    if ("pendiente" in item) return (
      <li key={item.clave} className="min-w-0">
        <ImagenDeTrabajo trabajoId={item.pendiente} alTerminar={t => {
          if (t.estado === "hecho") setMios(m => m.filter(x => x !== t.id));
          void recargar();
        }} alPedirDeNuevo={usar} />
      </li>
    );
    if ("corrida" in item) {
      const c = item.corrida;
      const salida = c.salidas[0];
      if (item.trabajo || c.estado !== "hecha" || c.salidas.length !== 1 || salida?.tipo !== "imagen") {
        return <li key={item.clave} className="min-w-0"><TarjetaCorrida c={c} t={item.trabajo} cambio={recetas.recargar} editar={editar} /></li>;
      }
      const ruta = `workflows/${c.id}/${salida.archivo}`;
      return (
        <TarjetaImagen key={item.clave} titulo={c.titulo} url={archivo(ruta)} descarga={archivo(ruta, true)}>
          <UsarEnVideo corrida={c.id} archivo={salida.archivo} />
          <button type="button" className="boton text-xs" onClick={() => editar(c)}>{tr("editar")}</button>
          <Eliminar corrida={c} cambio={recetas.recargar} />
        </TarjetaImagen>
      );
    }
    const img = item.imagen;
    return (
      <TarjetaImagen key={item.clave} titulo={img.modelo ? `${img.modelo}: ${img.pedido}` : img.pedido} url={urlDeImagen(img.token)} miniatura={urlDeImagen(img.token, "miniatura")} descarga={urlDeImagen(img.token, "descargar")}>
        {img.accion && img.origen && <a className="text-acento underline" href={urlDeImagen(img.origen)} target="_blank" rel="noreferrer">{ta("antes")}</a>}
        <button type="button" className="boton text-xs" onClick={() => { const a = accionFoto(img.accion ?? ""); if (a) abrirAccion(a.id, img.origen ?? null); else usar(img.pedido); }}>{t("repetir")}</button>
        <button type="button" className="boton text-xs" onClick={() => { setFoto(img.token); setConFoto(true); setPestana("descubrir"); }}>{ta("otraAccion")}</button>
        <button type="button" className="boton text-xs" aria-label={t("quitarEtiqueta")} onClick={async () => {
          try {
            await pedirJson(`/api/shady/imagenes/${encodeURIComponent(img.token)}`, { method: "DELETE" });
            await recargar();
          } catch (e) { setFallo(e instanceof Error ? e.message : ""); }
        }}>{t("quitar")}</button>
      </TarjetaImagen>
    );
  }

  function tusImagenes() {
    return (
      <section role="tabpanel" id="shady-img-panel-tus" aria-labelledby="shady-img-tab-tus">
        {error && <p role="alert">{t("errorLista")}</p>}
        {fallo && <p role="alert" className="text-sm text-red-300 lg:hidden">{fallo}</p>}
        {recetas.error && <p role="alert">{recetas.error}</p>}
        {barra}
        {vacio}
        {(!visibles || (!datos && !error) || (!recetas.datos && !recetas.error)) && <p role="status">{t("cargando")}</p>}
        {datos && recetas.datos && !entradas.length && (
          <div className="tarjeta space-y-3 p-4 text-sm">
            <p className="text-tenue">{t("sinImagenes")}</p>
            <button type="button" className="boton" onClick={() => setPestana("descubrir")}>{t("irADescubrir")}</button>
          </div>
        )}
        <ul className="my-3 grid list-none grid-cols-2 items-start gap-2 p-0 md:grid-cols-3 lg:gap-3">
          {paginas.pagina.map(tarjeta)}
        </ul>
        {paginas.botones}
      </section>
    );
  }

  function descubrir() {
    return (
      <section role="tabpanel" id="shady-img-panel-descubrir" aria-labelledby="shady-img-tab-descubrir" className="space-y-3">
        <div role="group" aria-label={ta("queHacer")} className="flex gap-1.5">
          {[true, false].map((x) => <button key={String(x)} type="button" aria-pressed={conFoto === x} onClick={() => setConFoto(x)} className={`pastilla-sutil ${conFoto === x ? "bg-white/15 text-white" : ""}`}>{x ? ta("conTuFoto") : ta("desdeCero")}</button>)}
        </div>
        {conFoto ? <GaleriaAcciones foto={foto} soltarFoto={() => setFoto(null)} hechas={datos?.imagenes ?? []} abrir={abrirAccion} /> : <>
        <div role="group" aria-label={t("temasEtiqueta")} className="flex flex-wrap gap-1.5">
          {TEMAS_IDEAS.map((x) => (
            <button key={x} type="button" aria-pressed={tema === x} onClick={() => setTema(x)} className={`pastilla-sutil ${tema === x ? "bg-white/15 text-white" : ""}`}>{t(`temas.${x}`)}</button>
          ))}
        </div>
        <IdeasDelTema tema={tema} usar={(p) => usar(p)} />
        </>}
      </section>
    );
  }

  return (
    <DestinoCtx.Provider value={recetas.destino}>
      <Disposicion pagina={pagina} receta={receta} creando={actual === "crear"} pestanas={pestanas()}
        formulario={recetas.formulario ?? (abierta ? <FormAccionFoto key={`${abierta.id}-${foto}`} accion={abierta} foto={foto} cerrar={() => { setAccion(null); setPestana("descubrir"); }} alPedir={(trabajo) => { setAccion(null); setFoto(null); setMios((m) => [trabajo, ...m]); setPestana("tus"); void recargar(); }} /> : formularioImagen())}>
        {actual !== "descubrir" ? tusImagenes() : descubrir()}
      </Disposicion>
    </DestinoCtx.Provider>
  );
}

function IdeasDelTema({ tema, usar }: { tema: TemaIdea; usar: (pedido: string) => void }) {
  const t = useTranslations("shadyImagenes");
  const ideas = ideasValidas((t.raw as (k: string) => unknown)(`ideas.${tema}`));
  return (
    <ul className="grid list-none grid-cols-2 gap-2 p-0">
      {ideas.map((i) => (
        <li key={i.titulo}>
          <button type="button" onClick={() => usar(i.pedido)} className="tarjeta block w-full p-3 text-left transition-colors duration-150 hover:bg-white/5">
            <span className="block text-sm font-medium">{i.titulo}</span>
            <span className="mt-1 line-clamp-3 text-xs text-tenue lg:text-sm">{i.pedido}</span>
            <span className="sr-only">{t("usarIdea")}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

function TarjetaImagen({ titulo, url, miniatura, descarga, children }: {
  titulo: string; url: string; miniatura?: string; descarga: string; children: React.ReactNode;
}) {
  const t = useTranslations("shadyImagenes");
  return (
    <li className="tarjeta min-w-0 overflow-hidden">
      <a href={url} target="_blank" rel="noreferrer" className="block aspect-square bg-fondo lg:aspect-[3/2]">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={miniatura ?? url} alt={t("imagenDe", { pedido: titulo })} loading="lazy" className="size-full object-contain" />
      </a>
      <div className="space-y-2 p-2 lg:p-3">
        <p className="line-clamp-2 break-words text-xs text-tenue" title={titulo}>{titulo}</p>
        <div className="flex flex-wrap items-center gap-1.5 text-xs [&_.boton]:px-2! [&_.boton]:py-1!">
          <a className="text-acento underline" href={descarga} download>{t("descargar")}</a>
          {children}
        </div>
      </div>
    </li>
  );
}
