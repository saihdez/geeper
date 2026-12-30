"use client";
/**
 * El plan del asistente: los pasos que va a hacer por la persona (src/lib/manos.ts), con su «sí» antes de empezar.
 *
 * El plan vive fuera de la conversación (y en localStorage): sigue al cambiar de página y al recargar. `useAvancePlan`
 * (montado una vez, en el panel del asistente) hace un paso a la vez; si un paso deja un video trabajando, espera a
 * que termine antes del siguiente («crea un video, tradúcelo y publícalo»). Lo que ya empezó sigue en «En marcha»
 * aunque la persona pare el plan.
 */
import { pasarVoz } from "./voz-relevo";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useSyncExternalStore } from "react";
import type { Paso, ResultadoMano } from "@/lib/manos";
import { pedir, postJson } from "./comun";

export interface PasoPlan extends Paso {
  estado: "pendiente" | "haciendo" | "esperando" | "hecho" | "error";
  resultado?: ResultadoMano;
  error?: string;
  /** Desde cuándo espera (para no confundir fallos viejos del mismo video con los de este paso). */
  desde?: number;
}

export interface Plan {
  id: string;
  pasos: PasoPlan[];
  /** El video con el que trabajan los pasos: el abierto al pedirlo o el que dejó un paso anterior. */
  proyecto: string | null;
  estado: "propuesto" | "corriendo" | "hecho" | "error" | "cancelado";
}

const CLAVE = "geeper:asistente:plan";
const CLAVE_SHADY = "geeper:shady:pedido";
export const EVENTO_SHADY_PEDIR = "geeper:shady:pedir";
const oyentes = new Set<() => void>();
let actual: Plan | null = null;
let leido = false;

function leer(): Plan | null {
  if (!leido && typeof window !== "undefined") {
    leido = true;
    try {
      const p = JSON.parse(localStorage.getItem(CLAVE) ?? "null") as Plan | null;
      // Un paso que se cortó a medias (se recargó la página mientras se pedía) no se repite solo: pudo haberse hecho.
      if (p?.estado === "corriendo") p.pasos = p.pasos.map((x) => (x.estado === "haciendo" ? { ...x, estado: "error", error: "cortado" } : x));
      if (p?.pasos.some((x) => x.error === "cortado")) p.estado = "error";
      actual = p;
    } catch { /* sin almacenamiento */ }
  }
  return actual;
}

export function guardarPlan(p: Plan | null) {
  actual = p;
  try {
    if (p) localStorage.setItem(CLAVE, JSON.stringify(p));
    else localStorage.removeItem(CLAVE);
  } catch { /* sin almacenamiento */ }
  oyentes.forEach((f) => f());
}

const suscribir = (f: () => void) => { oyentes.add(f); return () => oyentes.delete(f); };

export function usePlan(): Plan | null {
  return useSyncExternalStore(suscribir, leer, () => null);
}

export function proponerPlan(pasos: Paso[], proyecto: string | null): string {
  const id = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  guardarPlan({ id, pasos: pasos.map((p) => ({ ...p, estado: "pendiente" })), proyecto, estado: "propuesto" });
  return id;
}

/** El plan que espera un «sí» (para quien lo aprueba hablando). */
export const planPropuesto = (): Plan | null => { const p = leer(); return p?.estado === "propuesto" ? p : null; };

/**
 * El «sí» dicho en voz alta. Empieza sólo si no falta ningún dato y ningún paso pide un permiso aparte ni publica: ésos
 * se aprueban en la pantalla, viendo qué va a pasar. Devuelve si empezó.
 */
export function aprobarHablando(id: string, proyectoAbierto: string | null): boolean {
  const p = planPropuesto();
  const proyecto = p?.proyecto ?? proyectoAbierto;
  if (!p || p.id !== id || p.pasos.some((x) => x.mano === "video.publicar" || x.aparte || x.faltan.length)) return false;
  if (!proyecto && p.pasos.some((x, i) => x.usaProyecto && !p.pasos.slice(0, i).some((y) => y.mano === "video.crear"))) return false;
  guardarPlan({ ...p, proyecto, estado: "corriendo" });
  return true;
}

export function cancelarPlan(id: string) {
  const p = planPropuesto();
  if (p?.id === id) guardarPlan({ ...p, estado: "cancelado" });
}

