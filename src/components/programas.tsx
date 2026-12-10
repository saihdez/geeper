"use client";
/**
 * «Programas»: Geeper maneja otros programas por ti (CLI-Anything). Eliges uno, pides algo en palabras,
 * la IA (Nemotron, o la de esta computadora) prepara la orden, Geeper te dice qué va a hacer y sólo lo hace cuando pulsas
 * «Hacerlo» (lib/programas-texto.ts).
 */
import { SelectorModelo } from "@/components/selector-modelo";
import { useMemo, useState } from "react";
import {
  DE_GEEPER, GRUPOS_PROGRAMAS, coincidePrograma, grupoPrograma, instruccionClaude, ordenEnTexto, pareceFuente, usaTarjeta,
  type ProgramaCatalogo, type PropuestaOrden,
} from "@/lib/programas-texto";
import { useAccionesPaleta } from "./paleta";
import { AVISO_DESPERTANDO, Aviso, AvisoTarjeta, Cargando, Estado, LineaFalta, faltanConGuardar, haceCuanto, postJson, useGuardeAntes, useSondeo } from "./comun";
import { ruta } from "@/lib/web";

type Fila = ProgramaCatalogo & { instalado: boolean; instalable: boolean };
interface TrabajoPrograma {
  id: string; tipo: string; estado: string; etapa: string | null; error: string | null; creado: string;
  resultado: { salida?: string; archivos?: string[]; programa?: string | null } | null;
  payload: { programa?: string | null; args?: string[] } | null;
}
interface Datos { listo: boolean; programas: Fila[]; aviso: string | null; trabajos: TrabajoPrograma[]; pip: string }

const enMarcha = (d: Datos | null) => !!d?.trabajos.some((t) => t.estado === "pendiente" || t.estado === "corriendo");
const nombreDe = (p: Pick<ProgramaCatalogo, "name" | "display_name">) => p.display_name ?? p.name;

