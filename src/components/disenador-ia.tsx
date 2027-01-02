"use client";
/**
 * «Pídeselo a la IA» en el diseñador de webs: una barra debajo de la página donde la persona escribe qué
 * cambiar. Sabe qué pieza está elegida, propone pedidos según lo elegido, muestra qué hizo y deja deshacer
 * cada pedido entero. La IA sólo trabaja cuando se le pide (sin esperas de fondo).
 */
import type { Component, Editor, ProjectData } from "grapesjs";
import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { useNombrePieza } from "@/i18n/invitaciones";
import { useHechoWeb } from "@/i18n/datos";
import type { Cambio, Pantalla } from "@/lib/webs/disenador-ia";
import { aplicarCambios, mapaPagina, mostrar } from "@/lib/webs/disenador-ia-editor";
import { esDeshacer } from "@/lib/webs/disenador-ia-nombres";
import { estiloEnUso, type Web } from "@/lib/webs/esquema";
import { pedir } from "./comun";
import { BotonDictar, useDictado } from "./dictado";
import { componiendo } from "@/lib/teclado";

interface Mensaje {
  quien: "tu" | "ia";
  texto: string;
  hechos?: string[];
  /** Lo que la IA propuso y no se pudo hacer. */
  aviso?: string;
  error?: boolean;
  /** Este pedido todavía se puede deshacer entero. */
  deshacible?: boolean;
}

interface Foto {
  proyecto: ProjectData;
  estilo: Web["estilo"];
  pasos: number;
}

interface Props {
  id: string;
  editor: Editor | null;
  web: Web | null;
  pantalla: Pantalla;
  paginas: { id: string; html: string; css: string }[];
  cambiarWeb: (cambio: object) => Promise<void>;
}

/** Cuántas sugerencias hay por tipo de pieza (los textos están en los mensajes: «sugerencias.<tipo>.<n>»). */
const SUGERENCIAS = { titulo: 4, texto: 4, imagen: 3, boton: 3, seccion: 4, pagina: 4 } satisfies Record<string, number>;

function clase(c: Component | null): keyof typeof SUGERENCIAS {
  if (!c) return "pagina";
  const tag = c.get("tagName") ?? "";
  const tipo = c.get("type") ?? "";
  if (/^h[1-6]$/.test(tag)) return "titulo";
  if (tipo === "image" || tag === "img") return "imagen";
  if (tipo === "link" || tag === "a" || tag === "button") return "boton";
  if (tipo === "text" || /^(p|span|li|blockquote)$/.test(tag)) return "texto";
  return "seccion";
}

const pasosDeshacer = (ed: Editor) => ed.UndoManager.getStack().length;

