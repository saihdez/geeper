"use client";
/**
 * «Programas»: Geeper maneja otros programas por ti (CLI-Anything). Eliges uno, pides algo en palabras,
 * la IA (Nemotron, o la de esta computadora) prepara la orden, Geeper te dice qué va a hacer y sólo lo hace cuando pulsas
 * «Hacerlo» (lib/programas-texto.ts).
 */
import { SelectorModelo } from "@/components/selector-modelo";
import { useMemo, useState, useSyncExternalStore } from "react";
import { useTranslations } from "next-intl";
import { useEtapaSimple, useFraseServidor } from "@/i18n/textos";
import {
  DE_GEEPER, GRUPOS_PROGRAMAS, coincidePrograma, grupoPrograma, instruccionClaude, ordenEnTexto, pareceFuente, usaTarjeta,
  type GrupoPrograma, type ProgramaCatalogo, type PropuestaOrden,
} from "@/lib/programas-texto";
import { useAccionesPaleta } from "./paleta";
import { Aviso, AvisoTarjeta, Cargando, Estado, LineaFalta, faltanConGuardar, haceCuanto, postJson, useGuardeAntes, useSondeo } from "./comun";
import { ruta } from "@/lib/web";
import { mostrarLugar, Secciones, usePaginado } from "./ventanas";

type Fila = ProgramaCatalogo & { instalado: boolean; instalable: boolean };
interface TrabajoPrograma {
  id: string; tipo: string; estado: string; etapa: string | null; error: string | null; creado: string;
  resultado: { salida?: string; archivos?: string[]; programa?: string | null } | null;
  payload: { programa?: string | null; args?: string[] } | null;
}
interface Datos { listo: boolean; programas: Fila[]; aviso: string | null; trabajos: TrabajoPrograma[]; pip: string }

const enMarcha = (d: Datos | null) => !!d?.trabajos.some((t) => t.estado === "pendiente" || t.estado === "corriendo");
const nombreDe = (p: Pick<ProgramaCatalogo, "name" | "display_name">) => p.display_name ?? p.name;

/** El id de cada grupo de la página en los mensajes («programas.grupos.<id>»). */
const ID_GRUPO: Record<GrupoPrograma, "geeper" | "media" | "video" | "conexiones"> = {
  "Los que Geeper ya usa": "geeper", "Tus apps de Media": "media", "Video, sonido e imagen": "video", Conexiones: "conexiones",
};

/** Qué hace un programa, en el idioma de la interfaz: lo de Geeper, o lo que dice el catálogo. */
const sinCambios = () => () => {};

function useQueHace() {
  const t = useTranslations("shady.programas");
  return (p: Pick<ProgramaCatalogo, "name" | "description">) => (p.name in DE_GEEPER ? t(`que.${p.name as "blender"}`) : p.description);
}