export function Programas() {
  const { datos, error, recargar } = useSondeo<Datos>("/api/programas", (d) => (enMarcha(d) ? 2000 : 30_000));
  const [elegido, setElegido] = useState<string | null>(null);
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
    titulo: `Pedirle algo a ${nombreDe(p)}`,
    grupo: "Programas",
    palabras: `${p.name} ${p.category ?? ""} programa usar controlar`,
    detalle: DE_GEEPER[p.name]?.que ?? p.description,
    hacer: () => { setElegido(p.name); document.getElementById("pedir-programa")?.scrollIntoView({ behavior: "smooth" }); },
  })));

  const propios = (datos?.programas ?? []).filter((p) => grupoPrograma(p));
  const otros = (datos?.programas ?? []).filter((p) => !grupoPrograma(p));
  // Al buscar se busca en todos (también en los grupos de arriba: «craft» encuentra las apps de Media).
  const otrosFiltrados = busqueda.trim()
    ? (datos?.programas ?? []).filter((p) => coincidePrograma(p, busqueda))
    : otros.filter((p) => p.instalado || p._source === "local");

  const tarjeta = (p: Fila) => (
    <li key={p.name} className={`tarjeta flex flex-col gap-2 p-4 ${elegido === p.name ? "ring-2 ring-acento" : ""}`}>
      <h3 className="font-medium">{nombreDe(p)}</h3>
      <p className="text-sm">{DE_GEEPER[p.name]?.que ?? p.description}</p>
      {p.requires && (
        <details className="text-xs text-tenue">
          <summary className="cursor-pointer">Qué necesita en la computadora</summary>
          <p className="mt-1 break-words">{p.requires}</p>
        </details>
      )}
      <div className="mt-auto flex flex-wrap items-center gap-2 pt-2">
        {p.instalado ? (
          <button type="button" className="boton boton-primario" onClick={() => { setElegido(p.name); document.getElementById("pedir-programa")?.scrollIntoView({ behavior: "smooth" }); }}>
            Pedirle algo
          </button>
        ) : instalando.has(p.name) ? (
          <span className="text-xs text-tenue" role="status">Instalando…</span>
        ) : p.instalable ? (
          <button type="button" className="boton" onClick={() => void pedirPost(`/api/programas/${p.name}`, { accion: "instalar" })}>Instalar</button>
        ) : (
          <span className="text-xs text-tenue">Se instala a mano o con Claude.</span>
        )}
        {usaTarjeta(p.name, p.category) && <span className="text-xs text-tenue">usa la tarjeta de video</span>}
      </div>
    </li>
  );

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold">Conectar otros programas</h1>
        <p className="mt-1 max-w-3xl text-sm text-tenue">
          Geeper puede manejar otros programas por ti: Blender, ComfyUI, editores de video y sonido, de fotos, de documentos y
          tus conexiones. Eliges uno, le pides algo con tus palabras, Geeper te cuenta qué va a hacer y lo hace sólo cuando tú digas.
        </p>
      </div>
      {error && <Aviso tipo="error">No se pudo leer la lista: {error}</Aviso>}
      {msg && <Aviso tipo="error">{msg}</Aviso>}
      {!datos && !error && <Cargando>Cargando los programas…</Cargando>}

      {datos && !datos.listo && (
        <div className="tarjeta max-w-2xl space-y-2 p-4">
          <p>Para empezar, Geeper necesita instalar una pieza pequeña (unos 30 MB). Se hace una sola vez.</p>
          {instalando.has("") || datos.trabajos.some((t) => t.tipo === "programa.instalar" && !t.payload?.programa && (t.estado === "pendiente" || t.estado === "corriendo"))
            ? <p className="text-sm text-tenue" role="status">Preparando… puedes seguir en otra parte, el avance está en Trabajos.</p>
            : <button type="button" className="boton boton-primario" onClick={() => void pedirPost("/api/programas", { accion: "preparar" })}>Preparar</button>}
        </div>
      )}

      {datos?.listo && (
        <>
          {datos.aviso && <Aviso tipo="alerta">{datos.aviso}</Aviso>}
          <section id="pedir-programa" aria-labelledby="titulo-pedir">
            <h2 id="titulo-pedir" className="mb-2 font-medium">Pídele algo a un programa</h2>
            {programa?.instalado
              ? <PedirAlgo key={programa.name} p={programa} alTerminar={recargar} alCerrar={() => setElegido(null)} />
              : <p className="text-sm text-tenue">Elige abajo un programa instalado y pulsa «Pedirle algo».</p>}
          </section>

          {datos.trabajos.length > 0 && <Recientes trabajos={datos.trabajos} programas={datos.programas} />}

          {GRUPOS_PROGRAMAS.map((g, i) => {
            const del = propios.filter((p) => grupoPrograma(p) === g);
            return del.length ? (
              <details key={g}>
                <summary className="mb-2 cursor-pointer font-medium"><h2 id={`grupo-prog-${i}`} className="inline">{g}</h2></summary>
                <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">{del.map(tarjeta)}</ul>
              </details>
            ) : null;
          })}

          <details className="space-y-2">
            <summary className="cursor-pointer font-medium"><h2 id="grupo-prog-todos" className="inline">Todos los demás ({otros.length})</h2></summary>
            <input type="search" className="campo w-full max-w-md" placeholder="Busca un programa (por ejemplo: craft, diagrama, 3d, música)"
              aria-label="Buscar un programa" value={busqueda} onChange={(e) => setBusqueda(e.target.value)} />
            {!busqueda.trim() && <p className="text-xs text-tenue">Escribe para buscar entre todos los programas; sin búsqueda se ven sólo los que ya instalaste de esta lista.</p>}
            {otrosFiltrados.length > 0 && <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">{otrosFiltrados.map(tarjeta)}</ul>}
            {busqueda.trim() && !otrosFiltrados.length && <p className="text-sm text-tenue">Ningún programa coincide con «{busqueda}».</p>}
          </details>

          <ProgramaNuevo pip={datos.pip} />
        </>
      )}
    </div>
  );
}

