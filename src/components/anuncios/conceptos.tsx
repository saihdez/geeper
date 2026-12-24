"use client";
import Link from "next/link";
import { useState } from "react";
import { Secciones, useAngosta, usePaginado } from "../ventanas";
import { useTranslations } from "next-intl";
import { MARCOS, ubicacion } from "@/lib/anuncios/catalogo";
import { useCatalogoAnuncios, type IdMarco } from "@/i18n/anuncios";
import { Concepto, type Concepto as ConceptoT } from "@/lib/anuncios/esquema";
import { Aviso, AvisoTarjeta, Estado, LineaFalta, faltanConGuardar, useGuardeAntes, useSondeo } from "../comun";
import type { Ctx } from "./campana";
import { Espia } from "./espia";
import { BotonIdeas } from "./guia";
import { TablaVariantes } from "./tabla-variantes";
import { useQue } from "./textos";
import { Ayuda, Campo, Chip, Contadores, nuevoId } from "./ui";

/** Palabras por segundo de una voz de locución en español a velocidad 1 (estimación). */
const PALABRAS_POR_SEGUNDO = 2.5;

function nuevo(nombre: string, principal: ConceptoT["principal"]): ConceptoT {
  return Concepto.parse({ id: nuevoId("c"), nombre, principal });
}

