"use client";
/**
 * Piezas de la vista de un cambio pedido (DetalleTarea en shady.tsx): el resumen con el modelo y los tokens,
 * lo que fue haciendo, los botones para ver, probar, integrar o descartar, y «Borrar» con su confirmación.
 */
import { useLocale, useTranslations } from "next-intl";
import { useFraseServidor } from "@/i18n/textos";
import { useNombreMotor } from "@/i18n/shady";
import { presentar } from "@/servicios/shady/duenos";
import { sinLecturasDeCache } from "@/servicios/shady/tokens";
import { MODELOS_CLAUDE, type Permisos } from "@/servicios/shady/texto";
import { pedidoComprobar, type Prueba } from "@/servicios/shady/evidencia";
import type { PrTarea } from "@/servicios/shady/prs";
import { Aviso } from "./comun";
import { TextoIa } from "./media-ficha";

export interface Evento { tipo: "texto" | "herramienta" | "fin" | "error" | "aviso"; texto: string }
export interface Tarea {
  enCola?: string[];
  bloqueo?: string;
  tokens?: import("@/servicios/shady/tokens").Tokens;
  /** Lo pedido y si quedó probado (evidencia.ts); vacío si cambió archivos y no dijo cómo lo probó. */
  pruebas?: Prueba[];
  id: string; repo: string; rama: string; estado: "trabajando" | "lista" | "error" | "integrada" | "descartada"; pedido: string; eventos: number; prueba?: string;
  modelo?: string; nivel?: string; permisos?: Permisos; ayudantes?: number; ayudantesTotal?: number;
  /** La vuelta en curso: cuándo empezó y cuánto suele tardar (segundos). */
  inicio?: string; estimado?: number;
  rapido?: boolean; ultracode?: boolean;
  /** Trabajó directo en la PC (modo «Esta PC»): no hay cambios que ver ni integrar. */
  pc?: boolean;
  /** Termina un PR: se sigue y se integra desde el Tablero de mejoras (shady-pr.tsx). */
  pr?: PrTarea;
  /** Cuánto ocupa su conversación y cuánto cabe en el modelo (tokens). */
  contexto?: { usado: number; tope: number };
}

/** El resultado final repite el último texto del agente: se muestra una sola vez. */
export function sinRepetir(eventos: Evento[], i: number): boolean {
  const ev = eventos[i]!, siguiente = eventos[i + 1];
  return !(ev.tipo === "texto" && (siguiente?.tipo === "fin" || siguiente?.tipo === "error") && siguiente.texto.trim() === ev.texto.trim());
}

/** En qué punto está una tarea. Cada parte que se muestra trae la tarea (o null si no toca mostrarla). */
export function fasesTarea(tarea: Tarea | null, afinando: boolean) {
  const estado = tarea?.estado;
  const integrada = estado === "integrada" && !tarea?.pc && !tarea?.pr;
  const abierta = estado === "lista" || estado === "error" ? tarea : null;
  const trabajando = estado === "trabajando" ? tarea : null;
  const sinIntegrar = !!(abierta || trabajando);
  return {
    integrada, abierta, trabajando, sinIntegrar,
    /** Integrada o descartada: «Continuar» y «Borrar». */
    cerrada: tarea && !sinIntegrar ? tarea : null,
    /** La barra para pedirle más: mientras siga abierta, o al continuar una integrada. */
    conCompositor: tarea && !tarea.pr && !tarea.bloqueo && (sinIntegrar || (integrada && afinando)) ? tarea : null,
  };
}

const NIVELES = ["low", "medium", "high", "xhigh", "max"];