/** Ejemplos de pedidos para las apps de Media (lo que se escribe en el cuadro). */
const EJEMPLOS_MEDIA: Record<string, string> = {
  photocraft: "convierte portada.psd a portada.png y achícala a 1080 de ancho.",
  lightcraft: "sube el brillo y el contraste de foto.jpg y guárdala como foto-clara.jpg.",
  vectorcraft: "convierte logo.ai a logo.svg.",
  designcraft: "exporta afiche.idml a PDF.",
  deckcraft: "crea una presentación de 3 diapositivas con estos títulos: …",
  pdfcraft: "une a.pdf y b.pdf en un solo archivo.",
  gridcraft: "convierte tabla.xlsx a tabla.csv.",
  wordcraft: "convierte carta.docx a PDF.",
  anicraft: "haz un GIF de la animación ejemplo.",
  "craft-anything": "revisa este archivo y dime qué es: programa.exe",
};

/** Pedido en palabras → orden propuesta por la IA → «Hacerlo». */
function PedirAlgo({ p, alTerminar, alCerrar }: { p: Fila; alTerminar: () => Promise<void>; alCerrar: () => void }) {
  const [pedido, setPedido] = useState("");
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
    <div className="tarjeta max-w-3xl space-y-3 p-4">
      <div className="flex items-baseline justify-between gap-2">
        <p className="font-medium">{nombreDe(p)}</p>
        <button type="button" className="text-xs text-tenue underline" onClick={alCerrar}>Elegir otro</button>
      </div>
      <label className="block text-sm">
        ¿Qué quieres que haga?
        <textarea className="campo mt-1 w-full" rows={3} maxLength={800} value={pedido} onChange={(e) => setPedido(e.target.value)}
          placeholder={`Por ejemplo: ${DE_GEEPER[p.name]?.que ?? EJEMPLOS_MEDIA[p.name] ?? "lo que necesites de este programa"}`} />
      </label>
      <div className="flex flex-wrap items-center gap-2">
        <SelectorModelo tarea="programas" />
        <button type="button" className="boton boton-primario" disabled={pensando || pedido.trim().length < 3} onClick={() => void proponer()}>
          {pensando ? "Pensando…" : "Preparar la orden"}
        </button>
        <span className="text-xs text-tenue">La prepara la IA. Todavía no hace nada.</span>
      </div>
      {pensando && <p className="text-xs text-tenue" role="status">{AVISO_DESPERTANDO}</p>}
      {error && <Aviso tipo="error">{error}</Aviso>}
      {enviado && <Aviso tipo="ok">Listo, quedó en la fila. Abajo, en «Lo último que hicieron», ves cuando termine.</Aviso>}
      {propuesta && (propuesta.imposible ? (
        <Aviso tipo="alerta">No se puede con {nombreDe(p)}: {propuesta.imposible}</Aviso>
      ) : propuesta.args.length === 0 ? (
        <Aviso tipo="alerta">La IA no armó ninguna orden. Prueba decirlo de otra forma.</Aviso>
      ) : (
        <div className="space-y-2 rounded border border-borde p-3">
          <p><strong>Qué va a hacer:</strong> {propuesta.explicacion}</p>
          {propuesta.cambia
            ? <p className="text-sm text-amber-300">Esto crea o cambia archivos.</p>
            : <p className="text-sm text-tenue">Sólo mira: no cambia nada.</p>}
          <details>
            <summary className="cursor-pointer text-xs text-tenue">Ver la orden exacta</summary>
            <code className="mt-1 block select-all whitespace-pre-wrap break-all rounded bg-black/40 px-2 py-1 text-xs">{ordenEnTexto(propuesta.comando, propuesta.args)}</code>
          </details>
          {tarjetaGpu && <AvisoTarjeta g={guarde} />}
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" className="boton boton-primario" disabled={faltan.length > 0} aria-describedby={faltan.length ? guarde.idFalta : undefined} onClick={() => void hacer()}>Hacerlo</button>
            <button type="button" className="boton" onClick={() => setPropuesta(null)}>No, gracias</button>
          </div>
          <LineaFalta id={guarde.idFalta} faltan={faltan} />
        </div>
      ))}
    </div>
  );
}

