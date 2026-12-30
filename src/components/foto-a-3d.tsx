"use client";
/**
 * «De foto a 3D» (una cosa, una persona, un animal) y «Un lugar en 3D» (lo que se ve en la foto, con
 * profundidad): elegir la foto, elegir cómo y pedirlo. Lo hace ComfyUI con la tarjeta (src/servicios/foto3d.ts).
 */
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { DETALLES_FOTO3D, MODOS_DE_PAGINA, pareceFoto360, type DetalleFoto3d, type ModoFoto3d, type PaginaFoto3d } from "@/lib/foto3d-catalogo";
import { haceCuanto } from "@/lib/formato";
import { Aviso, Barra } from "./comun";
import { useDeNegocio } from "./de-negocio";
import { CabeceraEstudio, cancelarEstudio, ElegirImagen, enCurso, pedirEstudio, urlImagen, useEstudio, type ImagenBiblioteca, type TrabajoEstudio } from "./estudio-comun";
import { AccionesModelo3d } from "./modelo-3d-acciones";
import { VersionLiviana } from "./modelo-3d-liviano";
import { mostrarLugar, Secciones, useAngosta, usePaginado } from "./ventanas";
import { Visor3d, type VistaModelo } from "./visor3d";

const VISTA: Record<ModoFoto3d, VistaModelo> = { objeto: "objeto", forma: "objeto", lugar: "lugar", lugar360: "adentro" };
const TARJETA = "min-w-0 space-y-4 rounded-[var(--radius-tarjeta)] border border-white/[.06] bg-panel p-4";
/** Lo mismo para el modelo, el avance y el hueco vacío: al terminar, nada salta. */
const ALTO = "h-80 sm:h-[min(48svh,44rem)] sm:min-h-72";

/** Los pedidos que se muestran: sin los que fallaron si la misma foto salió bien después (función pura). */
export function pedidosVisibles(trabajos: TrabajoEstudio[]): TrabajoEstudio[] {
  return trabajos.filter((x, i) => x.modo && x.estado !== "cancelado"
    && (x.medios.length > 0 || enCurso(x) || !trabajos.slice(0, i).some((y) => y.medios.length > 0 && y.modo === x.modo && y.origen[0] === x.origen[0])));
}

/** El pedido elegido, en grande: cómo va, qué pasó si no salió, o el modelo para girarlo con lo que se puede hacer. */
function Escenario({ trabajo, liviano, recargar, reintentar, enviando }: {
  trabajo: TrabajoEstudio; liviano?: TrabajoEstudio; recargar: () => Promise<unknown>; reintentar: () => void; enviando: boolean;
}) {
  const t = useTranslations("media.foto3d");
  const tx = useTranslations("media.estudioComun");
  const [verLiviano, setVerLiviano] = useState(false);
  const [fallo, setFallo] = useState<string | null>(null);
  const foto = trabajo.origen[0] ? urlImagen(trabajo.origen[0], true) : undefined;
  const vista = VISTA[trabajo.modo ?? "objeto"];
  const completo = trabajo.medios[0];
  const ligero = liviano?.medios[0];
  const token = verLiviano && ligero ? ligero : completo;
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <h2 className="text-sm font-medium">{trabajo.que} <span className="font-normal text-tenue">· {haceCuanto(trabajo.creado)}</span></h2>
        {completo && ligero && (
          <div className="segmentado" role="group" aria-label={t("version")}>
            {[false, true].map((l) => <button key={String(l)} type="button" className="segmento" aria-pressed={verLiviano === l} onClick={() => setVerLiviano(l)}>{t(l ? "ligera" : "completa")}</button>)}
          </div>
        )}
      </div>
      {token ? (
        <>
          <Visor3d key={token} src={urlImagen(token)} nombre={trabajo.que} foto={foto} vista={vista} className={ALTO} />
          <AccionesModelo3d key={`a-${token}`} token={token} />
          {vista === "objeto" && !ligero && completo && <VersionLiviana modelo={completo} caras={null} trabajo={liviano} recargar={recargar} />}
        </>
      ) : (
        <div className={`relative grid place-items-center overflow-hidden rounded-[10px] border border-borde bg-fondo p-4 ${ALTO}`}>
          {/* eslint-disable-next-line @next/next/no-img-element -- miniatura local */}
          {foto && <img src={foto} alt="" className="absolute inset-0 size-full object-contain opacity-25" />}
          <div className="relative w-full max-w-sm space-y-3 rounded-[var(--radius-tarjeta)] border border-white/[.06] bg-panel p-4 text-center text-sm">
            {enCurso(trabajo) ? (
              <>
                <p role="status"><span key={trabajo.etapa} className="enfoca">{trabajo.estado === "pendiente" ? tx("enFila") : trabajo.etapa}</span></p>
                <Barra valor={trabajo.progreso} etiqueta={tx("avanceDe", { que: trabajo.que })} />
                <button type="button" className="boton" onClick={() => void cancelarEstudio(trabajo.id).then(recargar).catch((e: Error) => setFallo(e.message))}>{tx("cancelar")}</button>
              </>
            ) : (
              <>
                <p className="[overflow-wrap:anywhere]">{trabajo.estado === "fallido" ? tx("noSePudoHacer", { error: trabajo.error ?? tx("errorSinDetalle") }) : tx("seCorto")}</p>
                <button type="button" className="boton boton-primario" disabled={enviando} onClick={reintentar}>{enviando ? t("pidiendo") : t("reintentar")}</button>
              </>
            )}
            {fallo && <p className="text-xs text-amber-300" role="alert">{fallo}</p>}
          </div>
        </div>
      )}
    </>
  );
}

