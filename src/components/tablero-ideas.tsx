"use client";
/**
 * «Tablero de ideas»: imágenes de referencia y notas sobre un lienzo libre (src/lib/tableros.ts). Se arrastran,
 * se agrandan y se eligen; con lo elegido se crea una imagen nueva (Qwen Edit con hasta 3 referencias, o Z-Image
 * si no hay ninguna). Se guarda solo, en esta PC.
 */
import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { Aviso, pedir, useSondeo } from "./comun";
import { AvisoModelos, CabeceraEstudio, ElegirImagen, pedirEstudio, ResultadosEstudio, urlImagen, useEstudio } from "./estudio-comun";
import { haceCuanto } from "@/lib/formato";

const LIENZO = { ancho: 4000, alto: 3000 } as const;
const MAX_REFERENCIAS = 3;
const ESCALAS = [0.35, 0.5, 0.75, 1] as const;

type Pieza =
  | { tipo: "imagen"; id: string; token: string; x: number; y: number; ancho: number }
  | { tipo: "nota"; id: string; texto: string; x: number; y: number; ancho: number };
interface Tablero { id: string; nombre: string; piezas: Pieza[]; actualizado: string }
interface Resumen { id: string; nombre: string; imagenes: number; portada: string[]; actualizado: string }

const nuevoId = () => `p_${Math.random().toString(36).slice(2, 10).padEnd(8, "0")}`;
const limitar = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

/** Dónde poner la pieza número `n`: en filas, de izquierda a derecha (función pura). */
export function lugarLibre(n: number): { x: number; y: number } {
  return { x: 40 + (n % 6) * 320, y: 40 + Math.floor(n / 6) * 320 };
}

/** El texto que se manda: lo escrito más las notas elegidas, como ideas (función pura). */
export function promptConNotas(prompt: string, notas: string[]): string {
  const ideas = notas.map((n) => n.trim()).filter(Boolean);
  return ideas.length ? `${prompt.trim()}\nIdeas: ${ideas.join("; ")}` : prompt.trim();
}

