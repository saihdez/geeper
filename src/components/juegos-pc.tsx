"use client";
/**
 * «Los juegos de tu computadora» (dentro de Juegos): Geeper revisa los juegos instalados y, en los que se
 * puede, les pone un complemento que hace que la cámara siga al mouse más rápido (lib/juegos-pc.ts).
 */
import Link from "next/link";
import { useState } from "react";
import type { JuegoPc, Veredicto } from "@/lib/juegos-pc";
import { AVISO_DESPERTANDO, Aviso, Cargando, pedir, postJson, useSondeo } from "./comun";

interface Datos { juegos: JuegoPc[]; tieneNvidia: boolean }
interface Resultado { juego: JuegoPc; faltaNvidia: boolean }

const INSTALADOR = "https://github.com/chasmlol/reflex2-framewarp-reshade/releases/latest";
const ETIQUETA: Record<Veredicto, [string, string]> = {
  puesto: ["Puesto", "bg-emerald-800 text-white"],
  listo: ["Se puede", "bg-cyan-700 text-white"],
  "no-sirve": ["Todavía no", "bg-slate-700 text-slate-200"],
  "otro-cambio": ["No se toca", "bg-slate-700 text-slate-200"],
  "en-linea": ["No se toca", "bg-amber-800 text-white"],
  tienda: ["No se puede", "bg-slate-700 text-slate-200"],
  "sin-dlss": ["No se puede", "bg-slate-700 text-slate-200"],
};

function FaltaNvidia() {
  return (
    <Aviso tipo="alerta">
      <p className="font-medium">Falta un archivo de NVIDIA para que funcione.</p>
      <p className="mt-1">Geeper no lo puede bajar por ti: sale de tu cuenta de Steam. Se hace una sola vez y sirve para todos tus juegos.</p>
      <ol className="mt-2 list-decimal space-y-1 pl-5">
        <li>En Steam, agrega el juego gratis «THE FINALS» a tu biblioteca. No hace falta instalarlo.</li>
        <li>Baja y abre <a className="underline" href={INSTALADOR} target="_blank" rel="noreferrer">el instalador del complemento</a> (FrameWarp-Setup.exe).</li>
        <li>Elige Cyberpunk 2077, pulsa instalar y escanea el código con la app de Steam de tu teléfono.</li>
        <li>Vuelve aquí y pulsa «Buscar otra vez».</li>
      </ol>
    </Aviso>
  );
}

function Pasos() {
  return (
    <ol className="list-decimal space-y-1 pl-5 text-sm">
      <li>Abre el juego. En sus ajustes de gráficos, enciende «DLSS» y «Generación de fotogramas de DLSS».</li>
      <li>Carga tu partida y pulsa la tecla Inicio. En «Add-ons» está «Frame Warp» con sus opciones.</li>
      <li>Gira la cámara y pulsa F10 para comparar encendido y apagado.</li>
    </ol>
  );
}