/** Detiene el plan que está en marcha; el paso que ya empezó puede terminar. Dice si había uno. */
export function pararPlan(): boolean {
  const p = leer();
  if (p?.estado !== "corriendo") return false;
  guardarPlan({ ...p, estado: "cancelado" });
  return true;
}

const cambiarPaso = (p: Plan, i: number, cambio: Partial<PasoPlan>): Plan => ({ ...p, pasos: p.pasos.map((x, j) => (j === i ? { ...x, ...cambio } : x)) });

/** ShadyAI se monta la primera vez que se abre su pestaña: el pedido queda guardado hasta que lo lea. */
export function pedirleAShady(texto: string) {
  try { sessionStorage.setItem(CLAVE_SHADY, texto); } catch { /* sin almacenamiento */ }
  window.dispatchEvent(new CustomEvent(EVENTO_SHADY_PEDIR, { detail: texto }));
}

/** El pedido que espera a ShadyAI, sin tomarlo (para el valor inicial de su caja). */
export function verPedidoShady(): string | null {
  try { return typeof window === "undefined" ? null : sessionStorage.getItem(CLAVE_SHADY); } catch { return null; }
}

/** Para ShadyAI: el pedido que le dejó el asistente (una vez). */
export function tomarPedidoShady(): string | null {
  try {
    const t = sessionStorage.getItem(CLAVE_SHADY);
    if (t) sessionStorage.removeItem(CLAVE_SHADY);
    return t;
  } catch {
    return null;
  }
}

/** ¿El video sigue trabajando? `fallo`: un trabajo suyo que falló desde `desde`. */
async function estadoVideo(proyecto: string, desde: number): Promise<{ ocupado: boolean; fallo?: string }> {
  const r = await pedir<{ trabajos: { estado: string; error: string | null; nombre: string; terminado: string | null; proyecto: { id: string } | null }[] }>("/api/trabajos/activos");
  const suyos = r.trabajos.filter((t) => t.proyecto?.id === proyecto);
  const fallo = suyos.find((t) => ["fallido", "interrumpido", "cancelado"].includes(t.estado) && t.terminado && new Date(t.terminado).getTime() >= desde - 5000);
  if (fallo) return { ocupado: false, fallo: `${fallo.nombre}: ${fallo.error ?? fallo.estado}` };
  return { ocupado: suyos.some((t) => t.estado === "pendiente" || t.estado === "corriendo") };
}

const espera = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Los archivos que eligió en la tarjeta (una foto, una grabación). Viven sólo en memoria: no caben en
 * localStorage, así que tras recargar la página hay que elegirlos otra vez (el servidor lo avisa).
 */
const archivosPlan = new Map<string, File>();
const claveArchivo = (plan: string, paso: number, campo: string) => `${plan}:${paso}:${campo}`;

/** Pide un paso: en JSON, o como formulario si lleva archivos. */
function pedirPaso(plan: string, i: number, paso: PasoPlan, proyecto: string | null): Promise<ResultadoMano> {
  const cuerpo = { accion: "hacer", mano: paso.mano, datos: paso.datos, proyecto };
  const conArchivo = paso.campos.filter((c) => c.tipo === "archivo" && paso.datos[c.clave]);
  if (!conArchivo.length) return postJson<ResultadoMano>("/api/asistente/manos", cuerpo);
  const fd = new FormData();
  fd.set("pedido", JSON.stringify(cuerpo));
  for (const c of conArchivo) {
    const f = archivosPlan.get(claveArchivo(plan, i, c.clave));
    if (f) fd.set(`archivo:${c.clave}`, f);
  }
  return pedir<ResultadoMano>("/api/asistente/manos", { method: "POST", body: fd });
}

/** ¿Ese plan sigue en marcha? La persona pudo pararlo o empezar otro mientras tanto. */
const sigue = (id: string) => { const p = leer(); return p?.id === id && p.estado === "corriendo"; };

function fallarPaso(id: string, i: number, error: string) {
  const p = leer();
  if (p?.id === id) guardarPlan({ ...cambiarPaso(p, i, { estado: "error", error }), estado: "error" });
}