function Lienzo({ piezas, setPiezas, elegidas, setElegidas, escala }: {
  piezas: Pieza[]; setPiezas: (f: (p: Pieza[]) => Pieza[]) => void; elegidas: string[]; setElegidas: (f: (e: string[]) => string[]) => void; escala: number;
}) {
  const arrastre = useRef<{ id: string; modo: "mover" | "tamano"; x0: number; y0: number; px: number; py: number; ancho: number; movio: boolean } | null>(null);
  const cambiar = (id: string, f: (p: Pieza) => Pieza) => setPiezas((ps) => ps.map((p) => (p.id === id ? f(p) : p)));
  const alternar = (id: string) => setElegidas((e) => (e.includes(id) ? e.filter((x) => x !== id) : [...e, id]));

  const empezar = (e: React.PointerEvent, p: Pieza, modo: "mover" | "tamano") => {
    if ((e.target as HTMLElement).closest("textarea")) return;
    e.stopPropagation();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    arrastre.current = { id: p.id, modo, x0: e.clientX, y0: e.clientY, px: p.x, py: p.y, ancho: p.ancho, movio: false };
  };
  const mover = (e: React.PointerEvent) => {
    const a = arrastre.current;
    if (!a) return;
    const dx = (e.clientX - a.x0) / escala;
    const dy = (e.clientY - a.y0) / escala;
    if (Math.abs(dx) + Math.abs(dy) > 3) a.movio = true;
    if (a.modo === "mover") cambiar(a.id, (p) => ({ ...p, x: limitar(Math.round(a.px + dx), 0, LIENZO.ancho - 80), y: limitar(Math.round(a.py + dy), 0, LIENZO.alto - 80) }));
    else cambiar(a.id, (p) => ({ ...p, ancho: limitar(Math.round(a.ancho + dx), 80, 1200) }));
  };
  const soltar = () => {
    const a = arrastre.current;
    arrastre.current = null;
    if (a && !a.movio && a.modo === "mover") alternar(a.id);
  };
  const tecla = (e: React.KeyboardEvent, p: Pieza) => {
    if ((e.target as HTMLElement).closest("textarea")) return;
    const paso = e.shiftKey ? 50 : 10;
    const mov: Record<string, [number, number]> = { ArrowLeft: [-paso, 0], ArrowRight: [paso, 0], ArrowUp: [0, -paso], ArrowDown: [0, paso] };
    if (mov[e.key]) {
      e.preventDefault();
      const [dx, dy] = mov[e.key]!;
      cambiar(p.id, (q) => ({ ...q, x: limitar(q.x + dx, 0, LIENZO.ancho - 80), y: limitar(q.y + dy, 0, LIENZO.alto - 80) }));
    } else if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      alternar(p.id);
    } else if (e.key === "Delete" || e.key === "Backspace") {
      e.preventDefault();
      setPiezas((ps) => ps.filter((q) => q.id !== p.id));
    }
  };

  return (
    <div className="h-[65vh] min-h-80 overflow-auto rounded-[10px] border border-borde bg-fondo [background-image:radial-gradient(#262c3a_1px,transparent_1px)] [background-size:24px_24px]">
      <div style={{ width: LIENZO.ancho * escala, height: LIENZO.alto * escala }} className="relative">
        <div style={{ width: LIENZO.ancho, height: LIENZO.alto, transform: `scale(${escala})` }} className="absolute left-0 top-0 origin-top-left"
          onPointerMove={mover} onPointerUp={soltar} onPointerCancel={soltar}>
          {piezas.map((p) => {
            const elegida = elegidas.includes(p.id);
            return (
              <div key={p.id} role="button" tabIndex={0} aria-pressed={elegida}
                aria-label={p.tipo === "imagen" ? "Imagen del tablero" : `Nota: ${p.texto.slice(0, 40)}`}
                style={{ left: p.x, top: p.y, width: p.ancho }}
                className={`group absolute cursor-grab touch-none select-none rounded-[10px] shadow-lg shadow-black/40 outline-none active:cursor-grabbing ${elegida ? "ring-4 ring-sky-400" : "ring-1 ring-white/10 focus-visible:ring-4 focus-visible:ring-sky-200"}`}
                onPointerDown={(e) => empezar(e, p, "mover")} onPointerMove={mover} onPointerUp={soltar} onKeyDown={(e) => tecla(e, p)}>
                {p.tipo === "imagen" ? (
                  // eslint-disable-next-line @next/next/no-img-element -- imagen local de la biblioteca
                  <img src={urlImagen(p.token, p.ancho <= 768)} alt="" draggable={false} className="pointer-events-none block w-full rounded-[10px]" />
                ) : (
                  <>
                  <span aria-hidden="true" className="block h-6 rounded-t-[4px] bg-amber-300/90 text-center text-xs leading-6 text-amber-900">⠿⠿⠿</span>
                  <textarea value={p.texto} maxLength={500} placeholder="Escribe una idea…" aria-label="Texto de la nota"
                    onChange={(e) => cambiar(p.id, (q) => (q.tipo === "nota" ? { ...q, texto: e.target.value } : q))}
                    className="block min-h-32 w-full resize-none rounded-b-[4px] bg-amber-100 p-3 leading-snug text-slate-900 outline-none placeholder:text-slate-500"
                    style={{ height: Math.max(128, p.ancho * 0.6), fontSize: 15 / Math.max(escala, 0.5) }} />
                  </>
                )}
                {elegida && <span className="absolute -left-3 -top-3 grid size-7 place-items-center rounded-full bg-sky-400 text-sm font-bold text-black">✓</span>}
                <span aria-hidden="true" onPointerDown={(e) => empezar(e, p, "tamano")}
                  className="absolute -bottom-2 -right-2 size-5 cursor-nwse-resize rounded-full border-2 border-white bg-sky-500 opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100" />
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function Editor({ id, alBorrar }: { id: string; alBorrar: () => void }) {
  const [tablero, setTablero] = useState<Tablero | null>(null);
  const [piezas, setPiezasCrudo] = useState<Pieza[]>([]);
  const [nombre, setNombreCrudo] = useState("");
  const [sucio, setSucio] = useState(false);
  const [guardando, setGuardando] = useState<"" | "guardando" | "guardado" | "error">("");
  const [elegidas, setElegidas] = useState<string[]>([]);
  const [escala, setEscala] = useState<number>(0.5);
  const [agregando, setAgregando] = useState(false);
  const [prompt, setPrompt] = useState("");
  const [formato, setFormato] = useState<"cuadrada" | "horizontal" | "vertical">("cuadrada");
  const [cantidad, setCantidad] = useState(1);
  const [enviando, setEnviando] = useState(false);
  const [aviso, setAviso] = useState<{ tipo: "ok" | "error"; texto: string } | null>(null);
  const estudio = useEstudio("tablero");

  const setPiezas = useCallback((f: (p: Pieza[]) => Pieza[]) => { setPiezasCrudo(f); setSucio(true); }, []);
  const setNombre = (n: string) => { setNombreCrudo(n); setSucio(true); };

  useEffect(() => {
    let vivo = true;
    pedir<{ tablero: Tablero }>(`/api/tableros/${id}`)
      .then((r) => { if (vivo) { setTablero(r.tablero); setPiezasCrudo(r.tablero.piezas); setNombreCrudo(r.tablero.nombre); setSucio(false); setElegidas([]); } })
      .catch((e: Error) => vivo && setAviso({ tipo: "error", texto: e.message }));
    return () => { vivo = false; };
  }, [id]);

  // Se guarda solo, un momento después del último cambio.
  useEffect(() => {
    if (!sucio || !tablero) return;
    const t = setTimeout(() => {
      setGuardando("guardando");
      setSucio(false);
      pedir(`/api/tableros/${id}`, { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ nombre: nombre.trim() || "Sin nombre", piezas }) })
        .then(() => setGuardando("guardado"))
        .catch(() => { setGuardando("error"); setSucio(true); });
    }, 700);
    return () => clearTimeout(t);
  }, [sucio, piezas, nombre, id, tablero]);

  const agregarImagen = (token: string) => setPiezas((ps) => [...ps, { tipo: "imagen", id: nuevoId(), token, ...lugarLibre(ps.length), ancho: 300 }]);
  const agregarNota = () => setPiezas((ps) => [...ps, { tipo: "nota", id: nuevoId(), texto: "", ...lugarLibre(ps.length), ancho: 260 }]);
  const quitarElegidas = () => { setPiezas((ps) => ps.filter((p) => !elegidas.includes(p.id))); setElegidas([]); };

  const imagenesElegidas = piezas.filter((p): p is Extract<Pieza, { tipo: "imagen" }> => p.tipo === "imagen" && elegidas.includes(p.id));
  const notasElegidas = piezas.filter((p): p is Extract<Pieza, { tipo: "nota" }> => p.tipo === "nota" && elegidas.includes(p.id));
  const demasiadas = imagenesElegidas.length > MAX_REFERENCIAS;

  async function crear() {
    setEnviando(true);
    setAviso(null);
    try {
      await pedirEstudio({ herramienta: "tablero", referencias: imagenesElegidas.map((p) => p.token), prompt: promptConNotas(prompt, notasElegidas.map((n) => n.texto)), formato, cantidad });
      setAviso({ tipo: "ok", texto: "Listo el pedido: espera su turno de la tarjeta y aparece abajo." });
      await estudio.recargar();
    } catch (e) {
      setAviso({ tipo: "error", texto: (e as Error).message });
    } finally {
      setEnviando(false);
    }
  }

  async function borrar() {
    if (!confirm(`¿Borrar el tablero «${nombre}»?\n\nLas imágenes siguen en tu biblioteca.`)) return;
    await pedir(`/api/tableros/${id}`, { method: "DELETE" }).catch(() => {});
    alBorrar();
  }

  if (!tablero) return aviso ? <Aviso tipo="error">{aviso.texto}</Aviso> : <p className="text-sm text-tenue" role="status">Abriendo el tablero…</p>;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <label className="min-w-0 flex-1">
          <span className="sr-only">Nombre del tablero</span>
          <input className="campo font-medium" value={nombre} maxLength={60} onChange={(e) => setNombre(e.target.value)} />
        </label>
        <span className="text-xs text-tenue" role="status">{{ "": "", guardando: "Guardando…", guardado: "Guardado", error: "No se pudo guardar: lo vuelvo a intentar" }[guardando]}</span>
        <button type="button" className="text-xs text-tenue hover:text-red-200" onClick={() => void borrar()}>Borrar tablero</button>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className="boton" aria-expanded={agregando} onClick={() => setAgregando((x) => !x)}>{agregando ? "Listo" : "+ Imágenes"}</button>
        <button type="button" className="boton" onClick={agregarNota}>+ Nota</button>
        <button type="button" className="boton" disabled={!elegidas.length} onClick={quitarElegidas}>Quitar lo elegido</button>
        <label className="ml-auto flex items-center gap-2 text-xs text-tenue">
          Tamaño
          <select className="h-9 rounded-[10px] border border-borde bg-panel px-2 text-sm text-white" value={escala} onChange={(e) => setEscala(Number(e.target.value))}>
            {ESCALAS.map((s) => <option key={s} value={s}>{Math.round(s * 100)} %</option>)}
          </select>
        </label>
      </div>
      {agregando && (
        <div className="rounded-[var(--radius-tarjeta)] border border-white/[.06] bg-panel p-3">
          <ElegirImagen titulo="Toca una imagen para ponerla en el tablero, o sube las tuyas" alElegir={(img) => agregarImagen(img.token)} />
        </div>
      )}
      <Lienzo piezas={piezas} setPiezas={setPiezas} elegidas={elegidas} setElegidas={setElegidas} escala={escala} />
      <p className="text-xs text-tenue">Arrastra para mover; el punto azul de la esquina cambia el tamaño. Toca una pieza para elegirla (con el teclado: Enter elige, las flechas mueven, Supr quita).</p>

      <div className="space-y-3 rounded-[var(--radius-tarjeta)] border border-white/[.06] bg-panel p-4">
        <p className="text-sm font-medium">Crear a partir de lo elegido</p>
        <p className="text-xs text-tenue">
          {imagenesElegidas.length ? `${imagenesElegidas.length} ${imagenesElegidas.length === 1 ? "imagen elegida" : "imágenes elegidas"}` : "Ninguna imagen elegida: se crea sólo con lo que escribas"}
          {notasElegidas.length ? ` y ${notasElegidas.length} ${notasElegidas.length === 1 ? "nota" : "notas"} como ideas` : ""}.
        </p>
        {imagenesElegidas.length > 0 && (
          <ul className="flex gap-2">
            {imagenesElegidas.map((p) => (
              // eslint-disable-next-line @next/next/no-img-element -- miniatura local
              <li key={p.id}><img src={urlImagen(p.token, true)} alt="" className="size-14 rounded-[10px] border border-borde object-cover" /></li>
            ))}
          </ul>
        )}
        {demasiadas && <Aviso tipo="alerta">Elige hasta {MAX_REFERENCIAS} imágenes: el modelo no usa más de {MAX_REFERENCIAS} a la vez.</Aviso>}
        <textarea className="campo" rows={3} maxLength={1000} value={prompt} onChange={(e) => setPrompt(e.target.value)}
          placeholder={imagenesElegidas.length ? "¿Qué quieres crear con esas imágenes? Por ejemplo: «la persona de la primera con la ropa de la segunda, en el lugar de la tercera»" : "Describe la imagen que quieres crear"} />
        <div className="flex flex-wrap items-center gap-2">
          {([["cuadrada", "Cuadrada"], ["horizontal", "Horizontal"], ["vertical", "Vertical"]] as const).map(([v, n]) => (
            <button key={v} type="button" className="opcion" aria-pressed={formato === v} onClick={() => setFormato(v)}>{n}</button>
          ))}
          <label className="flex items-center gap-2 text-sm text-tenue">
            Cuántas
            <select className="h-9 rounded-[10px] border border-borde bg-panel px-2 text-sm text-white" value={cantidad} onChange={(e) => setCantidad(Number(e.target.value))}>
              {[1, 2, 3, 4].map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
          </label>
          <button type="button" className="boton boton-primario ml-auto" disabled={enviando || !prompt.trim() || demasiadas || estudio.datos?.listo.wan2gp === false} onClick={() => void crear()}>
            {enviando ? "Pidiendo…" : "Crear"}
          </button>
        </div>
        <AvisoModelos listo={estudio.datos?.listo} cual={imagenesElegidas.length ? "retoque" : "imagen"} />
        {aviso && <Aviso tipo={aviso.tipo}>{aviso.texto}</Aviso>}
      </div>
      <ResultadosEstudio trabajos={estudio.datos?.trabajos ?? []} recargar={estudio.recargar} vacio="Todavía no creaste nada desde un tablero."
        acciones={(token) => <button type="button" className="text-acento underline" onClick={() => agregarImagen(token)}>Poner en el tablero</button>} />
    </div>
  );
}

export function TableroIdeas() {
  const { datos, error, recargar } = useSondeo<{ tableros: Resumen[] }>("/api/tableros", 60_000, undefined, { recordar: true });
  const [abierto, setAbierto] = useState<string | null>(null);
  const [creando, setCreando] = useState(false);
  const [fallo, setFallo] = useState<string | null>(null);
  const tableros = datos?.tableros ?? [];
  // «?t=<id>»: la Biblioteca abre ese tablero (si todavía existe).
  const pedido = useSearchParams().get("t");
  const actual = abierto ?? (pedido && tableros.some((t) => t.id === pedido) ? pedido : null) ?? tableros[0]?.id ?? null;

  async function nuevo() {
    setCreando(true);
    setFallo(null);
    try {
      const r = await pedir<{ tablero: { id: string } }>("/api/tableros", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ nombre: `Tablero ${tableros.length + 1}` }) });
      await recargar();
      setAbierto(r.tablero.id);
    } catch (e) {
      setFallo((e as Error).message);
    } finally {
      setCreando(false);
    }
  }

  return (
    <section className="space-y-8">
      <CabeceraEstudio titulo="Tablero de ideas" insignia="Beta" texto="Junta fotos de referencia y notas en un mismo lugar, ordénalas a tu gusto y crea imágenes nuevas a partir de ellas. Se guarda solo, en esta computadora." />
      <div className="flex flex-wrap items-center gap-2">
        {tableros.map((t) => (
          <button key={t.id} type="button" aria-pressed={t.id === actual} onClick={() => setAbierto(t.id)}
            className={`flex items-center gap-2 rounded-[10px] border px-2 py-1.5 text-left text-sm ${t.id === actual ? "border-transparent bg-[#0a84ff] text-white" : "border-transparent bg-white/[.06] text-[#d1d1d6] hover:text-white"}`}>
            <span className="flex -space-x-2">
              {t.portada.slice(0, 3).map((p) => (
                // eslint-disable-next-line @next/next/no-img-element -- miniatura local
                <img key={p} src={urlImagen(p, true)} alt="" className="size-6 rounded-full border border-black/40 object-cover" />
              ))}
            </span>
            <span className="max-w-[12rem] truncate font-medium">{t.nombre}</span>
            <span className="text-xs opacity-70">{haceCuanto(t.actualizado)}</span>
          </button>
        ))}
        <button type="button" className="boton" disabled={creando} onClick={() => void nuevo()}>{creando ? "Creando…" : "+ Nuevo tablero"}</button>
      </div>
      {fallo && <Aviso tipo="error">{fallo}</Aviso>}
      {error && <Aviso tipo="error">No se pudieron leer tus tableros: {error}</Aviso>}
      {!datos && !error && <p className="text-sm text-tenue" role="status">Cargando tus tableros…</p>}
      {datos && !actual && (
        <div className="rounded-[10px] border border-dashed border-borde p-8 text-center">
          <p className="font-medium">Todavía no tienes tableros</p>
          <p className="mt-1 text-sm text-tenue">Crea uno y ve juntando las fotos que te inspiran.</p>
          <button type="button" className="boton boton-primario mt-4" disabled={creando} onClick={() => void nuevo()}>Crear mi primer tablero</button>
        </div>
      )}
      {actual && <Editor key={actual} id={actual} alBorrar={() => { setAbierto(null); void recargar(); }} />}
    </section>
  );
}