/** Todo lo pedido, en miniaturas: tocar una la pone en grande. */
function Pedidos({ trabajos, elegido, elegir }: { trabajos: TrabajoEstudio[]; elegido?: string; elegir: (id: string) => void }) {
  const t = useTranslations("media.foto3d");
  const { pagina, botones } = usePaginado(trabajos, [12, 4], "", undefined, "geeper:por-ventana:foto-a-3d");
  return (
    <>
    <ul className="rejilla-miniaturas gap-3 max-sm:gap-2">
      {pagina.map((x) => (
        <li key={x.id}>
          <button type="button" onClick={() => elegir(x.id)} aria-pressed={x.id === elegido}
            className={`block w-full overflow-hidden rounded-[10px] border bg-panel text-left ${x.id === elegido ? "border-sky-400 ring-2 ring-sky-400" : "border-borde hover:border-white/40"}`}>
            <span className="block aspect-square bg-fondo">
              {/* eslint-disable-next-line @next/next/no-img-element -- miniatura local */}
              {x.origen[0] && <img src={urlImagen(x.origen[0], true)} alt="" loading="lazy" className={`size-full object-cover ${x.medios.length ? "" : "opacity-40"}`} />}
            </span>
            <span className="block space-y-0.5 px-3 py-2 text-xs">
              <span className="block truncate font-medium">{x.que}</span>
              {x.medios.length ? <span className="block text-tenue">{haceCuanto(x.creado)}</span> : <span className={`block ${enCurso(x) ? "text-enlace" : "text-naranja"}`}>{t(enCurso(x) ? "haciendose" : "noSalio")}</span>}
            </span>
          </button>
        </li>
      ))}
    </ul>
    {botones}
    </>
  );
}