async function esperarVideo(id: string, proyecto: string, i: number, paso: PasoPlan) {
  // Dos miradas seguidas sin trabajos: entre un trabajo y el siguiente de la cadena puede haber un instante libre.
  let libres = 0;
  while (sigue(id) && libres < 2) {
    const e: Awaited<ReturnType<typeof estadoVideo>> = await estadoVideo(proyecto, paso.desde ?? 0).catch(() => ({ ocupado: true }));
    if (e.fallo) return fallarPaso(id, i, e.fallo);
    libres = e.ocupado ? 0 : libres + 1;
    await espera(4000);
  }
  if (sigue(id)) guardarPlan(cambiarPaso(leer()!, i, { estado: "hecho" }));
}

/** Pide el paso. Publicar se revisa y se confirma antes: null si la persona no quiso o paró el plan. */
async function pedirConPermiso(p: Plan, i: number, paso: PasoPlan): Promise<ResultadoMano | null> {
  if (paso.mano !== "video.publicar") return pedirPaso(p.id, i, paso, p.proyecto);
  const revision = await postJson<{ pregunta: string; confirmacion: string }>("/api/asistente/manos", {
    accion: "revisarEnvio", datos: paso.datos, proyecto: p.proyecto,
  });
  if (!sigue(p.id)) return null;
  if (!confirm(revision.pregunta)) {
    guardarPlan({ ...p, estado: "cancelado" });
    return null;
  }
  return pedirPaso(p.id, i, { ...paso, datos: { ...paso.datos, confirmacion: revision.confirmacion } }, p.proyecto);
}

/** Lleva a la persona a donde sigue el paso, si no se hace aquí. */
function irADonde(r: ResultadoMano, ir: (ruta: string) => void, alDelegar: (a: "shady") => void) {
  if (r.delegar?.a === "shady") { pedirleAShady(r.delegar.pedido); alDelegar("shady"); }
  // Si se pidió hablando, la voz sigue en el programa.
  if (r.delegar?.a === "app") pasarVoz();
  if (r.delegar?.a === "app") ir(`/programa-chat?app=${encodeURIComponent(r.delegar.app ?? "")}&pedido=${encodeURIComponent(r.delegar.pedido)}`);
  if (r.delegar?.a === "programas") ir(`/programas?pedido=${encodeURIComponent(r.delegar.pedido)}`);
  // Dar permiso en una red social sale de Geeper: la red vuelve a «Cuentas» al terminar.
  if (r.abrir) window.location.assign(r.abrir);
}

async function hacerPaso(plan: Plan, i: number, paso: PasoPlan, seguirEn: (r: ResultadoMano) => void) {
  const p = cambiarPaso(plan, i, { estado: "haciendo" });
  guardarPlan(p);
  let r: ResultadoMano | null;
  try {
    r = await pedirConPermiso(p, i, paso);
  } catch (e) {
    return fallarPaso(p.id, i, e instanceof Error ? e.message : String(e));
  }
  if (!r) return;
  seguirEn(r);
  const ultimo = i === p.pasos.length - 1;
  const actualizado = leer();
  if (actualizado?.id !== p.id) return;
  const esperar = !!r.esperar && !!r.proyecto && !ultimo && actualizado.estado === "corriendo";
  const hecho = { ...cambiarPaso(actualizado, i, { estado: esperar ? "esperando" : "hecho", resultado: r, desde: Date.now() }), proyecto: r.proyecto ?? actualizado.proyecto };
  guardarPlan(ultimo ? { ...hecho, estado: "hecho" } : hecho);
}

/**
 * Hace avanzar el plan aprobado, un paso a la vez. Se monta una sola vez (en el panel del asistente), así sigue
 * aunque la persona cambie de página. `alDelegar` abre ShadyAI cuando un paso le pasa el pedido.
 */
export function useAvancePlan(alDelegar: (a: "shady") => void) {
  const plan = usePlan();
  const router = useRouter();
  const ocupado = useRef(false);
  const delegar = useRef(alDelegar);
  useEffect(() => { delegar.current = alDelegar; });

  useEffect(() => {
    if (!plan || plan.estado !== "corriendo" || ocupado.current) return;
    ocupado.current = true;
    void (async () => {
      try {
        const i = plan.pasos.findIndex((x) => x.estado !== "hecho");
        if (i < 0) return guardarPlan({ ...plan, estado: "hecho" });
        const paso = plan.pasos[i]!;
        if (paso.estado === "pendiente") await hacerPaso(plan, i, paso, (r) => irADonde(r, (ruta) => router.push(ruta), delegar.current));
        else if (paso.estado === "esperando" && plan.proyecto) await esperarVideo(plan.id, plan.proyecto, i, paso);
      } finally {
        ocupado.current = false;
        // Lo que cambió mientras se hacía el paso se mira de nuevo.
        const despues = leer();
        if (despues?.estado === "corriendo") guardarPlan({ ...despues });
      }
    })();
  }, [plan, router]);
}