function Recientes({ trabajos, programas }: { trabajos: TrabajoPrograma[]; programas: Fila[] }) {
  const nombre = (n: string | null | undefined) => {
    const p = programas.find((x) => x.name === n);
    return p ? nombreDe(p) : n ?? "los programas";
  };
  return (
    <section aria-labelledby="titulo-recientes">
      <h2 id="titulo-recientes" className="mb-2 font-medium">Lo último que hicieron</h2>
      <ul className="max-w-3xl space-y-2">
        {trabajos.slice(0, 8).map((t) => {
          const prog = t.payload?.programa ?? null;
          const archivos = t.resultado?.archivos ?? [];
          return (
            <li key={t.id} className="tarjeta space-y-1 p-3 text-sm">
              <div className="flex flex-wrap items-center gap-2">
                <Estado valor={t.estado} />
                <span>{t.tipo === "programa.instalar" ? `Instalar ${prog ? nombre(prog) : "la pieza de programas"}` : `Orden a ${nombre(prog)}`}</span>
                <span className="ml-auto text-xs text-tenue">{haceCuanto(t.creado)}</span>
              </div>
              {t.estado === "corriendo" && t.etapa && <p className="text-xs text-tenue" role="status">{t.etapa}</p>}
              {t.error && <p className="whitespace-pre-wrap text-xs text-red-300">{t.error}</p>}
              {archivos.length > 0 && prog && (
                <p className="text-xs">
                  Archivos:{" "}
                  {archivos.map((a) => (
                    <a key={a} className="mr-2 underline" href={ruta(`/api/programas/${prog}/archivo?ruta=${encodeURIComponent(a)}`)}>{a}</a>
                  ))}
                </p>
              )}
              {t.resultado?.salida && (
                <details>
                  <summary className="cursor-pointer text-xs text-tenue">Ver la respuesta del programa</summary>
                  <pre className="mt-1 max-h-64 overflow-auto whitespace-pre-wrap break-all rounded bg-black/40 p-2 text-xs">{t.resultado.salida}</pre>
                </details>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** Un programa que no está: la instrucción para Claude Code (Geeper no lo crea solo; decisión del dueño). */
function ProgramaNuevo({ pip }: { pip: string }) {
  const [fuente, setFuente] = useState("");
  const [copiado, setCopiado] = useState(false);
  const valida = pareceFuente(fuente);
  const texto = valida ? instruccionClaude(fuente, pip) : "";
  return (
    <section aria-labelledby="titulo-nuevo" className="tarjeta max-w-3xl space-y-2 p-4">
      <h2 id="titulo-nuevo" className="font-medium">¿No está el programa que quieres?</h2>
      <p className="text-sm text-tenue">
        Claude puede prepararlo. Pega aquí el enlace de su código (GitHub) o la carpeta donde está, copia la instrucción y pégala en Claude Code.
        Cuando termine, el programa aparece en «Todos los demás».
      </p>
      <input className="campo w-full" placeholder="https://github.com/…" aria-label="Enlace o carpeta del código del programa"
        value={fuente} onChange={(e) => { setFuente(e.target.value); setCopiado(false); }} />
      {fuente.trim() && !valida && <p className="text-xs text-amber-300">Hace falta el enlace a su código (empieza con https://) o una carpeta, no sólo el nombre.</p>}
      {valida && (
        <>
          <code className="block select-all whitespace-pre-wrap break-all rounded bg-black/40 px-2 py-1 text-xs">{texto}</code>
          <button type="button" className="boton" onClick={() => void navigator.clipboard.writeText(texto).then(() => setCopiado(true))}>
            {copiado ? "Copiado" : "Copiar la instrucción"}
          </button>
        </>
      )}
    </section>
  );
}
