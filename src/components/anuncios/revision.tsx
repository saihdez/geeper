"use client";
import Link from "next/link";
import { useState } from "react";
import { useTranslations } from "next-intl";
import type { ResultadoChequeo } from "@/lib/anuncios/esquema";
import { nombreForma } from "@/lib/glosario";
import type { Chequeo, RevisionConcepto } from "@/lib/anuncios/revision";
import { Aviso } from "../comun";
import { useCatalogoAnuncios, useFraseAnuncios } from "@/i18n/anuncios";
import type { Ctx } from "./campana";
import { useQue } from "./textos";
import { BarraResumen, Contadores, Resultado, hoy, useNombreResultado } from "./ui";
import { mostrarLugar, Secciones, useAngosta, usePaginado } from "../ventanas";

type Parte = "texto" | "video" | "lugares";

const pendiente = (c: Chequeo) => c.estado === "fail" || c.estado === "unknown";

export function PestanaRevision({ ctx }: { ctx: Ctx }) {
  const t = useTranslations("anuncios.revision");
  const QUE = useQue();
  const [soloPendiente, setSoloPendiente] = useState(false);
  const { revision } = ctx;
  if (!revision.conceptos.length) {
    return (
      <div className="tarjeta mx-auto max-w-xl p-8 text-center">
        <p className="text-tenue">{t("aparece")}</p>
        <button className="boton boton-primario mt-4" onClick={() => ctx.irA("conceptos")}>{t("irIdeas")}</button>
      </div>
    );
  }
  const rc = revision.conceptos.find((x) => x.conceptoId === ctx.conceptoActivo) ?? revision.conceptos[0]!;
  const porIdea = (parte: Parte) => (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <select className="campo !w-auto min-w-0 flex-1" value={rc.conceptoId} aria-label={t("detalle")} onChange={(e) => ctx.setConceptoActivo(e.target.value)}>
          {revision.conceptos.map((x) => <option key={x.conceptoId} value={x.conceptoId}>{x.nombre}</option>)}
        </select>
        {/* En el teléfono la cabecera de la tarjeta repetiría el nombre: sólo queda su botón. */}
        <button type="button" className="boton sm:hidden!" onClick={() => ctx.irA("conceptos", rc.conceptoId)}>{t("editar")}</button>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={soloPendiente} onChange={(e) => setSoloPendiente(e.target.checked)} />
          {t("soloPendiente")}
        </label>
      </div>
      <TarjetaConcepto key={rc.conceptoId} ctx={ctx} rc={rc} parte={parte} soloPendiente={soloPendiente} />
    </>
  );
  return (
    <Secciones grupo="revision" etiqueta={t("detalle")} items={[
      { id: "falta", titulo: t("partes.falta"), contenido: (
        <>
          <div className="tarjeta space-y-2 p-2 lg:p-4">
            <p className="text-sm max-sm:hidden">{QUE.revision}</p>
            <BarraResumen r={revision.resumen} />
          </div>
          <LoQueFalta ctx={ctx} />
        </>
      ) },
      { id: "texto", titulo: t("partes.texto"), contenido: porIdea("texto") },
      { id: "video", titulo: t("partes.video"), contenido: porIdea("video") },
      { id: "lugares", titulo: t("partes.lugares"), contenido: porIdea("lugares") },
    ]} />
  );
}