/** El nombre del modelo de una tarea como lo ve la persona (Claude, ChatGPT o uno de la lista del servicio). */
function useNombreModeloTarea(modelos: { id: string; nombre: string }[] | undefined) {
  const nombreMotor = useNombreMotor();
  const idioma = useLocale() === "en" ? "en" : "es";
  return (modelo: string | undefined): string | null => {
    if (!modelo) return null;
    if (modelo.startsWith("chatgpt:")) return modelo.slice(8);
    if ((MODELOS_CLAUDE as readonly string[]).includes(modelo)) return nombreMotor(`claude-${modelo as (typeof MODELOS_CLAUDE)[number]}`);
    return presentar(modelos?.find((m) => m.id === modelo) ?? { id: modelo, nombre: modelo }, idioma).nombre;
  };
}

function TokensTarea({ tokens, trabaja }: { tokens: Tarea["tokens"]; trabaja: boolean }) {
  const tEstado = useTranslations("shady.estado");
  if (!tokens) return <span className="text-tenue">{tEstado(trabaja ? "tokensPendientes" : "tokensSinDatos")}</span>;
  return (
    <details className="min-w-0 text-xs">
      <summary className="pastilla-sutil cursor-pointer tabular-nums">
        {tEstado(tokens.parcial ? "tokensParciales" : "tokensTotal", { n: sinLecturasDeCache(tokens) })}
      </summary>
      <p className="mt-1 text-tenue">{tEstado("tokensDetalle", { total: tokens.entrada + tokens.salida, entrada: tokens.entrada - tokens.cache, cache: tokens.cache, salida: tokens.salida })}</p>
      <p className="text-tenue">{tEstado("tokensNota")}</p>
    </details>
  );
}

/** Las pastillas de arriba: modelo, permisos, esfuerzo, tokens y si fue rápido, Ultracode o con ayudantes. */
export function ResumenTarea({ tarea, trabaja, modelos }: { tarea: Tarea; trabaja: boolean; modelos?: { id: string; nombre: string }[] }) {
  const tEstado = useTranslations("shady.estado");
  const tNivel = useTranslations("shady.contexto");
  const nombreModelo = useNombreModeloTarea(modelos)(tarea.modelo);
  const permisos = tarea.permisos ?? "edits";
  const nivel = tarea.nivel && NIVELES.includes(tarea.nivel) ? tNivel(`niveles.${tarea.nivel as "low"}`) : tNivel("nivelAuto");
  return (
    <div className="flex flex-wrap items-center gap-1 text-xs">
      {nombreModelo && <span className="pastilla-sutil">{nombreModelo}</span>}
      <span className="pastilla-sutil" title={tEstado(`permisosAyuda.${permisos}`)}>{tEstado(`permisos.${permisos}`)}</span>
      <span className="pastilla-sutil">{tEstado("esfuerzo", { nivel })}</span>
      <TokensTarea tokens={tarea.tokens} trabaja={trabaja} />
      {tarea.rapido && <span className="pastilla-sutil">{tEstado("rapido")}</span>}
      {tarea.ultracode && <span className="pastilla-sutil">Ultracode</span>}
      {!!tarea.ayudantesTotal && <span className="pastilla-sutil">{tEstado("ayudantesTotal", { n: tarea.ayudantesTotal })}</span>}
    </div>
  );
}

const COLOR_EVENTO: Partial<Record<Evento["tipo"], string>> = { herramienta: "text-tenue", error: "text-red-300", aviso: "font-medium" };

/** Lo que fue haciendo el agente, sin repetir el texto final. */
export function ListaEventos({ eventos, enPagina }: { eventos: Evento[]; enPagina: boolean }) {
  const fr = useFraseServidor();
  return (
    <ol className={`space-y-1 ${enPagina ? "flex-1 text-sm" : "max-h-96 overflow-y-auto text-xs"}`}>
      {eventos.map((ev, i) => (sinRepetir(eventos, i) &&
        <li key={i} className={`whitespace-pre-wrap [overflow-wrap:anywhere] ${COLOR_EVENTO[ev.tipo] ?? ""}`}>
          {ev.tipo === "herramienta" ? `→ ${ev.texto}` : ev.tipo === "texto" ? <TextoIa texto={ev.texto} /> : fr(ev.texto)}
        </li>
      ))}
    </ol>
  );
}