export function FotoA3d({ pagina }: { pagina: PaginaFoto3d }) {
  const t = useTranslations("media.foto3d");
  const modos = MODOS_DE_PAGINA[pagina];
  const { datos, error, recargar } = useEstudio(pagina === "objeto" ? "foto3d" : "lugar3d");
  const [imagen, setImagen] = useState<ImagenBiblioteca | null>(null);
  const [modo, setModo] = useState<ModoFoto3d>(modos[0]);
  const [detalle, setDetalle] = useState<DetalleFoto3d>("normal");
  const [liviano, setLiviano] = useState(true);
  const [enviando, setEnviando] = useState(false);
  const [aviso, setAviso] = useState<{ tipo: "ok" | "error"; texto: string } | null>(null);
  // La versión liviana se pide sola con el modelo («foto3d») o después, a mano («liviano»).
  const { datos: aparte, recargar: recargarLivianos } = useEstudio("liviano");
  const [elegido, setElegido] = useState<string | null>(null);
  const listo = datos?.listo.foto3d;
  const angosta = useAngosta();
  // Al pedir o tocar uno, se abre donde se ve en grande.
  const verResultado = () => void mostrarLugar(angosta ? "#foto3d-resultado" : "#foto3d-crear");
  const bajar = listo ? Math.ceil(listo.porBajar[modo] / 1e8) / 10 : 0;

  function elegir(img: ImagenBiblioteca) {
    setImagen(img);
    setAviso(null);
    // Una panorámica se reconoce por su forma: se propone el modo que le va.
    if (pagina === "lugar") setModo(pareceFoto360(img.ancho, img.alto) ? "lugar360" : "lugar");
  }

  async function crear(token: string, como: ModoFoto3d) {
    setEnviando(true);
    setAviso(null);
    try {
      const id = await pedirEstudio({ herramienta: pagina === "objeto" ? "foto3d" : "lugar3d", modo: como, imagen: token, detalle, ...(pagina === "objeto" && liviano ? { liviano: "medio" } : {}) });
      setAviso({ tipo: "ok", texto: t("listoPedido") });
      setElegido(id);
      await recargar();
      if (angosta) verResultado();
    } catch (e) {
      setAviso({ tipo: "error", texto: (e as Error).message });
    } finally {
      setEnviando(false);
    }
  }

  const trabajos = datos?.trabajos ?? [];
  const pedidos = pedidosVisibles(trabajos);
  const { visibles = [], barra, vacio } = useDeNegocio(pedidos);
  const actual = visibles.find((x) => x.id === elegido) ?? visibles.find((x) => enCurso(x) || x.medios.length > 0) ?? visibles[0];
  const livianos = [...(aparte?.trabajos ?? []), ...trabajos.filter((x) => !x.modo)].filter((x) => x.estado !== "cancelado" && x.origen[0] === actual?.medios[0]);
  const liviana = livianos.find((x) => x.medios.length > 0 || enCurso(x)) ?? livianos[0];
  /** Con la foto elegida: en qué se convierte, con cuánto detalle y el botón. */
  function comoHacerlo(imagen: ImagenBiblioteca) {
    return (
      <>
        <div className="overflow-hidden rounded-[10px] border border-borde bg-fondo">
          {/* eslint-disable-next-line @next/next/no-img-element -- imagen local de la biblioteca */}
          <img src={urlImagen(imagen.token)} alt={imagen.nombre} className="h-28 w-full object-contain sm:h-60 lg:h-32" />
        </div>
        <button type="button" className="boton w-full justify-center" onClick={() => { setImagen(null); setAviso(null); }}>{t("elegirOtra")}</button>
        <fieldset className="space-y-2">
          <legend className="mb-2 text-sm font-medium">{t("como")}</legend>
          {modos.map((m) => (
            <label key={m} className={`flex cursor-pointer gap-3 rounded-[10px] border p-3 lg:py-2 ${modo === m ? "border-sky-400 bg-sky-950/30" : "border-borde hover:border-white/40"}`}>
              <input type="radio" name="modo3d" className="mt-1" checked={modo === m} onChange={() => setModo(m)} />
              <span><span className="block text-sm font-medium">{t(`modos.${m}.titulo`)}</span><span className="block text-xs text-tenue">{t(`modos.${m}.texto`)}</span></span>
            </label>
          ))}
        </fieldset>
        {modo === "objeto" && (
          <label className="block text-sm font-medium">{t("detalle")}
            <select className="campo mt-1" value={detalle} onChange={(e) => setDetalle(e.target.value as DetalleFoto3d)}>
              {DETALLES_FOTO3D.map((d) => <option key={d} value={d}>{t(`detalles.${d}`)}</option>)}
            </select>
          </label>
        )}
        {pagina === "objeto" && (
          <label className="flex cursor-pointer gap-3 text-sm">
            <input type="checkbox" className="mt-1" checked={liviano} onChange={(e) => setLiviano(e.target.checked)} />
            <span><span className="block font-medium">{t("liviano")}</span><span className="block text-xs text-tenue">{t("livianoExplica")}</span></span>
          </label>
        )}
        {modo === "lugar360" && !pareceFoto360(imagen.ancho, imagen.alto) && <Aviso tipo="alerta">{t("noEs360")}</Aviso>}
        <button type="button" className="boton boton-primario w-full justify-center" disabled={enviando || !listo?.comfyui} onClick={() => void crear(imagen.token, modo)}>{enviando ? t("pidiendo") : t("crear")}</button>
        <p className="text-xs text-tenue">{t(`tarda.${pagina}`)}{bajar > 0 ? ` ${t("primeraVez", { gb: bajar })}` : ""}</p>
      </>
    );
  }
  const formulario = (
    <div className={`${TARJETA} space-y-3!`}>
      {listo && !listo.comfyui && <Aviso tipo="alerta">{t.rich("faltaComfy", { enlace: (c) => <Link className="underline" href="/workflows">{c}</Link> })}</Aviso>}
      {imagen ? comoHacerlo(imagen) : (
        <>
          <ElegirImagen titulo={t("eligeFoto")} alElegir={elegir} />
          <p className="text-xs text-tenue">{t(`${pagina}.consejo`)}</p>
        </>
      )}
      {aviso && <Aviso tipo={aviso.tipo}>{aviso.texto}</Aviso>}
      {error && <Aviso tipo="error">{t("noSePudoLeer", { error })}</Aviso>}
      <p className="text-sm"><Link href="/modelos-3d" className="underline">{t("verTodos")}</Link></p>
    </div>
  );
  const resultado = (
    <div className={TARJETA}>
      {actual ? (
        <Escenario key={actual.id} trabajo={actual} liviano={liviana} enviando={enviando} recargar={() => Promise.all([recargar(), recargarLivianos()])}
          reintentar={() => void crear(actual.origen[0]!, actual.modo!)} />
      ) : (
        <div className={`grid place-items-center rounded-[10px] border border-dashed border-borde p-6 text-center text-sm text-tenue ${ALTO}`}>{datos && !vacio ? t(`${pagina}.vacio`) : vacio}</div>
      )}
    </div>
  );
  const hayHechos = visibles.length > 1 || pedidos.length > visibles.length;
  return (
    <section className="space-y-3 lg:space-y-4">
      <CabeceraEstudio titulo={t(`${pagina}.titulo`)} texto={t(`${pagina}.texto`)} />
      {/* En la PC, la foto y el resultado van lado a lado; en el teléfono, cada uno en su pestaña. */}
      <Secciones grupo="foto3d" etiqueta={t(`${pagina}.titulo`)} items={[
        angosta ? { id: "foto", titulo: t("pestanas.foto"), contenido: formulario }
          : { id: "crear", titulo: t("pestanas.crear"), contenido: <div className="grid gap-4 xl:grid-cols-[23rem_minmax(0,1fr)] xl:items-start">{formulario}{resultado}</div> },
        angosta && { id: "resultado", titulo: t("pestanas.resultado"), contenido: resultado },
        hayHechos && { id: "hechos", titulo: t("pestanas.hechos"), contenido: (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="titulo-grupo">{t("loQueHiciste")}</h2>
              {barra}
            </div>
            <Pedidos trabajos={visibles} elegido={actual?.id} elegir={(id) => { setElegido(id); verResultado(); }} />
          </div>
        ) },
      ]} />
    </section>
  );
}