function TarjetaConcepto({ ctx, rc, parte, soloPendiente }: { ctx: Ctx; rc: RevisionConcepto; parte: Parte; soloPendiente: boolean }) {
  const t = useTranslations("anuncios.revision");
  const cat = useCatalogoAnuncios();
  const fr = useFraseAnuncios();
  const nombreResultado = useNombreResultado();
  const [celda, setCelda] = useState<{ u: string; ch: string } | null>(null);
  const [aviso, setAviso] = useState<{ tipo: "ok" | "error"; texto: React.ReactNode } | null>(null);
  const [trabajando, setTrabajando] = useState(false);
  const listoYa = rc.resumen.fail === 0 && rc.resumen.unknown === 0;

  async function arreglar(ch: Chequeo) {
    if (!ch.arreglo) return;
    const formato = ch.arreglo.startsWith("formato:") ? ch.arreglo.slice(8) : undefined;
    if (formato && !confirm(t("confirmarForma", { forma: nombreForma(formato) }))) return;
    setTrabajando(true);
    setAviso(null);
    try {
      const r = (await ctx.accion({ tipo: "preparar", concepto: rc.conceptoId, formato })) as { version: number | null; cambios: string[] };
      setAviso({
        tipo: "ok",
        texto: r.version ? (
          <>{t.rich("version", { n: r.version, cambios: r.cambios.map(fr).join(", "), enlace: (c) => <Link className="underline" href={`/proyectos/${rc.proyecto?.id}`}>{c}</Link> })}</>
        ) : t("yaEstabaAsi"),
      });
    } catch (e) {
      setAviso({ tipo: "error", texto: e instanceof Error ? e.message : String(e) });
    } finally {
      setTrabajando(false);
    }
  }

  const filtrar = (cs: Chequeo[]) => (soloPendiente ? cs.filter(pendiente) : cs);
  const idsUbi = rc.ubicaciones[0]?.chequeos.map((c) => ({ id: c.id, nombre: c.nombre })) ?? [];
  const filasUbi = soloPendiente ? idsUbi.filter((f) => rc.ubicaciones.some((u) => u.chequeos.some((c) => c.id === f.id && pendiente(c)))) : idsUbi;
  const filas = usePaginado(filasUbi, [12, 6]);
  const sel = celda ? rc.ubicaciones.find((u) => u.ubicacion.id === celda.u)?.chequeos.find((c) => c.id === celda.ch) : undefined;
  const selUbi = celda ? rc.ubicaciones.find((u) => u.ubicacion.id === celda.u)?.ubicacion : undefined;

  return (
    <section className="tarjeta overflow-hidden" aria-labelledby={`rev-${rc.conceptoId}`}>
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-borde p-3 max-sm:hidden lg:p-4">
        <div className="min-w-0">
          <h3 id={`rev-${rc.conceptoId}`} className="font-semibold">{rc.nombre}</h3>
          <p className="text-xs text-tenue">
            {rc.proyecto ? <Link className="hover:underline" href={`/proyectos/${rc.proyecto.id}`}>{rc.proyecto.nombre}</Link> : t("sinVideo")}
          </p>
        </div>
        <div className="flex items-center gap-3">
          <Contadores r={rc.resumen} compacto />
          {listoYa ? <span className="rounded-md bg-emerald-800 px-2 py-0.5 text-xs font-semibold text-emerald-50">{t("listo")}</span> : null}
          <button className="boton" onClick={() => ctx.irA("conceptos", rc.conceptoId)}>{t("editar")}</button>
        </div>
      </header>
      {parte === "texto" && <Lista titulo={t("copy")} chequeos={filtrar(rc.copy)} />}
      {parte === "video" && <Lista titulo={t("video")} chequeos={filtrar(rc.video)} arreglar={arreglar} trabajando={trabajando} ctx={ctx} />}
      {aviso && <div className="px-4 pb-3"><Aviso tipo={aviso.tipo}>{aviso.texto}</Aviso></div>}

      {parte === "lugares" && rc.ubicaciones.length > 0 && filasUbi.length > 0 && (
        <div className="p-3 lg:p-4">
          <h4 className="mb-2 text-sm font-semibold max-sm:hidden">{t("porUbicacion")}</h4>
          <div className="overflow-x-auto">
            <table className="w-full border-separate sm:min-w-[36rem] border-spacing-0 text-sm max-sm:text-xs">
              <thead>
                <tr>
                  <th className="sticky left-0 bg-panel py-1.5 pr-3 text-left font-normal text-tenue">{t("chequeo")}</th>
                  {rc.ubicaciones.map((u) => (
                    <th key={u.ubicacion.id} className="px-2 py-1.5 text-center text-xs font-medium text-slate-300">
                      {cat.ubicacion(u.ubicacion.id)}<span className="block font-normal text-tenue">{u.ubicacion.formato}</span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {filas.pagina.map((f) => (
                  <tr key={f.id}>
                    <th scope="row" className="sticky left-0 border-t border-borde bg-panel py-1.5 pr-3 text-left font-normal">{fr(f.nombre.replace(/ \(categoría.*\)$/, ""))}</th>
                    {rc.ubicaciones.map((u) => {
                      const ch = u.chequeos.find((c) => c.id === f.id)!;
                      const activa = celda?.u === u.ubicacion.id && celda.ch === f.id;
                      return (
                        <td key={u.ubicacion.id} className="border-t border-borde px-2 py-1.5 text-center">
                          <button
                            onClick={() => setCelda(activa ? null : { u: u.ubicacion.id, ch: f.id })}
                            className={`rounded-md p-0.5 ${activa ? "ring-2 ring-cyan-500" : "hover:ring-1 hover:ring-slate-500"}`}
                            aria-label={t("celdaLabel", { chequeo: fr(f.nombre), ubicacion: cat.ubicacion(u.ubicacion.id), estado: nombreResultado(ch.estado), editable: ch.clave ? "si" : "no" })}
                            aria-expanded={activa}
                          >
                            <Resultado valor={ch.estado} corto />
                            {ch.clave && <span className="sr-only">{t("editable")}</span>}
                          </button>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="mt-2">{filas.botones}</div>
          <p className="mt-2 text-xs text-tenue">{t("tocaCelda")}</p>
          {sel && selUbi && (
            <Detalle key={`${celda!.u}:${celda!.ch}`} ctx={ctx} ch={sel} titulo={`${fr(sel.nombre)} · ${cat.ubicacion(selUbi.id)}`} arreglar={arreglar} trabajando={trabajando} />
          )}
        </div>
      )}
    </section>
  );
}

function Lista({ titulo, chequeos, arreglar, trabajando, ctx }: { titulo: string; chequeos: Chequeo[]; arreglar?: (c: Chequeo) => void; trabajando?: boolean; ctx?: Ctx }) {
  const t = useTranslations("anuncios.revision");
  const fr = useFraseAnuncios();
  const { pagina, botones } = usePaginado(chequeos, [ctx ? 3 : 5, 2]);
  return (
    <div className="p-3 lg:p-4">
      <h4 className="mb-2 text-sm font-semibold">{titulo}</h4>
      {chequeos.length === 0 ? (
        <p className="text-sm text-tenue">{t("nadaPendiente")}</p>
      ) : (
        <ul className="space-y-2.5">
          {pagina.map((c) => (
            <li key={c.id} className="flex gap-2.5">
              <Resultado valor={c.estado} corto />
              <div className="min-w-0 text-sm">
                <p className="font-medium">{fr(c.nombre)}</p>
                <p className="text-tenue">{fr(c.evidencia)}</p>
                {c.accion && pendiente(c) && <p className="mt-0.5 text-slate-300">→ {fr(c.accion)}</p>}
                {c.arreglo && arreglar && pendiente(c) && (
                  <button className="boton mt-1.5" disabled={trabajando} onClick={() => arreglar(c)}>
                    {c.arreglo === "preparar" ? t("prepararAnuncio") : t("pasarA", { forma: c.arreglo.slice(8) })}
                  </button>
                )}
                {c.clave && ctx && <EditorManual ctx={ctx} ch={c} compacto />}
              </div>
            </li>
          ))}
        </ul>
      )}
      <div className="mt-3">{botones}</div>
    </div>
  );
}

function Detalle({ ctx, ch, titulo, arreglar, trabajando }: { ctx: Ctx; ch: Chequeo; titulo: string; arreglar: (c: Chequeo) => void; trabajando: boolean }) {
  const t = useTranslations("anuncios.revision");
  const fr = useFraseAnuncios();
  return (
    <div className="mt-3 rounded-lg border border-cyan-900 bg-fondo p-3 text-sm">
      <div className="flex items-start justify-between gap-3">
        <p className="font-medium">{titulo}</p>
        <Resultado valor={ch.estado} />
      </div>
      <p className="mt-1 text-tenue">{fr(ch.evidencia)}</p>
      {ch.accion && pendiente(ch) && <p className="mt-1 text-slate-300">→ {fr(ch.accion)}</p>}
      {ch.fuente && (
        <a href={ch.fuente} target="_blank" rel="noreferrer noopener" className="mt-2 inline-block text-acento hover:underline">{t("fuenteOficial")}</a>
      )}
      {ch.arreglo && pendiente(ch) && (
        <div className="mt-2">
          <button className="boton" disabled={trabajando} onClick={() => arreglar(ch)}>
            {ch.arreglo === "preparar" ? t("prepararAnuncio") : t("pasarA", { forma: ch.arreglo.slice(8) })}
          </button>
        </div>
      )}
      {ch.clave && <EditorManual ctx={ctx} ch={ch} />}
    </div>
  );
}

const OPCIONES: ResultadoChequeo[] = ["pass", "fail", "unknown", "not_applicable"];

/** Lo marca la persona: estado, evidencia (qué vio, dónde) y fecha. */
function EditorManual({ ctx, ch, compacto = false }: { ctx: Ctx; ch: Chequeo; compacto?: boolean }) {
  const t = useTranslations("anuncios.revision");
  const nombreResultado = useNombreResultado();
  const clave = ch.clave!;
  const m = ctx.datos.manuales[clave];
  const guardar = (cambio: Partial<{ estado: ResultadoChequeo; evidencia: string }>) =>
    ctx.cambiar((d) => {
      const actual = d.manuales[clave] ?? { estado: "unknown" as ResultadoChequeo, evidencia: "", fecha: "" };
      const nuevo = { ...actual, ...cambio, fecha: hoy() };
      const manuales = { ...d.manuales };
      if (nuevo.estado === "unknown" && !nuevo.evidencia.trim()) delete manuales[clave];
      else manuales[clave] = nuevo;
      return { ...d, manuales };
    });
  return (
    <div className={compacto ? "mt-1.5 space-y-1.5" : "mt-3 space-y-2 border-t border-borde pt-3"}>
      <div className="inline-flex flex-wrap overflow-hidden rounded-lg border border-borde" role="radiogroup" aria-label={t("resultadoVerificacion")}>
        {OPCIONES.map((o) => (
          <button
            key={o}
            role="radio"
            aria-checked={(m?.estado ?? "unknown") === o}
            onClick={() => guardar({ estado: o })}
            className={`px-2.5 py-1 text-xs ${(m?.estado ?? "unknown") === o ? "bg-cyan-900 text-white" : "bg-fondo text-tenue hover:text-white"}`}
          >
            {nombreResultado(o)}
          </button>
        ))}
      </div>
      <input
        className="campo text-sm"
        placeholder={t("evidenciaEjemplo")}
        value={m?.evidencia ?? ""}
        maxLength={500}
        onChange={(e) => guardar({ evidencia: e.target.value })}
        aria-label={t("evidencia")}
      />
      {m?.fecha && <p className="text-xs text-tenue">{t("anotado", { fecha: m.fecha })}</p>}
    </div>
  );
}

interface Pendiente {
  clave: string;
  concepto: string;
  idea: string;
  donde: string;
  ch: Chequeo;
  orden: number;
  parte: Parte;
}

/** Todo lo pendiente de la campaña en una lista corta y ordenada: primero lo que falla, luego lo que falta saber. */
function LoQueFalta({ ctx }: { ctx: Ctx }) {
  const t = useTranslations("anuncios.revision");
  const cat = useCatalogoAnuncios();
  const fr = useFraseAnuncios();
  const items: Pendiente[] = [];
  for (const rc of ctx.revision.conceptos) {
    const add = (ch: Chequeo, parte: Parte, donde = "") => {
      if (!pendiente(ch)) return;
      // Los precios se comparan en lo del negocio, no en la plataforma: van en la lista, no en ese grupo.
      const orden = ch.estado === "fail" ? (ch.arreglo ? 0 : 1) : ch.clave && ch.id !== "precios" ? 3 : 2;
      items.push({ clave: `${rc.conceptoId}:${donde}:${ch.id}`, concepto: rc.conceptoId, idea: rc.nombre, donde, ch, orden, parte });
    };
    for (const ch of rc.copy) add(ch, "texto");
    // Sin video, todo lo demás depende de hacerlo: se muestra una sola tarea en vez de diez «sin saber».
    if (!rc.proyecto) {
      const v = rc.video.find((x) => x.id === "vinculado");
      if (v) add(v, "video");
      continue;
    }
    for (const ch of rc.video) add(ch, "video");
    for (const u of rc.ubicaciones) for (const ch of u.chequeos) add(ch, "lugares", cat.ubicacion(u.ubicacion.id));
  }
  items.sort((a, b) => a.orden - b.orden);
  // Las verificaciones manuales iguales (p. ej. «vista previa» en 4 lugares) se agrupan en una sola línea.
  const manuales = items.filter((i) => i.orden === 3);
  const resto = items.filter((i) => i.orden < 3);
  const { pagina, botones } = usePaginado(resto, [4, 2]);
  const angosta = useAngosta();
  if (!items.length) {
    return <Aviso tipo="ok">{t("nadaFalta")}</Aviso>;
  }
  const grupos = new Map<string, Pendiente[]>();
  for (const m of manuales) grupos.set(m.ch.nombre, [...(grupos.get(m.ch.nombre) ?? []), m]);
  return (
    <section className="tarjeta p-3 lg:p-4" aria-labelledby="lo-que-falta">
      <h3 id="lo-que-falta" className="font-semibold">{t("loQueFalta")}</h3>
      <ol className="mt-3 space-y-2">
        {pagina.map((i) => (
          <li key={i.clave} className="flex flex-wrap items-start gap-3 rounded-lg border border-borde bg-fondo p-3 sm:flex-nowrap">
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-slate-800 text-xs font-bold tabular-nums">{resto.indexOf(i) + 1}</span>
            <div className="min-w-0 flex-1 basis-48 text-sm">
              <p><span className="font-medium">{fr(i.ch.nombre)}</span> <span className="text-tenue">· {i.idea}{i.donde ? ` · ${i.donde}` : ""}</span></p>
              <p className="text-slate-300">{fr(i.ch.accion ?? i.ch.evidencia)}</p>
            </div>
            <Resultado valor={i.ch.estado} corto />
            <button className="boton ml-9 shrink-0 max-sm:py-1! max-sm:text-xs! sm:ml-0" onClick={() => {
              const enIdeas = ["vinculado", "cta", "distinto", "afirmaciones", "pruebas", "nunca"].includes(i.ch.id);
              ctx.irA(enIdeas ? "conceptos" : "revision", i.concepto);
              if (!enIdeas) mostrarLugar(`#revision-${i.parte}`);
            }}>
              {i.ch.id === "vinculado" ? t("hacerVideo") : ["cta", "distinto", "nunca"].includes(i.ch.id) ? t("editarIdea") : ["afirmaciones", "pruebas"].includes(i.ch.id) ? t("revisar") : t("ver")}
            </button>
          </li>
        ))}
      </ol>
      <div className="mt-2">{botones}</div>
      {grupos.size > 0 && (
        <details className="mt-3 rounded-lg border border-borde p-3" open={!angosta}>
          <summary className="cursor-pointer text-sm font-medium">{t("paraRevisar")}</summary>
          <p className="mt-0.5 text-xs text-tenue">{t("noVeCuenta")}</p>
          <ul className="mt-2 space-y-1 text-sm">
            {[...grupos.entries()].map(([nombre, xs]) => (
              <li key={nombre} className="flex items-center justify-between gap-2">
                <span>{fr(nombre)}</span>
                <span className="text-xs text-tenue tabular-nums">{t("pendientes", { n: xs.length })}</span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}