export function PestanaConceptos({ ctx }: { ctx: Ctx }) {
  const t = useTranslations("anuncios.conceptos");
  const { datos } = ctx;
  const angosta = useAngosta();
  const activo = datos.conceptos.find((c) => c.id === ctx.conceptoActivo) ?? datos.conceptos[0] ?? null;
  const { pagina, botones } = usePaginado(datos.conceptos, 4);

  function agregar(base?: ConceptoT) {
    const principal = datos.brief.ubicaciones[0] ?? "youtube-shorts";
    const c = base
      ? { ...structuredClone(base), id: nuevoId("c"), nombre: t("copia", { nombre: base.nombre }).slice(0, 80), proyectoId: null }
      : nuevo(t("ideaN", { n: datos.conceptos.length + 1 }), principal);
    ctx.cambiar((d) => ({ ...d, conceptos: [...d.conceptos, c] }));
    ctx.setConceptoActivo(c.id);
  }

  const competencia = { id: "espia", titulo: t("partes.competencia"), contenido: <Espia ctx={ctx} abierto /> };

  if (!datos.conceptos.length) {
    return (
      <Secciones grupo="ideas" etiqueta={t("ideas")} items={[
        { id: "mias", titulo: t("partes.mias"), contenido: (
          <div className="tarjeta mx-auto max-w-xl space-y-4 p-4 text-center sm:p-8">
            <h2 className="text-lg font-semibold">{t("sinIdeas")}</h2>
            <p className="text-sm text-tenue">
              {t("sinIdeasDetalle")}
            </p>
            <div className="mx-auto max-w-sm space-y-2 text-left">
              <BotonIdeas ctx={ctx} primario ancho texto={t("proponme3")} />
              <button className="boton w-full justify-center" onClick={() => agregar()}>{t("escribirYo")}</button>
            </div>
          </div>
        ) },
        competencia,
      ]} />
    );
  }

  const nuevas = (
    <>
      <button className="boton w-full justify-center" onClick={() => agregar()} disabled={datos.conceptos.length >= 30}>{t("escribirIdea")}</button>
      <BotonIdeas ctx={ctx} ancho texto={t("proponmeMas")} />
    </>
  );

  // En el teléfono la lista es un desplegable y la idea se edita por partes.
  if (angosta) {
    return (
      <Secciones grupo="ideas" etiqueta={t("ideas")} items={[
        { id: "mias", titulo: t("partes.idea"), contenido: activo && (
          <>
            <select className="campo" value={activo.id} aria-label={t("ideas")} onChange={(e) => ctx.setConceptoActivo(e.target.value)}>
              {datos.conceptos.map((c) => <option key={c.id} value={c.id}>{c.nombre} · {c.proyectoId ? t("conVideo") : t("sinVideo")}</option>)}
            </select>
            {/* El aviso de «propónme» necesita todo el ancho. */}
            <div className="grid grid-cols-2 items-start gap-2 [&>*:has(p)]:col-span-2 [&_.boton]:text-xs!">{nuevas}</div>
            <Editor key={activo.id} ctx={ctx} c={activo} duplicar={() => agregar(activo)} parte="idea" />
          </>
        ) },
        { id: "guion", titulo: t("partes.guion"), contenido: activo && <Editor key={activo.id} ctx={ctx} c={activo} duplicar={() => agregar(activo)} parte="guion" /> },
        { id: "video", titulo: t("video"), contenido: activo && (
          <>
            <VideoDelConcepto key={activo.id} ctx={ctx} c={activo} />
            <HazlaToda ctx={ctx} />
          </>
        ) },
        competencia,
      ]} />
    );
  }

  return (
    <Secciones grupo="ideas" etiqueta={t("ideas")} items={[
      { id: "mias", titulo: t("partes.mias"), contenido: (
        <div className="grid gap-4 lg:grid-cols-[17rem_1fr]">
          <aside className="space-y-2">
            <ul className="space-y-2" aria-label={t("ideas")}>
              {pagina.map((c) => {
                const r = ctx.revision.conceptos.find((x) => x.conceptoId === c.id);
                const sel = activo?.id === c.id;
                return (
                  <li key={c.id}>
                    <button
                      onClick={() => ctx.setConceptoActivo(c.id)}
                      aria-current={sel}
                      className={`w-full rounded-lg border p-3 text-left transition-colors ${sel ? "border-cyan-700 bg-cyan-950/30" : "border-borde bg-panel hover:border-slate-600"}`}
                    >
                      <p className="truncate font-medium">{c.nombre}</p>
                      <p className="mt-0.5 line-clamp-1 text-xs text-tenue">{c.gancho || t("faltaGancho")}</p>
                      <div className="mt-2 flex items-center justify-between gap-2">
                        {r && <Contadores r={r.resumen} compacto />}
                        <span className={`text-xs ${c.proyectoId ? "text-emerald-300" : "text-tenue"}`}>{c.proyectoId ? t("conVideo") : t("sinVideo")}</span>
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
            {botones}
            {nuevas}
            <HazlaToda ctx={ctx} />
          </aside>
          {activo && <Editor key={activo.id} ctx={ctx} c={activo} duplicar={() => agregar(activo)} parte="todo" />}
        </div>
      ) },
      competencia,
    ]} />
  );
}

/** «Hazla toda»: pone en fila el video de cada idea que falta, en el orden de su primera fecha (piloto.ts). */
function HazlaToda({ ctx }: { ctx: Ctx }) {
  const t = useTranslations("anuncios.conceptos");
  const [ocupado, setOcupado] = useState(false);
  const [aviso, setAviso] = useState<{ tipo: "ok" | "error" | "info"; texto: string } | null>(null);
  const faltan = ctx.datos.conceptos.filter((c) => !c.proyectoId && c.seccion === "nuevo-video").length;
  if (!faltan && !aviso) return null;

  async function hacer() {
    if (!confirm(t("hazlaTodaConfirmar", { n: faltan }))) return;
    setOcupado(true);
    setAviso(null);
    try {
      const r = (await ctx.accion({ tipo: "hazlaToda" })) as { generados: string[]; noSe: { idea: string; motivo: string }[] };
      const no = r.noSe.map((x) => `«${x.idea}»: ${x.motivo}`).join("; ");
      setAviso({ tipo: r.noSe.length ? "info" : "ok", texto: [t("hazlaTodaListo", { n: r.generados.length }), no].filter(Boolean).join(" ") });
    } catch (e) {
      setAviso({ tipo: "error", texto: e instanceof Error ? e.message : String(e) });
    } finally {
      setOcupado(false);
    }
  }

  return (
    <div className="space-y-2 pt-2">
      {faltan > 0 && (
        <button type="button" className="boton boton-primario w-full justify-center" disabled={ocupado} onClick={() => void hacer()}>
          {ocupado ? t("hazlaTodaEncolando") : t("hazlaToda", { n: faltan })}
        </button>
      )}
      {aviso && <Aviso tipo={aviso.tipo}>{aviso.texto}</Aviso>}
    </div>
  );
}

function Editor({ ctx, c, duplicar, parte }: { ctx: Ctx; c: ConceptoT; duplicar: () => void; parte: "todo" | "idea" | "guion" }) {
  const t = useTranslations("anuncios.conceptos");
  const QUE = useQue();
  const cat = useCatalogoAnuncios();
  const { datos } = ctx;
  const set = <K extends keyof ConceptoT>(k: K, v: ConceptoT[K]) =>
    ctx.cambiar((d) => ({ ...d, conceptos: d.conceptos.map((x) => (x.id === c.id ? { ...x, [k]: v } : x)) }));
  const marcoDatos = MARCOS[c.marco] ?? MARCOS.ninguno!;
  const idMarco = c.marco in MARCOS ? c.marco : "ninguno";
  const marco = idMarco === "ninguno" ? { nombre: cat.ninguno, preguntas: [] as string[], riesgos: "" } : cat.marco(idMarco as IdMarco, marcoDatos.preguntas.length);
  const palabras = c.guion.trim() ? c.guion.trim().split(/\s+/).length : 0;
  const segundos = palabras / PALABRAS_POR_SEGUNDO;
  const rc = ctx.revision.conceptos.find((x) => x.conceptoId === c.id);
  const ubisBrief = datos.brief.ubicaciones;
  const propias = c.ubicaciones.length ? c.ubicaciones : ubisBrief;
  const borradorIa = c.nombre.startsWith("Idea: ") && c.hipotesis.startsWith("Borrador del modelo local");

  function quitar() {
    if (!confirm(t("confirmarBorrar", { nombre: c.nombre }))) return;
    ctx.cambiar((d) => ({
      ...d,
      conceptos: d.conceptos.filter((x) => x.id !== c.id),
      manuales: Object.fromEntries(Object.entries(d.manuales).filter(([k]) => !k.startsWith(`${c.id}:`))),
    }));
    ctx.setConceptoActivo(null);
  }

  const alternarUbi = (id: ConceptoT["principal"]) => {
    const actual = new Set(propias);
    if (actual.has(id)) actual.delete(id);
    else actual.add(id);
    const lista = ubisBrief.filter((u) => actual.has(u));
    set("ubicaciones", lista.length === ubisBrief.length ? [] : lista);
  };

  const idea = parte !== "guion";
  const guion = parte !== "idea";

  return (
    <div className="space-y-3">
      {idea && <div className="tarjeta flex flex-wrap items-center gap-2 p-3">
        <input className="campo !w-auto min-w-0 flex-1 text-base font-semibold" value={c.nombre} maxLength={80} onChange={(e) => set("nombre", e.target.value || t("sinNombre"))} aria-label={t("nombreIdea")} />
        {rc && <button className="text-left max-sm:hidden" onClick={() => ctx.irA("revision", c.id)} title={t("verRevision")}><Contadores r={rc.resumen} compacto /></button>}
        <button className="boton" onClick={duplicar} title={t("copiarTitulo")}>{t("copiar")}</button>
        <button className="boton boton-peligro" onClick={quitar}>{t("borrar")}</button>
      </div>}
      {idea && borradorIa && <Aviso tipo="info">{t("borradorAsistente")}</Aviso>}

      <div className={parte === "todo" ? "grid gap-4 xl:grid-cols-[1fr_20rem]" : undefined}>
        <div className="space-y-3">
          <section className="tarjeta space-y-3 p-3 lg:p-4">
            {idea && <Campo etiqueta={t("comoEmpieza")} que={QUE.gancho} contador={{ n: c.gancho.length, max: 200 }}>
              <input className="campo text-base" value={c.gancho} maxLength={200} onChange={(e) => set("gancho", e.target.value)} placeholder={t("ganchoEjemplo")} />
            </Campo>}
            {guion && <div>
              <div className="etiqueta flex flex-wrap items-baseline justify-between gap-2">
                <span><label htmlFor={`guion-${c.id}`}>{t("loQueDice")}</label><Ayuda texto={QUE.guion} de={t("guion")} /></span>
                <span className="tabular-nums">{t("palabras", { n: palabras, s: Math.round(segundos) })}</span>
              </div>
              <textarea
                id={`guion-${c.id}`}
                className="campo min-h-40 text-base leading-relaxed lg:min-h-28"
                value={c.guion}
                maxLength={4000}
                onChange={(e) => set("guion", e.target.value)}
                placeholder={t("guionEjemplo")}
              />
              {palabras > 0 && segundos > 45 && <p className="mt-1 text-xs text-amber-300">{t("muyLargo")}</p>}
            </div>}
            {idea && <div className="grid grid-cols-2 items-end gap-3">
              <Campo etiqueta={t("queLePides")} que={QUE.cta}>
                <input className="campo" value={c.cta} maxLength={120} onChange={(e) => set("cta", e.target.value)} placeholder={t("ctaEjemplo")} />
              </Campo>
              <Campo etiqueta={t("dondeSobreTodo")} que={QUE.principal}>
                <select className="campo" value={c.principal} onChange={(e) => set("principal", e.target.value as ConceptoT["principal"])}>
                  {(ubisBrief.includes(c.principal) ? ubisBrief : [c.principal, ...ubisBrief]).map((u) => <option key={u} value={u}>{cat.ubicacion(u)} · {ubicacion(u)?.formato}</option>)}
                </select>
              </Campo>
            </div>}
          </section>

          {guion && <details className="tarjeta group p-3">
            <summary className="cursor-pointer select-none font-semibold">
              {t("masDetalle")} <span className="font-normal text-tenue">{t("masDetalleNota")}</span>
            </summary>
            <div className="mt-4 space-y-4">
              <div className="grid gap-3 sm:grid-cols-2">
                <Campo etiqueta={t("porQueImporta")} que={QUE.insight}>
                  <textarea className="campo min-h-20" value={c.insight} maxLength={600} onChange={(e) => set("insight", e.target.value)} />
                </Campo>
                <Campo etiqueta={t("beneficio")} que={QUE.promesa}>
                  <textarea className="campo min-h-20" value={c.promesa} maxLength={300} onChange={(e) => set("promesa", e.target.value)} />
                </Campo>
              </div>
              <Campo etiqueta={t("datosQueUsa")} que={QUE.afirmaciones}>
                {datos.brief.afirmaciones.length === 0 ? (
                  <p className="text-sm text-tenue">{t("sinDatos")}</p>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {datos.brief.afirmaciones.map((a) => (
                      <Chip key={a.id} activo={c.pruebas.includes(a.id)} onClick={() => set("pruebas", c.pruebas.includes(a.id) ? c.pruebas.filter((x) => x !== a.id) : [...c.pruebas, a.id])} titulo={a.prueba}>
                        <span aria-hidden>{a.aprobada ? "✓" : "⏳"}</span>
                        <span className="max-w-[16rem] truncate">{a.texto || t("sinTexto")}</span>
                      </Chip>
                    ))}
                  </div>
                )}
              </Campo>
              <div className="grid gap-3 sm:grid-cols-2">
                <Campo etiqueta={t("comoAvanza")} ayuda={t("escenaPorEscena")}>
                  <textarea className="campo min-h-20" value={c.narrativa} maxLength={1500} onChange={(e) => set("narrativa", e.target.value)} />
                </Campo>
                <Campo etiqueta={t("dudas")}>
                  <textarea className="campo min-h-20" value={c.objeciones} maxLength={600} onChange={(e) => set("objeciones", e.target.value)} />
                </Campo>
              </div>
              <Campo etiqueta={t("queEsperas")} que={QUE.hipotesis}>
                <input className="campo" value={c.hipotesis} maxLength={400} onChange={(e) => set("hipotesis", e.target.value)} />
              </Campo>
              <div className="grid gap-4 lg:grid-cols-2">
                <div className="space-y-2">
                  <Campo etiqueta={t("formaOrdenar")} que={QUE.marco}>
                    <select className="campo" value={c.marco} onChange={(e) => set("marco", e.target.value as ConceptoT["marco"])}>
                      {(Object.keys(MARCOS) as (keyof typeof MARCOS)[]).map((k) => <option key={k} value={k}>{k === "ninguno" ? cat.ninguno : cat.marco(k as IdMarco, MARCOS[k]!.preguntas.length).nombre}</option>)}
                    </select>
                  </Campo>
                  {marco.preguntas.length > 0 && (
                    <>
                      <ol className="list-decimal space-y-1 pl-5 text-sm text-slate-300">{marco.preguntas.map((q) => <li key={q}>{q}</li>)}</ol>
                      <p className="rounded-md border border-amber-900/60 bg-amber-950/30 p-2 text-xs text-amber-200">{t.rich("cuidado", { riesgos: marco.riesgos, b: (c) => <b>{c}</b> })}</p>
                    </>
                  )}
                </div>
                <div>
                  <span className="etiqueta">{t("tambienEn")}</span>
                  <div className="flex flex-wrap gap-1.5">
                    {ubisBrief.map((u) => <Chip key={u} activo={propias.includes(u)} onClick={() => alternarUbi(u)}>{cat.ubicacion(u)}</Chip>)}
                  </div>
                </div>
              </div>
            </div>
          </details>}
        </div>

        {parte === "todo" && <div className="space-y-4">
          <VideoDelConcepto ctx={ctx} c={c} />
        </div>}
      </div>
    </div>
  );
}

interface ProyectoLista { id: string; nombre: string; formato: string; estado: string }

function VideoDelConcepto({ ctx, c }: { ctx: Ctx; c: ConceptoT }) {
  const t = useTranslations("anuncios.conceptos");
  const cat = useCatalogoAnuncios();
  const rc = ctx.revision.conceptos.find((x) => x.conceptoId === c.id);
  const p = rc?.proyecto ?? null;
  const [modo, setModo] = useState<"nada" | "generar" | "vincular">("nada");
  const guarde = useGuardeAntes();
  const faltanGenerar = faltanConGuardar(guarde, c.guion.trim().length < 20 ? [t("faltaGuion")] : []);
  const [elegido, setElegido] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const u = ubicacion(c.principal);

  async function correr(cuerpo: Record<string, unknown>): Promise<boolean> {
    setOcupado(true);
    setError(null);
    try {
      await ctx.accion(cuerpo);
      setModo("nada");
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      return false;
    } finally {
      setOcupado(false);
    }
  }

  return (
    <section className="tarjeta space-y-3 p-4">
      <h3 className="font-semibold">{t("video")}</h3>
      {c.proyectoId && p ? (
        <>
          <div className="rounded-lg border border-borde bg-fondo p-3">
            <div className="flex items-start justify-between gap-2">
              <Link href={`/proyectos/${p.id}`} className="font-medium text-acento hover:underline">{p.nombre}</Link>
              <Estado valor={p.estado} />
            </div>
            <p className="mt-1 text-xs text-tenue">{p.formato} · {t("version", { n: p.versionActual })}{p.ocupado ? ` · ${t("trabajando")}` : ""}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link href={`/proyectos/${p.id}`} className="boton">{t("abrirVideo")}</Link>
            <button className="boton" disabled={ocupado} onClick={() => confirm(t("confirmarQuitar")) && void correr({ tipo: "vincular", concepto: c.id, proyecto: null })}>{t("quitarVideo")}</button>
          </div>
          <VarianteGancho c={c} ocupado={ocupado} correr={correr} />
          <TablaVariantes ctx={ctx} c={c} />
        </>
      ) : c.proyectoId ? (
        <Aviso tipo="alerta">
          {t("proyectoNoExiste")}{" "}
          <button className="underline" onClick={() => void correr({ tipo: "vincular", concepto: c.id, proyecto: null })}>{t("desvincular")}</button>
        </Aviso>
      ) : (
        <>
          <p className="text-sm text-tenue">{t("geeperHace", { forma: u?.formato ?? "9:16", para: cat.ubicacion(c.principal) })}</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" aria-pressed={modo === "generar"} className="opcion" onClick={() => setModo(modo === "generar" ? "nada" : "generar")}>{t("hacerVideo")}</button>
            <button type="button" aria-pressed={modo === "vincular"} className="opcion" onClick={() => setModo(modo === "vincular" ? "nada" : "vincular")}>{t("usarUno")}</button>
          </div>
          {modo === "generar" && (
            <div className="space-y-2">
              {c.guion.trim().length < 20 ? (
                <Aviso tipo="alerta">{t("primeroGuion")}</Aviso>
              ) : (
                <AvisoTarjeta g={guarde}>
                  {t("tardaTres")}
                </AvisoTarjeta>
              )}
              <button className="boton boton-primario w-full justify-center" disabled={faltanGenerar.length > 0 || ocupado} aria-describedby={faltanGenerar.length ? guarde.idFalta : undefined}
                onClick={() => void correr({ tipo: "generar", concepto: c.id })}>
                {ocupado ? t("empezando") : t("hacerConGuion")}
              </button>
              <LineaFalta id={guarde.idFalta} faltan={faltanGenerar} />
            </div>
          )}
          {modo === "vincular" && (
            <div className="space-y-2">
              <SelectorProyecto valor={elegido} onCambio={setElegido} />
              <button className="boton boton-primario w-full justify-center" disabled={!elegido || ocupado} onClick={() => void correr({ tipo: "vincular", concepto: c.id, proyecto: elegido })}>{t("vincular")}</button>
            </div>
          )}
        </>
      )}
      {error && <Aviso tipo="error">{error}</Aviso>}
    </section>
  );
}

function SelectorProyecto({ valor, onCambio }: { valor: string; onCambio: (id: string) => void }) {
  const t = useTranslations("anuncios.conceptos");
  const { datos } = useSondeo<{ proyectos: ProyectoLista[] }>("/api/proyectos", 15000, ["proyecto", "trabajos"]);
  return (
    <select className="campo" value={valor} onChange={(e) => onCambio(e.target.value)} aria-label={t("proyectoVincular")}>
      <option value="">{datos ? t("eligeProyecto") : t("cargandoProyectos")}</option>
      {datos?.proyectos.map((x) => <option key={x.id} value={x.id}>{x.nombre} · {x.formato}</option>)}
    </select>
  );
}

/** El mismo video con otra primera escena: voz nueva en CPU + render, sin GPU. */
function VarianteGancho({ c, ocupado, correr }: { c: ConceptoT; ocupado: boolean; correr: (cuerpo: Record<string, unknown>) => Promise<boolean> }) {
  const t = useTranslations("anuncios.conceptos");
  const [abierto, setAbierto] = useState(false);
  const [gancho, setGancho] = useState("");
  if (!abierto) {
    return (
      <button className="boton w-full justify-center" onClick={() => setAbierto(true)} title={t("otroGanchoTitulo")}>
        {t("otroComienzoMas")}
      </button>
    );
  }
  return (
    <div className="space-y-2 rounded-lg border border-borde bg-fondo p-3">
      <p className="text-sm font-medium">{t("otroComienzo")}</p>
      <p className="text-xs text-tenue">
        {t("otroComienzoDetalle")}
      </p>
      <textarea className="campo min-h-16" value={gancho} maxLength={300} onChange={(e) => setGancho(e.target.value)} placeholder={c.gancho ? t("distintoDe", { gancho: c.gancho }) : t("nuevoGanchoEjemplo")} aria-label={t("nuevoGancho")} />
      <div className="flex gap-2">
        <button className="boton boton-primario" disabled={ocupado || gancho.trim().length < 3} onClick={() => void correr({ tipo: "variante", concepto: c.id, gancho }).then((ok) => { if (ok) { setGancho(""); setAbierto(false); } })}>
          {ocupado ? t("creando") : t("crearCopia")}
        </button>
        <button className="boton" onClick={() => setAbierto(false)}>{t("cancelar")}</button>
      </div>
    </div>
  );
}