/** La tarjeta del plan en la conversación: pasos, lo que falta completar y los botones. */
export function TarjetaPlan({ id, proyectoAbierto }: { id: string; proyectoAbierto: string | null }) {
  const t = useTranslations("asistente");
  const plan = usePlan();
  const router = useRouter();
  if (!plan || plan.id !== id) return <p className="mt-1 text-xs text-tenue">{t("planViejo")}</p>;

  // Una pregunta sin opciones (ninguna red lista, sin voces…) no se contesta aquí: al hacerlo, el servidor dice dónde se prepara.
  const sinOpciones = (p: PasoPlan, clave: string) => { const c = p.campos.find((x) => x.clave === clave); return c?.tipo === "opcion" && !c.opciones?.length; };
  const faltan = plan.pasos.some((p) => p.faltan.some((k) => !sinOpciones(p, k)));
  const sinVideo = !plan.proyecto && !proyectoAbierto && plan.pasos.some((p, i) => p.usaProyecto && !plan.pasos.slice(0, i).some((x) => x.mano === "video.crear"));

  async function cambiarDato(i: number, clave: string, valor: string) {
    const p = leer();
    if (!p || p.id !== id) return;
    const paso = p.pasos[i]!;
    const datos = { ...paso.datos, [clave]: valor };
    guardarPlan(cambiarPaso(p, i, { datos }));
    try {
      const r = await postJson<{ paso: Paso }>("/api/asistente/manos", { accion: "armar", mano: paso.mano, datos });
      const ahora = leer();
      if (ahora?.id === id) guardarPlan(cambiarPaso(ahora, i, { ...r.paso, datos }));
    } catch { /* se queda con lo escrito; al hacerlo, el servidor vuelve a revisar */ }
  }

  function hacer() {
    const p = leer();
    if (!p || p.id !== id) return;
    for (const paso of p.pasos) if (paso.mano !== "video.publicar" && paso.aparte && !confirm(paso.aparte)) return guardarPlan({ ...p, estado: "cancelado" });
    guardarPlan({ ...p, proyecto: p.proyecto ?? proyectoAbierto, estado: "corriendo" });
  }

  const icono = (e: PasoPlan["estado"]) => (e === "hecho" ? "✓" : e === "error" ? "✕" : e === "haciendo" || e === "esperando" ? "…" : "");

  function guardarSiCambio(p: PasoPlan, i: number, clave: string, texto: string) {
    const valor = texto.trim();
    if (valor !== (p.datos[clave] ?? "")) void cambiarDato(i, clave, valor);
  }

  function camposPaso(p: PasoPlan, i: number, plan: Plan) {
    return (
      plan.estado === "propuesto" && p.campos.length > 0 && (
        <div className="mt-1.5 space-y-1.5">
          {/* Sólo lo que hace falta: lo obligatorio que falta, las opciones (ya con su valor) y los archivos. */}
          {p.campos.filter((c) => !sinOpciones(p, c.clave) && (p.faltan.includes(c.clave) || c.tipo === "opcion" || c.tipo === "archivo")).map((c) => (
            <label key={c.clave} className="block text-xs">
              <span className="text-tenue">{c.etiqueta}{p.faltan.includes(c.clave) ? " *" : ""}</span>
              {c.tipo === "archivo" ? (
                <input className="mt-0.5 block w-full text-xs file:mr-2 file:rounded file:border-0 file:bg-white/10 file:px-2 file:py-1 file:text-white" type="file"
                  accept={c.acepta === "audio" ? "audio/*" : "image/*"}
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) archivosPlan.set(claveArchivo(plan.id, i, c.clave), f);
                    else archivosPlan.delete(claveArchivo(plan.id, i, c.clave));
                    void cambiarDato(i, c.clave, f?.name ?? "");
                  }} />
              ) : c.tipo === "largo" ? (
                <textarea className="campo mt-0.5 w-full py-1 text-sm" rows={2} defaultValue={p.datos[c.clave] ?? ""}
                  onBlur={(e) => guardarSiCambio(p, i, c.clave, e.target.value)} />
              ) : c.tipo === "opcion" ? (
                <select className="campo mt-0.5 w-full py-1 text-sm" value={p.datos[c.clave] ?? ""} onChange={(e) => void cambiarDato(i, c.clave, e.target.value)}>
                  <option value="">{c.requerido ? t("planElige") : t("planPorDefecto")}</option>
                  {c.opciones?.map((o) => <option key={o.valor} value={o.valor}>{o.etiqueta}</option>)}
                </select>
              ) : (
                <input className="campo mt-0.5 w-full py-1 text-sm" defaultValue={p.datos[c.clave] ?? ""}
                  type={c.tipo === "enlace" ? "url" : c.tipo === "fecha" ? "date" : c.tipo === "hora" ? "time" : "text"}
                  onChange={c.tipo === "fecha" || c.tipo === "hora" ? (e) => void cambiarDato(i, c.clave, e.target.value) : undefined}
                  onBlur={(e) => guardarSiCambio(p, i, c.clave, e.target.value)} />
              )}
            </label>
          ))}
        </div>
      )
    );
  }

  function pasosPlan(plan: Plan) {
    return (
      plan.pasos.map((p, i) => (
        <li key={i} className="rounded border border-borde bg-black/20 p-2">
          <p className="text-sm">
            <span className="mr-1 text-tenue">{i + 1}.</span>{p.resumen}
            {icono(p.estado) && <span className={`ml-1 ${p.estado === "error" ? "text-red-300" : p.estado === "hecho" ? "text-emerald-300" : "text-tenue"}`} aria-hidden="true">{icono(p.estado)}</span>}
          </p>
          <p className="mt-0.5 text-xs text-tenue">
            {p.estado === "haciendo" ? t("planHaciendo") : p.estado === "esperando" ? t("planEsperando") : p.estado === "error" ? (p.error === "cortado" ? t("planCortado") : p.error) : p.estado === "hecho" ? p.resultado?.texto : [p.tarjeta && t("usaTarjeta"), p.tarda].filter(Boolean).join(" · ")}
          </p>
          {p.estado === "hecho" && p.resultado?.href && (
            <button type="button" className="mt-1 text-xs text-sky-300 hover:underline" onClick={() => router.push(p.resultado!.href!)}>{t("planVer")}</button>
          )}
          {camposPaso(p, i, plan)}
        </li>
      ))
    );
  }

  function accionesPropuesta(plan: Plan) {
    return (
      plan.estado === "propuesto" && (
        <>
          {sinVideo && <p className="text-xs text-amber-300">{t("planSinVideo")}</p>}
          <div className="flex flex-wrap gap-1.5">
            <button type="button" className="boton boton-primario py-0.5 text-xs" disabled={faltan || sinVideo} onClick={hacer}>{plan.pasos.length > 1 ? t("planHacerTodo") : t("hacerlo")}</button>
            <button type="button" className="boton py-0.5 text-xs" onClick={() => guardarPlan({ ...plan, estado: "cancelado" })}>{t("planCancelar")}</button>
            {plan.pasos.some((p) => p.tarjeta) && <span className="self-center text-xs text-amber-300">{t("usaTarjeta")}</span>}
          </div>
          {faltan && <p className="text-xs text-tenue">{t("planFalta")}</p>}
        </>
      )
    );
  }

  return (
    <div className="mt-2 space-y-2">
      <ol className="space-y-1.5">
        {pasosPlan(plan)}
      </ol>
      {accionesPropuesta(plan)}
      {plan.estado === "corriendo" && (
        <button type="button" className="boton py-0.5 text-xs" onClick={() => { const p = leer(); if (p?.id === id) guardarPlan({ ...p, estado: "cancelado" }); }}>{t("planParar")}</button>
      )}
      {plan.estado === "hecho" && <p className="text-xs text-emerald-300">{t("planListo")}</p>}
      {plan.estado === "cancelado" && <p className="text-xs text-tenue">{t("planCancelado")}</p>}
      {plan.estado === "error" && <p className="text-xs text-red-300">{t("planError")}</p>}
    </div>
  );
}