export function JuegosPc() {
  const { datos, error, recargar } = useSondeo<Datos>("/api/juegos-pc", 120_000, undefined, { recordar: true });
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ tipo: "ok" | "error"; texto: string } | null>(null);
  const [buscando, setBuscando] = useState(false);

  async function hacer(j: JuegoPc, accion: "poner" | "quitar") {
    setOcupado(j.id);
    setMsg(null);
    try {
      await postJson<Resultado>("/api/juegos-pc", { id: j.id, accion });
      setMsg({ tipo: "ok", texto: accion === "poner" ? `Listo: ${j.nombre} ya lo tiene.` : `Se lo quité a ${j.nombre}. Tus ajustes se quedan por si se lo vuelves a poner.` });
    } catch (e) {
      setMsg({ tipo: "error", texto: e instanceof Error ? e.message : "No se pudo. Vuelve a intentar." });
    }
    await recargar();
    setOcupado(null);
  }

  async function buscar() {
    setBuscando(true);
    setMsg(null);
    await pedir<Datos>("/api/juegos-pc?fresco=1").catch(() => null);
    await recargar();
    setBuscando(false);
  }

  const puestos = datos?.juegos.filter((j) => j.veredicto === "puesto") ?? [];
  const faltaNvidia = puestos.some((j) => j.faltaNvidia);

  return (
    <div className="space-y-6">
      <div>
        <p className="text-sm"><Link className="text-tenue underline" href="/juegos">Juegos</Link></p>
        <h1 className="text-xl font-semibold">Los juegos de tu computadora</h1>
        <p className="mt-1 max-w-3xl text-sm text-tenue">
          Geeper le pone a tus juegos un complemento que hace que la cámara siga a tu mouse más rápido, aunque el juego vaya a pocas
          imágenes por segundo. Sólo para juegos de un jugador, con tarjeta NVIDIA RTX. Se quita con un clic y tu partida no cambia.
        </p>
      </div>
      {error && <Aviso tipo="error">No se pudo leer la lista: {error}</Aviso>}
      {msg && <Aviso tipo={msg.tipo}>{msg.texto}</Aviso>}
      {!datos && !error && <Cargando>Buscando tus juegos… puede tardar unos segundos.</Cargando>}
      {datos && faltaNvidia && <div className="max-w-3xl"><FaltaNvidia /></div>}
      {datos && puestos.length > 0 && (
        <section aria-labelledby="titulo-pasos" className="tarjeta max-w-3xl space-y-2 p-4">
          <h2 id="titulo-pasos" className="font-medium">Qué hacer dentro del juego</h2>
          <Pasos />
        </section>
      )}
      {datos && (
        <section aria-labelledby="titulo-lista" className="max-w-3xl space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 id="titulo-lista" className="font-medium">Tus juegos</h2>
            <button type="button" className="boton" disabled={buscando} onClick={() => void buscar()}>{buscando ? "Buscando…" : "Buscar otra vez"}</button>
          </div>
          {datos.juegos.length === 0 && <p className="text-sm text-tenue">No encontré juegos de Steam, Epic ni Xbox en esta computadora.</p>}
          <ul className="space-y-2">
            {datos.juegos.map((j) => {
              const [etiqueta, color] = ETIQUETA[j.veredicto];
              return (
                <li key={j.id} className="tarjeta flex flex-wrap items-center gap-3 p-3">
                  <div className="min-w-0 flex-1 basis-60">
                    <p className="flex flex-wrap items-center gap-2">
                      <span className="break-words font-medium">{j.nombre}</span>
                      <span className={`rounded px-1.5 py-0.5 text-xs ${color}`}>{etiqueta}</span>
                    </p>
                    <p className="mt-1 text-sm text-tenue">{j.motivo}</p>
                    {(j.veredicto === "listo" || j.veredicto === "puesto") && !j.probado && (
                      <p className="mt-1 text-xs text-tenue">
                        {j.enPruebas
                          ? "En pruebas: nadie lo ha jugado así todavía. El juego tiene que correr en DirectX 12 y con la generación de fotogramas de DLSS encendida. Úsalo sólo en tu mundo, no en servidores públicos. Si se ve raro o no abre, quítaselo."
                          : "Sólo está probado en Cyberpunk 2077. En este juego puede no notarse o verse raro; si pasa, quítaselo."}
                      </p>
                    )}
                  </div>
                  {j.veredicto === "listo" && (
                    <button type="button" className="boton boton-primario" disabled={ocupado !== null} onClick={() => void hacer(j, "poner")}>
                      {ocupado === j.id ? "Poniéndolo…" : "Ponérselo"}
                    </button>
                  )}
                  {j.veredicto === "puesto" && (
                    <button type="button" className="boton" disabled={ocupado !== null} onClick={() => void hacer(j, "quitar")}>
                      {ocupado === j.id ? "Quitándolo…" : "Quitárselo"}
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
          <p className="text-xs text-tenue">Antes de ponerlo o quitarlo, cierra el juego.</p>
        </section>
      )}
    </div>
  );
}

// --- En la biblioteca de Juegos: los instalados --------------------------------------------------

interface Ideas { nombre: string; tipo: string; mecanicas: string[]; ideas: { titulo: string; descripcion: string }[] }
const TIENDA: Record<JuegoPc["tienda"], string> = { steam: "Steam", epic: "Epic", xbox: "Xbox", otra: "Instalado" };

/**
 * Los juegos instalados, dentro de «Juegos»: abrirlos y sacar de ellos ideas para un juego propio.
 * `alElegirIdea` lleva la idea al creador de juegos; sin él (falta preparar Juegos) las ideas sólo se leen.
 */
export function JuegosInstalados({ alElegirIdea }: { alElegirIdea?: (texto: string) => void }) {
  const { datos, error } = useSondeo<Datos>("/api/juegos-pc", 300_000, undefined, { recordar: true });
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ tipo: "ok" | "error"; texto: string } | null>(null);
  const [ideas, setIdeas] = useState<(Ideas & { id: string }) | null>(null);

  async function abrir(j: JuegoPc) {
    setOcupado(`abrir:${j.id}`);
    setMsg(null);
    try {
      await postJson("/api/juegos-pc", { id: j.id, accion: "abrir" });
      setMsg({ tipo: "ok", texto: `Abriendo ${j.nombre}… puede tardar un momento en aparecer.` });
    } catch (e) {
      setMsg({ tipo: "error", texto: e instanceof Error ? e.message : "No se pudo abrir. Vuelve a intentar." });
    }
    setOcupado(null);
  }

  async function pedirIdeas(j: JuegoPc) {
    setOcupado(`ideas:${j.id}`);
    setMsg(null);
    setIdeas(null);
    try {
      setIdeas({ ...(await postJson<Ideas>("/api/juegos-pc", { id: j.id, accion: "ideas" })), id: j.id });
    } catch (e) {
      setMsg({ tipo: "error", texto: e instanceof Error ? e.message : "No salieron ideas. Vuelve a intentar." });
    }
    setOcupado(null);
  }

  return (
    <section aria-labelledby="titulo-instalados" className="space-y-2">
      <h2 id="titulo-instalados" className="scroll-mt-4 font-medium">Instalados en tu computadora</h2>
      <p className="max-w-3xl text-sm text-tenue">
        Ábrelos desde aquí o pídele a Geeper que mire de qué tipo es uno y te proponga juegos tuyos, nuevos, de ese estilo.
        Las ideas las piensa la IA de esta computadora, así que usan la tarjeta de video un momento.
      </p>
      {error && <Aviso tipo="error">No se pudo leer la lista: {error}</Aviso>}
      {msg && <Aviso tipo={msg.tipo}>{msg.texto}</Aviso>}
      {!datos && !error && <div className="min-h-24"><Cargando>Buscando tus juegos instalados… puede tardar unos segundos.</Cargando></div>}
      {datos && datos.juegos.length === 0 && <p className="text-sm text-tenue">No encontré juegos de Steam, Epic ni Xbox en esta computadora.</p>}
      {datos && datos.juegos.length > 0 && (
        <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {datos.juegos.map((j) => (
            <li key={j.id} className="tarjeta flex flex-col gap-2 p-3">
              <p className="break-words font-medium">{j.nombre}</p>
              <p className="text-xs text-tenue">
                {TIENDA[j.tienda]}
                {j.veredicto === "puesto" && <> · <Link className="underline" href="/juegos/pc">cámara más rápida puesta</Link></>}
                {j.veredicto === "listo" && <> · <Link className="underline" href="/juegos/pc">se le puede poner la cámara más rápida</Link></>}
              </p>
              <div className="mt-auto flex flex-wrap gap-2">
                {j.sePuedeAbrir
                  ? <button type="button" className="boton boton-primario text-sm" disabled={ocupado !== null} onClick={() => void abrir(j)}>{ocupado === `abrir:${j.id}` ? "Abriendo…" : "Abrir"}</button>
                  : <span className="text-xs text-tenue">Se abre desde la app de Xbox.</span>}
                <button type="button" className="boton text-sm" disabled={ocupado !== null} onClick={() => void pedirIdeas(j)}>
                  {ocupado === `ideas:${j.id}` ? "Pensando…" : "Ideas para un juego mío"}
                </button>
              </div>
              {ocupado === `ideas:${j.id}` && <p className="text-xs text-tenue" role="status">{AVISO_DESPERTANDO}</p>}
              {ideas?.id === j.id && (
                <div className="space-y-2 border-t border-slate-700 pt-2 text-sm">
                  <p><span className="text-tenue">Es:</span> {ideas.tipo}</p>
                  {ideas.mecanicas.length > 0 && <p className="text-xs text-tenue">{ideas.mecanicas.join(" · ")}</p>}
                  <ul className="space-y-2">
                    {ideas.ideas.map((i) => (
                      <li key={i.titulo} className="rounded border border-slate-700 p-2">
                        <p className="font-medium">{i.titulo}</p>
                        <p className="mt-1 text-xs">{i.descripcion}</p>
                        {alElegirIdea && <button type="button" className="boton mt-2 text-xs" onClick={() => alElegirIdea(i.descripcion)}>Usar esta idea</button>}
                      </li>
                    ))}
                  </ul>
                  <p className="text-xs text-tenue">Son juegos nuevos: toman el estilo, no los personajes ni el mundo del original.</p>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