const COLOR_PRUEBA = { comprobado: "text-emerald-300", fallo: "text-red-300", sin_comprobar: "text-amber-300" } as const;

/** Lo que se pidió, una línea por cosa, y si ShadyAI vio correr la prueba después del último cambio. */
export function PruebasTarea({ pruebas, disabled, pedir }: { pruebas: Prueba[]; disabled?: boolean; pedir?: (que: { pedido: string; visible: string }) => void }) {
  const t = useTranslations("shady.pruebas");
  const falta = !pruebas.length || pruebas.some((p) => p.estado !== "comprobado");
  const comprobar = pedir && falta && (
    <button type="button" className="boton" disabled={disabled} onClick={() => pedir({ pedido: pedidoComprobar(pruebas), visible: t("pedido") })}>{t("comprobar")}</button>
  );
  if (!pruebas.length) return <div className="space-y-2"><Aviso tipo="info">{t("ninguna")}</Aviso>{comprobar}</div>;
  return (
    <section className="tarjeta space-y-2 p-3 text-sm" aria-label={t("titulo")}>
      <h3 className="font-medium">{t("titulo")}</h3>
      <ul className="space-y-2">
        {pruebas.map((p, i) => (
          <li key={i} className="[overflow-wrap:anywhere]">
            <span className={`text-xs font-medium ${COLOR_PRUEBA[p.estado]}`}>{t(p.estado)}</span>
            <p>{p.que}</p>
            <p className="text-xs text-tenue">{p.motivo && `${t(`motivo.${p.motivo}`)} `}{p.detalle}</p>
          </li>
        ))}
      </ul>
      {comprobar}
    </section>
  );
}

export type Borrando = "preguntar" | "borrando" | null;

/** «Borrar» y, al tocarlo, la pregunta de confirmación. */
export function BotonBorrar({ borrando, cambiar, borrar, sinIntegrar }: {
  borrando: Borrando; cambiar: (b: Borrando) => void; borrar: () => void; sinIntegrar: boolean;
}) {
  const t = useTranslations("shady.detalle");
  if (borrando === null) return <button type="button" className="boton" onClick={() => cambiar("preguntar")}>{t("borrar")}</button>;
  const ocupado = borrando === "borrando";
  return (
    <span className="flex flex-wrap items-center gap-2 text-xs">
      <span>{sinIntegrar ? t("borrarSinIntegrar") : t("borrarDeLista")}</span>
      <button type="button" className="boton boton-peligro" disabled={ocupado} onClick={borrar}>{ocupado ? t("borrando") : t("siBorrar")}</button>
      <button type="button" className="boton" disabled={ocupado} onClick={() => cambiar(null)}>{t("no")}</button>
    </span>
  );
}