export function AsistenteIa({ id, editor, web, pantalla, paginas, cambiarWeb }: Props) {
  const t = useTranslations("invitaciones.disenadorIa");
  const hecho = useHechoWeb();
  const nombrePieza = useNombrePieza();
  const [mensajes, setMensajes] = useState<Mensaje[]>([]);
  const [texto, setTexto] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [segundos, setSegundos] = useState(0);
  const [elegida, setElegida] = useState<Component | null>(null);
  const [soloElegida, setSoloElegida] = useState(true);
  const [abierta, setAbierta] = useState(false);
  const foto = useRef<Foto | null>(null);
  const corte = useRef<AbortController | null>(null);
  const campo = useRef<HTMLTextAreaElement>(null);
  const charla = useRef<HTMLDivElement>(null);
  const voz = useDictado({ valor: texto, cambiar: setTexto, campo, max: 600 });

  useEffect(() => {
    if (!editor) return;
    const alCambiar = () => {
      setElegida(editor.getSelected() ?? null);
      setSoloElegida(true);
    };
    editor.on("component:toggled", alCambiar);
    return () => {
      editor.off("component:toggled", alCambiar);
    };
  }, [editor]);

  useEffect(() => {
    if (!ocupado) return;
    const inicio = Date.now();
    const reloj = setInterval(() => setSegundos(Math.round((Date.now() - inicio) / 1000)), 1000);
    return () => clearInterval(reloj);
  }, [ocupado]);

  useEffect(() => {
    charla.current?.scrollTo({ top: charla.current.scrollHeight });
  }, [mensajes, abierta]);

  const sobre = soloElegida && elegida && elegida !== editor?.getWrapper() ? elegida : null;
  const nombreElegida = sobre ? nombrePieza({ tipo: sobre.get("type") ?? "", tag: sobre.get("tagName") ?? "", texto: (sobre.getEl() as HTMLElement | undefined)?.innerText }) : null;

  function agregar(m: Mensaje) {
    setMensajes((ms) => [...ms.map((x) => (m.deshacible ? { ...x, deshacible: false } : x)), m]);
  }

  async function deshacer() {
    const f = foto.current;
    if (!editor || !f) {
      agregar({ quien: "ia", texto: t("nadaQueDeshacer") });
      return;
    }
    if (pasosDeshacer(editor) > f.pasos && !confirm(t("confirmarDeshacer"))) return;
    // La pieza elegida deja de existir al volver: se suelta para que el panel «Estilo» no muestre la vieja.
    editor.select([]);
    editor.loadProjectData(f.proyecto);
    if (web && estiloEnUso(f) !== estiloEnUso(web)) await cambiarWeb({ accion: "estilo", tema: estiloEnUso(f) });
    if (web && f.estilo.movimiento !== web.estilo.movimiento) await cambiarWeb({ accion: "movimiento", movimiento: f.estilo.movimiento });
    void editor.store();
    foto.current = null;
    setMensajes((ms) => [...ms.map((x) => ({ ...x, deshacible: false })), { quien: "ia", texto: t("dejeComoEstaba") }]);
  }

  async function enviar(pedido = texto) {
    const pide = pedido.trim();
    if (!editor || !web || ocupado || pide.length < 2) return;
    setTexto("");
    setAbierta(true);
    const historial = mensajes.slice(-6).map((m) => ({ quien: m.quien, texto: [m.texto, ...(m.hechos ?? [])].join(" ").slice(0, 800) }));
    agregar({ quien: "tu", texto: pide });
    if (esDeshacer(pide)) {
      await deshacer();
      return;
    }
    const { nodos, porId } = mapaPagina(editor, sobre);
    setOcupado(true);
    setSegundos(0);
    corte.current = new AbortController();
    try {
      const r = await pedir<{ respuesta: string; cambios: Cambio[]; descartados: number }>(`/api/webs/${id}/ia`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ pedido: pide, seleccion: sobre?.cid ?? null, nodos, pantalla, historial }),
        signal: corte.current.signal,
      });
      const antes: Foto = { proyecto: editor.getProjectData(), estilo: web.estilo, pasos: 0 };
      const { hechos, fallidos, tocadas } = await aplicarCambios(editor, r.cambios, { porId, paginas, elegida: sobre, cambiarWeb: (c) => cambiarWeb(c) });
      const algo = hechos.length > 0;
      if (algo) {
        antes.pasos = pasosDeshacer(editor);
        foto.current = antes;
        mostrar(editor, tocadas);
      }
      const sinHacer = r.descartados + fallidos;
      agregar({
        quien: "ia",
        // Si la IA propuso cambios y ninguno se pudo hacer, su respuesta («Cambié…») no sería verdad.
        texto: algo
          ? r.respuesta || t("listo")
          : r.cambios.length + r.descartados > 0
            ? t("noPude")
            : r.respuesta || t("noEncontre"),
        hechos,
        ...(sinHacer && algo ? { aviso: t("sinHacer", { n: sinHacer }) } : {}),
        deshacible: algo,
      });
    } catch (e) {
      const cancelado = e instanceof DOMException && e.name === "AbortError";
      agregar({ quien: "ia", texto: cancelado ? t("loDeje") : t("noPudeHacerlo", { error: e instanceof Error ? e.message : String(e) }), error: !cancelado });
    } finally {
      setOcupado(false);
      corte.current = null;
      campo.current?.focus();
    }
  }

  /** Las sugerencias llenan el campo (no piden solas): se ajustan antes de pedir. */
  function sugerir(s: string) {
    setTexto(s.endsWith("…") ? s.slice(0, -1) : s);
    campo.current?.focus();
  }

  const tipoPieza = clase(sobre);
  const sugeridas = ocupado ? [] : Array.from({ length: SUGERENCIAS[tipoPieza] }, (_, i) => t(`sugerencias.${tipoPieza}.${i + 1}` as never));
  const ultimo = mensajes.at(-1);
  const visibles = abierta ? mensajes : mensajes.slice(-2);

  function historialMensajes() {
    return (
      mensajes.length > 0 && (
        <div ref={charla} className={`space-y-1.5 overflow-y-auto px-1 text-sm ${abierta ? "max-h-64" : "max-h-28"}`} aria-live="polite">
          {visibles.map((m, i) => (
            <div key={mensajes.length - visibles.length + i} className={m.quien === "tu" ? "text-right" : ""}>
              <div className={`inline-block max-w-[90%] rounded-[10px] px-2.5 py-1.5 text-left ${m.quien === "tu" ? "bg-acento/15" : m.error ? "bg-red-500/10" : "bg-white/5"}`}>
                <p>{m.texto}</p>
                {m.aviso && <p className="mt-0.5 text-xs text-amber-300">{m.aviso}</p>}
                {(m.hechos?.length || (m.deshacible && m === ultimo)) && (
                  <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
                    {m.hechos && m.hechos.length > 0 && (
                      <details className="text-xs text-tenue">
                        <summary className="cursor-pointer hover:text-white">{t("queCambie", { n: m.hechos.length })}</summary>
                        <ul className="mt-0.5 space-y-0.5">
                          {m.hechos.map((h) => <li key={h}>✓ {hecho(h)}</li>)}
                        </ul>
                      </details>
                    )}
                    {m.deshacible && m === ultimo && (
                      <button type="button" className="text-xs font-medium text-acento hover:underline" onClick={() => void deshacer()}>{t("deshacerEsto")}</button>
                    )}
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      )
    );
  }

  function formularioPedido() {
    return (
      <form className="flex items-end gap-2" onSubmit={(e) => { e.preventDefault(); void enviar(); }}>
        <label htmlFor="pedido-ia" className="sr-only">{t("queQuieres")}</label>
        <textarea
          id="pedido-ia"
          ref={campo}
          rows={1}
          value={texto}
          maxLength={600}
          disabled={!editor || ocupado}
          onChange={(e) => setTexto(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !componiendo(e)) {
              e.preventDefault();
              void enviar();
            }
          }}
          placeholder={sobre ? t("ejemploPieza") : t("ejemploPagina")}
          className="campo min-h-10 flex-1 resize-none"
        />
        <BotonDictar {...voz.boton} disabled={!editor || ocupado} glosario={web?.negocio.nombre} />
        {ocupado ? (
          <button type="button" className="boton" onClick={() => corte.current?.abort()}>{t("cancelar")}</button>
        ) : (
          <button type="submit" className="boton boton-primario" disabled={!editor || texto.trim().length < 2}>{t("pedir")}</button>
        )}
      </form>
    );
  }

  return (
    <section className="tarjeta flex shrink-0 flex-col gap-1.5 p-2" aria-label={t("titulo")}>
      <div className="flex items-center justify-between gap-2 px-1">
        <h2 className="text-xs font-medium"><span className="text-acento" aria-hidden>✦</span> {t("titulo")}</h2>
        {mensajes.length > 2 && (
          <button type="button" className="text-xs text-tenue hover:text-white" aria-expanded={abierta} onClick={() => setAbierta((a) => !a)}>
            {abierta ? t("verMenos") : t("verTodo", { n: mensajes.length })}
          </button>
        )}
      </div>
      {historialMensajes()}

      <div className="flex items-center gap-1.5 overflow-x-auto px-1 pb-0.5 [scrollbar-width:thin]">
        {sobre ? (
          <span className="inline-flex max-w-[16rem] shrink-0 items-center gap-1 rounded-full border border-acento/60 bg-acento/10 px-2 py-0.5 text-xs">
            <span className="truncate">{t("sobre", { nombre: nombreElegida ?? "" })}</span>
            <button type="button" className="text-tenue hover:text-white" title={t("sobreTodaTitulo")} aria-label={t("sobreTodaEtiqueta")} onClick={() => setSoloElegida(false)}>✕</button>
          </span>
        ) : (
          <span className="shrink-0 text-xs text-tenue">{elegida && elegida !== editor?.getWrapper() ? t("sobreToda") : t("tocaPieza")}</span>
        )}
        {sugeridas.map((s) => (
          <button key={s} type="button" className="shrink-0 whitespace-nowrap rounded-full border border-borde px-2 py-0.5 text-xs text-tenue hover:border-acento hover:text-white" onClick={() => sugerir(s)}>{s}</button>
        ))}
      </div>

      {formularioPedido()}
      <p className="px-1 text-xs text-tenue" role="status">
        {ocupado
          ? `${t("pensando", { s: segundos })}${segundos >= 8 ? ` · ${t("despertando")}` : ""}`
          : (voz.aviso ?? t("ayuda"))}
      </p>
    </section>
  );
}