export function Programas() {
  const t = useTranslations("shady.programas");
  const queHace = useQueHace();
  const { datos, error, recargar } = useSondeo<Datos>("/api/programas", (d) => (enMarcha(d) ? 2000 : 30_000));
  const [elegido, setElegido] = useState<string | null>(null);
  // Lo que pidió en el chat del asistente (?pedido=): queda escrito al elegir el programa.
  const pedidoChat = useSyncExternalStore(sinCambios, () => new URLSearchParams(window.location.search).get("pedido")?.slice(0, 800) ?? null, () => null);
  const tAsistente = useTranslations("asistente");
  const [busqueda, setBusqueda] = useState("");
  const [msg, setMsg] = useState<string | null>(null);

  const instalando = useMemo(() => new Set((datos?.trabajos ?? [])
    .filter((t) => t.tipo === "programa.instalar" && (t.estado === "pendiente" || t.estado === "corriendo"))
    .map((t) => t.payload?.programa ?? "")), [datos]);
  const programa = datos?.programas.find((p) => p.name === elegido) ?? null;

  async function pedirPost(url: string, cuerpo: unknown) {
    setMsg(null);
    try {
      await postJson(url, cuerpo);
    } catch (e) {
      setMsg(e instanceof Error ? e.message : String(e));
    }
    await recargar();
  }

  useAccionesPaleta("programas", (datos?.programas ?? []).filter((p) => p.instalado).map((p) => ({
    id: `programa:${p.name}`,
    titulo: t("paleta.titulo", { nombre: nombreDe(p) }),
    grupo: t("paleta.grupo"),
    palabras: `${p.name} ${p.category ?? ""} ${t("paleta.palabras")}`,
    detalle: queHace(p),
    hacer: () => { setElegido(p.name); mostrarLugar("#pedir-programa"); },
  })));

  const propios = (datos?.programas ?? []).filter((p) => grupoPrograma(p));
  const otros = (datos?.programas ?? []).filter((p) => !grupoPrograma(p));
  // Al buscar se busca en todos (también en los grupos de arriba: «craft» encuentra las apps de Media).
  const otrosFiltrados = busqueda.trim()
    ? (datos?.programas ?? []).filter((p) => coincidePrograma(p, busqueda))
    : otros.filter((p) => p.instalado || p._source === "local");

  const tarjeta = (p: Fila) => (
    <li key={p.name} className={`tarjeta flex min-w-0 flex-col gap-2 p-4 max-sm:gap-1 max-sm:p-3 ${elegido === p.name ? "ring-2 ring-acento" : ""}`}>
      <h3 className="font-medium">{nombreDe(p)}</h3>
      <p className="text-sm max-sm:line-clamp-2 max-sm:text-xs">{queHace(p)}</p>
      {p.requires && (
        <details className="text-xs text-tenue">
          <summary className="cursor-pointer">{t("necesita")}</summary>
          <p className="mt-1 break-words">{p.requires}</p>
          {/* En el teléfono la tarjeta corta la descripción: entera va acá. */}
          <p className="mt-1 break-words sm:hidden">{queHace(p)}</p>
        </details>
      )}
      <div className="mt-auto flex flex-wrap items-center gap-2 pt-2 max-sm:pt-1">
        {p.instalado ? (
          <button type="button" className="boton boton-primario" onClick={() => { setElegido(p.name); mostrarLugar("#pedir-programa"); }}>
            {t("pedirleAlgo")}
          </button>
        ) : instalando.has(p.name) ? (
          <span className="text-xs text-tenue" role="status">{t("instalando")}</span>
        ) : p.instalable ? (
          <button type="button" className="boton" onClick={() => void pedirPost(`/api/programas/${p.name}`, { accion: "instalar" })}>{t("instalar")}</button>
        ) : (
          <span className="text-xs text-tenue">{t("aMano")}</span>
        )}
        {usaTarjeta(p.name, p.category) && <span className="text-xs text-tenue">{t("usaTarjeta")}</span>}
      </div>
    </li>
  );

  function preparacion() {
    return (
      datos && !datos.listo && (
        <div className="tarjeta space-y-2 p-4">
          <p>{t("preparar")}</p>
          {instalando.has("") || datos.trabajos.some((t) => t.tipo === "programa.instalar" && !t.payload?.programa && (t.estado === "pendiente" || t.estado === "corriendo"))
            ? <p className="text-sm text-tenue" role="status">{t("preparando")}</p>
            : <button type="button" className="boton boton-primario" onClick={() => void pedirPost("/api/programas", { accion: "preparar" })}>{t("botonPreparar")}</button>}
        </div>
      )
    );
  }

  function pedidoProgramas() {
    return (
      datos?.listo && (
        <>
          {datos.aviso && <Aviso tipo="alerta">{datos.aviso}</Aviso>}
<Secciones grupo="programas" etiqueta={t("titulo")} items={[
            { id: "pedir", titulo: t("pedirTitulo"), contenido: (
              <section id="pedir-programa" aria-label={t("pedirTitulo")}>
            {programa?.instalado
              ? <PedirAlgo key={programa.name} p={programa} inicial={pedidoChat} alTerminar={recargar} alCerrar={() => setElegido(null)} />
              : <p className="text-sm text-tenue">{pedidoChat ? tAsistente("pedidoProgramas", { pedido: pedidoChat }) : t("pedirVacio")}</p>}
          </section>
            ) },
            datos.trabajos.length > 0 && { id: "recientes", titulo: t("recientes.titulo"), aviso: enMarcha(datos), contenido: <Recientes trabajos={datos.trabajos} programas={datos.programas} /> },
            ...GRUPOS_PROGRAMAS.map((g) => {
              const del = propios.filter((p) => grupoPrograma(p) === g);
              return del.length > 0 && { id: ID_GRUPO[g], titulo: t(`grupos.${ID_GRUPO[g]}`), contenido: <ListaProgramas lista={del} tarjeta={tarjeta} /> };
            }),
            { id: "demas", titulo: t("todosLosDemas", { n: otros.length }), contenido: (
              <>
            <input type="search" className="campo w-full max-w-md" placeholder={t("buscarPlaceholder")}
              aria-label={t("buscarEtiqueta")} value={busqueda} onChange={(e) => setBusqueda(e.target.value)} />
            {!busqueda.trim() && <p className="text-xs text-tenue">{t("buscarAyuda")}</p>}
            <ListaProgramas key={busqueda} lista={otrosFiltrados} tarjeta={tarjeta} />
            {busqueda.trim() && !otrosFiltrados.length && <p className="text-sm text-tenue">{t("sinCoincidencia", { busqueda })}</p>}
              </>
            ) },
            { id: "nuevo", titulo: t("nuevo.pestana"), contenido: <ProgramaNuevo pip={datos.pip} /> },
          ]} />
        </>
      )
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="titulo-pagina">{t("titulo")}</h1>
        <p className="mt-1 max-w-3xl text-sm text-tenue max-sm:hidden">
          {t("intro")}
        </p>
      </div>
      {error && <Aviso tipo="error">{t("errorLista", { error })}</Aviso>}
      {msg && <Aviso tipo="error">{msg}</Aviso>}
      {!datos && !error && <Cargando>{t("cargando")}</Cargando>}

      {preparacion()}

      {pedidoProgramas()}
    </div>
  );
}

function ListaProgramas({ lista, tarjeta }: { lista: Fila[]; tarjeta: (p: Fila) => React.ReactNode }) {
  const { pagina, botones } = usePaginado(lista, 6, "", undefined, "geeper:por-ventana:programas");
  return (
    <>
      <ul className="rejilla-tarjetas gap-3 max-sm:gap-2 max-sm:[--min-tarjeta:9rem]">{pagina.map(tarjeta)}</ul>
      {botones}
    </>
  );
}

/** Pedido en palabras → orden propuesta por la IA → «Hacerlo». */
function PedirAlgo({ p, inicial, alTerminar, alCerrar }: { p: Fila; inicial?: string | null; alTerminar: () => Promise<void>; alCerrar: () => void }) {
  const t = useTranslations("shady.programas");
  const tPedir = useTranslations("shady.programas.pedir");
  const queHace = useQueHace();
  const [pedido, setPedido] = useState(inicial ?? "");
  const [pensando, setPensando] = useState(false);
  const [propuesta, setPropuesta] = useState<(PropuestaOrden & { comando: string }) | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [enviado, setEnviado] = useState(false);
  const tarjetaGpu = usaTarjeta(p.name, p.category);
  const guarde = useGuardeAntes();
  const faltan = tarjetaGpu ? faltanConGuardar(guarde) : [];

  async function proponer() {
    setError(null);
    setPropuesta(null);
    setEnviado(false);
    setPensando(true);
    try {
      setPropuesta(await postJson(`/api/programas/${p.name}`, { accion: "proponer", pedido }));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setPensando(false);
    }
  }

  async function hacer() {
    if (!propuesta) return;
    setError(null);
    try {
      await postJson(`/api/programas/${p.name}`, { accion: "correr", args: propuesta.args });
      setEnviado(true);
      setPropuesta(null);
      await alTerminar();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }

  return (
    <div className="tarjeta space-y-3 p-4">
      <div className="flex items-baseline justify-between gap-2">
        <p className="font-medium">{nombreDe(p)}</p>
        <button type="button" className="text-xs text-tenue underline" onClick={alCerrar}>{tPedir("elegirOtro")}</button>
      </div>
      <label className="block text-sm">
        {tPedir("queHago")}
        <textarea className="campo mt-1 w-full" rows={3} maxLength={800} value={pedido} onChange={(e) => setPedido(e.target.value)}
          placeholder={tPedir("ejemplo", { texto: p.name in DE_GEEPER ? queHace(p) ?? "" : t.has(`ejemplosMedia.${p.name as "photocraft"}`) ? t(`ejemplosMedia.${p.name as "photocraft"}`) : tPedir("ejemploGenerico") })} />
      </label>
      <div className="flex flex-wrap items-center gap-2">
        <SelectorModelo tarea="programas" />
        <button type="button" className="boton boton-primario" disabled={pensando || pedido.trim().length < 3} onClick={() => void proponer()}>
          {pensando ? tPedir("pensando") : tPedir("preparar")}
        </button>
        <span className="text-xs text-tenue">{tPedir("todaviaNada")}</span>
      </div>
      {pensando && <p className="text-xs text-tenue" role="status">{tPedir("despertando")}</p>}
      {error && <Aviso tipo="error">{error}</Aviso>}
      {enviado && <Aviso tipo="ok">{tPedir("enviado")}</Aviso>}
      {propuesta && (propuesta.imposible ? (
        <Aviso tipo="alerta">{tPedir("imposible", { nombre: nombreDe(p), motivo: propuesta.imposible })}</Aviso>
      ) : propuesta.args.length === 0 ? (
        <Aviso tipo="alerta">{tPedir("sinOrden")}</Aviso>
      ) : (
        <div className="space-y-2 rounded border border-borde p-3">
          <p><strong>{tPedir("queVaHacer")}</strong> {propuesta.explicacion}</p>
          {propuesta.cambia
            ? <p className="text-sm text-amber-300">{tPedir("cambia")}</p>
            : <p className="text-sm text-tenue">{tPedir("soloMira")}</p>}
          <details>
            <summary className="cursor-pointer text-xs text-tenue">{tPedir("verOrden")}</summary>
            <code className="mt-1 block select-all whitespace-pre-wrap break-all rounded bg-black/40 px-2 py-1 text-xs">{ordenEnTexto(propuesta.comando, propuesta.args)}</code>
          </details>
          {tarjetaGpu && <AvisoTarjeta g={guarde} />}
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" className="boton boton-primario" disabled={faltan.length > 0} aria-describedby={faltan.length ? guarde.idFalta : undefined} onClick={() => void hacer()}>{tPedir("hacerlo")}</button>
            <button type="button" className="boton" onClick={() => setPropuesta(null)}>{tPedir("noGracias")}</button>
          </div>
          <LineaFalta id={guarde.idFalta} faltan={faltan} />
        </div>
      ))}
    </div>
  );
}

function Recientes({ trabajos, programas }: { trabajos: TrabajoPrograma[]; programas: Fila[] }) {
  const t = useTranslations("shady.programas.recientes");
  const fr = useFraseServidor();
  const etapaSimple = useEtapaSimple();
  const { pagina, botones } = usePaginado(trabajos.slice(0, 8), [8, 4]);
  const nombre = (n: string | null | undefined) => {
    const p = programas.find((x) => x.name === n);
    return p ? nombreDe(p) : n ?? t("losProgramas");
  };
  return (
    <section aria-label={t("titulo")} className="space-y-3">
      <ul className="space-y-2">
        {pagina.map((tr) => {
          const prog = tr.payload?.programa ?? null;
          const archivos = tr.resultado?.archivos ?? [];
          return (
            <li key={tr.id} className="tarjeta space-y-1 p-3 text-sm">
              <div className="flex flex-wrap items-center gap-2">
                <Estado valor={tr.estado} />
                <span>{tr.tipo === "programa.instalar" ? t("instalar", { nombre: prog ? nombre(prog) : t("laPieza") }) : t("orden", { nombre: nombre(prog) })}</span>
                <span className="ml-auto text-xs text-tenue">{haceCuanto(tr.creado)}</span>
              </div>
              {tr.estado === "corriendo" && tr.etapa && <p className="text-xs text-tenue" role="status">{etapaSimple(tr.etapa, tr.estado)}</p>}
              {tr.error && <p className="whitespace-pre-wrap break-words text-xs text-red-300 max-sm:line-clamp-3">{fr(tr.error, true)}</p>}
              {archivos.length > 0 && prog && (
                <p className="text-xs">
                  {t("archivos")}{" "}
                  {archivos.map((a) => (
                    <a key={a} className="mr-2 underline" href={ruta(`/api/programas/${prog}/archivo?ruta=${encodeURIComponent(a)}`)}>{a}</a>
                  ))}
                </p>
              )}
              {tr.resultado?.salida && (
                <details>
                  <summary className="cursor-pointer text-xs text-tenue">{t("verRespuesta")}</summary>
                  <pre className="mt-1 max-h-64 overflow-auto whitespace-pre-wrap break-all rounded bg-black/40 p-2 text-xs">{tr.resultado.salida}</pre>
                </details>
              )}
            </li>
          );
        })}
      </ul>
      {botones}
    </section>
  );
}

/** Un programa que no está: la instrucción para Claude Code (Geeper no lo crea solo; decisión del dueño). */
function ProgramaNuevo({ pip }: { pip: string }) {
  const t = useTranslations("shady.programas.nuevo");
  const [fuente, setFuente] = useState("");
  const [copiado, setCopiado] = useState(false);
  const valida = pareceFuente(fuente);
  const texto = valida ? instruccionClaude(fuente, pip) : "";
  return (
    <section aria-labelledby="titulo-nuevo" className="tarjeta space-y-2 p-4">
      <h2 id="titulo-nuevo" className="font-medium">{t("titulo")}</h2>
      <p className="text-sm text-tenue">
        {t("texto")}
      </p>
      <input className="campo w-full" placeholder="https://github.com/…" aria-label={t("etiqueta")}
        value={fuente} onChange={(e) => { setFuente(e.target.value); setCopiado(false); }} />
      {fuente.trim() && !valida && <p className="text-xs text-amber-300">{t("invalido")}</p>}
      {valida && (
        <>
          <code className="block select-all whitespace-pre-wrap break-all rounded bg-black/40 px-2 py-1 text-xs">{texto}</code>
          <button type="button" className="boton" onClick={() => void navigator.clipboard.writeText(texto).then(() => setCopiado(true))}>
            {copiado ? t("copiado") : t("copiar")}
          </button>
        </>
      )}
    </section>
  );
}