/** Ver los cambios, probarlos, integrarlos o descartarlos (una tarea lista o con error). */
export function AccionesTarea({ tarea, sinCambios, conEjecutar, diff, verCambios, preparando, probar, accion, botonBorrar }: {
  tarea: Tarea; diff: string | null;
  /** Sólo conversó o planeó: no hay nada que ver, probar ni integrar. */
  sinCambios?: boolean;
  /** «Ejecutar» es el botón principal. */
  conEjecutar?: boolean; verCambios: () => void; preparando: boolean;
  probar: (parar?: boolean) => void; accion: (que: "integrar" | "descartar") => void; botonBorrar: React.ReactNode;
}) {
  const t = useTranslations("shady.detalle");
  const fr = useFraseServidor();
  const enRepo = !tarea.pc && !sinCambios;
  const puedeProbar = !sinCambios && !tarea.pr && !tarea.bloqueo && tarea.repo === "geeper" && !tarea.prueba;
  const puedeIntegrar = tarea.estado === "lista" && enRepo && !tarea.pr && !tarea.bloqueo;
  return (
    <>
      {tarea.bloqueo && <Aviso tipo="alerta">{fr(tarea.bloqueo)} {t("sinIntegrar", { repo: tarea.repo })}</Aviso>}
      {tarea.pr && <p className="text-xs text-tenue">{t("esDePr", { numero: tarea.pr.numero })}</p>}
      {tarea.pc && <p className="text-xs text-tenue">{t("enPc")}</p>}
      <div className="flex flex-wrap gap-2">
        {enRepo && <button type="button" className="boton" onClick={verCambios}>{t("verCambios")}</button>}
        {puedeProbar && (
          <button type="button" className="boton" disabled={preparando} onClick={() => probar()}>{preparando ? t("preparando") : t("probar")}</button>
        )}
        {puedeIntegrar && <button type="button" className={conEjecutar ? "boton" : "boton boton-primario"} onClick={() => accion("integrar")}>{t("integrar")}</button>}
        {enRepo && <button type="button" className="boton" onClick={() => accion("descartar")}>{t("descartar")}</button>}
        {botonBorrar}
      </div>
      {preparando && <p className="text-xs text-tenue">{t("armando")}</p>}
      {tarea.prueba && (
        <div className="flex flex-wrap items-center gap-2 rounded-xl bg-[rgb(var(--tinta)/.06)] p-2 text-xs">
          <span className="min-w-0 flex-1">{t("pruebaLista")}</span>
          <a className="boton boton-primario" href={tarea.prueba} target="_blank" rel="noreferrer">{t("abrirPrueba")}</a>
          <button type="button" className="boton" onClick={() => probar(true)}>{t("cerrarPrueba")}</button>
        </div>
      )}
      {diff !== null && <pre className="max-h-96 overflow-auto rounded bg-black/40 p-2 text-xs">{diff || t("sinCambios")}</pre>}
    </>
  );
}

/** Una tarea integrada o descartada: «Continuar» (si se integró) y «Borrar». */
export function CierreTarea({ integrada, afinando, enviando, mostrarContinuar, alternar, botonBorrar }: {
  integrada: boolean; afinando: boolean; enviando: boolean; mostrarContinuar: boolean; alternar: () => void; botonBorrar: React.ReactNode;
}) {
  const t = useTranslations("shady.detalle");
  return (
    <div className="flex flex-wrap items-center gap-2">
      {integrada && mostrarContinuar && (
        <button type="button" className={afinando ? "boton" : "boton boton-primario"} disabled={enviando}
          aria-expanded={afinando} onClick={alternar}>
          {afinando ? t("cancelarAjuste") : t("continuarIntegrada")}
        </button>
      )}
      {!afinando && botonBorrar}
    </div>
  );
}

/** Si Ultra se cortó por la conexión y la conversación todavía cabe en Lightning, se puede seguir con ése. */
export function puedeSeguirLightning(tarea: Tarea, eventos: Evento[], codigo: string[] | undefined) {
  if (tarea.estado !== "error" || tarea.bloqueo || tarea.modelo !== "nemotron-ultra") return false;
  if (!codigo?.includes("nemotron-lightning") || (tarea.contexto?.usado ?? 0) >= 120_000) return false;
  const ultimo = eventos.at(-1);
  return ultimo?.tipo === "error" && /conexión|transmisión|no respondió|dejó de enviar|respuesta quedó incompleta|NVIDIA tiene un problema/.test(ultimo.texto);
}

export function RetomarLightning({ disabled, retomar }: { disabled: boolean; retomar: () => void }) {
  const t = useTranslations("shady.detalle");
  return (
    <div className="flex flex-wrap items-center gap-2 text-xs text-tenue">
      <button type="button" className="boton boton-primario" disabled={disabled} onClick={retomar}>
        {t("retomarLightning")}
      </button>
      <span>{t("notaLightning")}</span>
    </div>
  );
}
