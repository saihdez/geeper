"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { useNombreMotor } from "@/i18n/shady";
import { pedir, postJson } from "./comun";
import { Aviso, Cargando } from "./comun";
import { AdjuntarArchivo } from "./shady";
import { MenuModelo, MenuPermisos } from "./shady-menus";
import { MedidorContexto, Compositor, PastillaAgentes } from "./shady";
import { ConversarPorVoz } from "./shady-voz";
import { cercaDelFinal, gruposCambio, ladoDe, pedidoMejora, MODELOS_CLAUDE, presentar } from "@/lib/shady";
import { useContextoShady } from "./shady-contexto";
import type { AdjuntoCharla } from "@/lib/shady/charla";
import type { Permisos } from "@/lib/shady/texto";
import type { Tarea } from "./shady";
import { RelojTarea } from "./shady-tiempos";

interface Evento { tipo: "texto" | "herramienta" | "fin" | "error" | "aviso"; texto: string }
interface Estado { 
  repos: string[]; nube: boolean; local: boolean; claude: boolean; codex?: boolean; 
  modelos?: { id: string; nombre: string; grupo?: string; contexto?: number }[];
  codigo?: string[]; nuevosModelos?: number; rendimiento?: Record<string, unknown> 
}

interface TareaConNuevos extends Tarea { nuevos: Evento[] }

export interface DetalleTareaProps { 
  id: string; 
  alCambiar: () => void; 
  cuentas?: React.ReactNode; 
  alContinuar: (nueva: Tarea) => void; 
}

export function DetalleTarea({ id, alCambiar, cuentas, alContinuar }: DetalleTareaProps) {
  const enPagina = cuentas !== undefined;
  const t = useTranslations("shady.detalle");
  const [eventos, setEventos] = useState<Evento[]>([]);
  const [tarea, setTarea] = useState<Tarea | null>(null);
  const [otra, setOtra] = useState("");
  const [afinando, setAfinando] = useState(false);
  const integrada = tarea?.estado === "integrada" && !tarea.pc;
  useEffect(() => {
    if (afinando) document.getElementById(`otra-${id}`)?.focus();
  }, [afinando, id]);
  const tEstado = useTranslations("shady.estado");
  const tNivel = useTranslations("shady.contexto");
  const nombreMotor = useNombreMotor();
  const [permisosOtra, setPermisosOtra] = useState<Permisos | null>(null);
  const [modeloOtra, setModeloOtra] = useState<string | null>(null);
  const [estadoMotor, setEstadoMotor] = useState<Estado | null>(null);
  useEffect(() => void pedir<Estado>("/api/shady/estado").then(setEstadoMotor, () => {}), []);
  const tCambios = useTranslations("shady.cambios");
  const idiomaTarea = useLocale() === "en" ? "en" : "es";
  const [ultracodeOtra, setUltracodeOtra] = useState<boolean | null>(null);
  const [adjunto, setAdjunto] = useState<AdjuntoCharla | null>(null);
  const [aviso, setAviso] = useState<{ tipo: "ok" | "error"; texto: string } | null>(null);
  const fallo = (m: string | null) => setAviso(m ? { tipo: "error", texto: m } : null);
  const modelo = modeloOtra ?? tarea?.modelo ?? "auto";
  const contextoOtra = useContextoShady(modelo, true, fallo, setAdjunto);
  const tAcc = useTranslations("shady.compositor.acciones");
  const [enviando, setEnviando] = useState(false);
  const alTerminarVuelta = useRef<((texto: string | null) => void) | null>(null);
  const seguirAbajo = useRef(true);
  const pendientes = useRef<{ enviar: () => Promise<Tarea>; texto: string }[]>([]);
  const [locales, setLocales] = useState<string[]>([]);
  const cuantos = useRef(0);

  useEffect(() => {
    let vivo = true;
    const espera = setInterval(async () => {
      try {
        const r = await pedir<TareaConNuevos>(`/api/shady/tareas/${id}?desde=${cuantos.current}`);
        if (!vivo) return;
        seguirAbajo.current = cuantos.current === 0 || cercaDelFinal();
        cuantos.current += r.nuevos.length;
        if (r.nuevos.length) setEventos((prev: Evento[]) => [...prev, ...r.nuevos]);
        const { nuevos: _nuevos, ...tareaActual } = r;
        if (pendientes.current.length && tareaActual.estado !== "trabajando") {
          if (tareaActual.estado === "lista") {
            const siguiente = pendientes.current.shift()!;
            setEnviando(true);
            try {
              const actual = await siguiente.enviar();
              if (vivo) setTarea(actual);
              setLocales(pendientes.current.map(p => p.texto));
              return;
            } catch (err) {
              pendientes.current.unshift(siguiente);
              setAviso({ tipo: "error", texto: String(err) });
            } finally {
              setEnviando(false);
            }
          }
          const sinEnviar = pendientes.current.splice(0).map(p => p.texto);
          setOtra(actual => [...sinEnviar, actual].join("\n"));
          setLocales([]);
        }
        if (tareaActual.estado !== "trabajando") setTarea(tareaActual);
        if (tareaActual.estado === "trabajando" && tarea?.estado !== "trabajando") {}
      } catch {
        if (vivo) setAviso({ tipo: "error", texto: "No se pudo cargar la tarea" });
      }
    }, 1500);
    return () => { vivo = false; clearInterval(espera); };
  }, [id]);

  const seguir = useCallback(async ({ pedido }: { pedido: string }) => {
    const t = await pedir<Tarea>(`/api/shady/tareas/${id}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ modo: "seguir", pedido }) });
    setTarea(t);
  }, [id]);

  const accion = useCallback(async (accion: "detener" | "integrar" | "descartar" | "borrar") => {
    if (!tarea) return;
    if (accion === "detener") { await pedir(`/api/shady/tareas/${id}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ modo: "detener" }) }); return; }
    if (accion === "integrar" && tarea.pc) { await pedir(`/api/shady/tareas/${id}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ modo: "integrar" }) }); alContinuar({ ...tarea, estado: "integrada" }); return; }
    if (accion === "integrar") { await pedir(`/api/shady/tareas/${id}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ modo: "integrar" }) }); alCambiar(); return; }
    if (accion === "descartar") { await pedir(`/api/shady/tareas/${id}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ modo: "descartar" }) }); alCambiar(); return; }
    if (accion === "borrar") { await pedir(`/api/shady/tareas/${id}`, { method: "DELETE" }); alCambiar(); return; }
  }, [id, tarea, alCambiar, alContinuar]);

  const [borrando, setBorrando] = useState<string | null>(null);
  const abierta = tarea && (tarea.estado === "lista" || tarea.estado === "error");
  const botonBorrar = borrando === null ? (
    <button type="button" className="boton" onClick={() => setBorrando(t("borrarConfirmar"))} aria-label={t("borrar")}>
      <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" /></svg>
    </button>
  ) : (
    <span className="flex items-center gap-1">
      <button type="button" className="boton boton-primario" onClick={() => { accion("borrar"); setBorrando(null); }}>{t("borrar")}</button>
      <button type="button" className="boton" onClick={() => setBorrando(null)}>{t("cancelar")}</button>
    </span>
  );

  const trabaja = tarea?.estado === "trabajando";
  const listaEventos = useCallback(() => {
    if (!tarea) return null;
    const ordenados = [...eventos].sort((a, b) => (a.tipo === "error" ? 1 : 0) - (b.tipo === "error" ? 1 : 0));
    return (
      <div className="space-y-1 overflow-y-auto" style={{ maxHeight: enPagina ? "calc(100vh - 200px)" : 360 }}>
        {ordenados.map((e, i) => (
          <div key={i} className={`text-xs ${e.tipo === "error" ? "text-rojo" : e.tipo === "aviso" ? "text-amarillo" : "text-tenue"}`}>
            {e.tipo === "texto" && <span>{e.texto}</span>}
            {e.tipo === "herramienta" && <span className="font-mono">{e.texto}</span>}
            {e.tipo === "fin" && <span className="text-verde">{e.texto}</span>}
            {e.tipo === "error" && <span className="font-mono">{e.texto}</span>}
            {e.tipo === "aviso" && <span>{e.texto}</span>}
          </div>
        ))}
      </div>
    );
  }, [eventos, enPagina, tarea]);

  useEffect(() => { if (enPagina && eventos.length && seguirAbajo.current) window.scrollTo({ top: document.documentElement.scrollHeight }); }, [enPagina, eventos.length]);

  const accionesTarea = useCallback((tarea: Tarea) => {
    if (tarea.estado === "error") return (
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className="boton boton-primario" onClick={() => void accion("integrar")}>{t("integrar")}</button>
        <button type="button" className="boton" onClick={() => void accion("descartar")}>{t("descartar")}</button>
        {botonBorrar}
      </div>
    );
    if (tarea.estado === "descartada") return (
      <p className="text-xs text-tenue">{t("yaDescartada")}</p>
    );
    if (tarea.estado === "integrada") return (
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className="boton boton-primario" onClick={() => void accion("integrar")}>{t("integrar")}</button>
        {!tarea.pc && <button type="button" className="boton" onClick={() => void accion("descartar")}>{t("descartar")}</button>}
        {botonBorrar}
      </div>
    );
    if (tarea.estado === "lista") return (
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className="boton boton-primario" onClick={() => void accion("integrar")}>{t("integrar")}</button>
        {!tarea.pc && <button type="button" className="boton" onClick={() => void accion("descartar")}>{t("descartar")}</button>}
        {botonBorrar}
      </div>
    );
    return null;
  }, [accion, botonBorrar, t]);

  const decir = useCallback(async (texto: string): Promise<string | null> => {
    if (texto.trim().length < 3) return null;
    if (!tarea) return null;
    const respuesta = new Promise<string | null>((ok) => { alTerminarVuelta.current = ok; });
    await seguir({ pedido: texto.trim() });
    return respuesta;
  }, [tarea, seguir]);

  function resumenTarea(tarea: Tarea) {
    const nombreModelo = !tarea.modelo ? null : tarea.modelo.startsWith("chatgpt:") ? tarea.modelo.slice(8)
      : (MODELOS_CLAUDE as readonly string[]).includes(tarea.modelo) ? nombreMotor(`claude-${tarea.modelo as (typeof MODELOS_CLAUDE)[number]}`)
      : presentar(estadoMotor?.modelos?.find((m) => m.id === tarea.modelo) ?? { id: tarea.modelo, nombre: tarea.modelo }, idiomaTarea).nombre;
    return (
      <div className="flex flex-wrap items-center gap-1 text-xs">
        {nombreModelo && <span className="pastilla-sutil">{nombreModelo}</span>}
        <span className="pastilla-sutil" title={tEstado(`permisosAyuda.${tarea.permisos ?? "edits"}`)}>{tEstado(`permisos.${tarea.permisos ?? "edits"}`)}</span>
        <span className="pastilla-sutil">{tEstado("esfuerzo", { nivel: tarea.nivel && ["low", "medium", "high", "xhigh", "max"].includes(tarea.nivel) ? tNivel(`niveles.${tarea.nivel as "low"}`) : tNivel("nivelAuto") })}</span>
        {tarea.tokens ? (
          <details className="min-w-0 text-xs">
            <summary className="pastilla-sutil cursor-pointer tabular-nums">
              {tEstado(tarea.tokens.parcial ? "tokensParciales" : "tokensTotal", { n: tarea.tokens.entrada + tarea.tokens.salida })}
            </summary>
            <p className="mt-1 text-tenue">{tEstado("tokensDetalle", { entrada: tarea.tokens.entrada, cache: tarea.tokens.cache, salida: tarea.tokens.salida })}</p>
            <p className="text-tenue">{tEstado("tokensNota")}</p>
          </details>
        ) : <span className="text-tenue">{tEstado(trabaja ? "tokensPendientes" : "tokensSinDatos")}</span>}
        {tarea.rapido && <span className="pastilla-sutil">{tEstado("rapido")}</span>}
        {tarea.ultracode && <span className="pastilla-sutil">Ultracode</span>}
        {!!tarea.ayudantesTotal && <span className="pastilla-sutil">{tEstado("ayudantesTotal", { n: tarea.ayudantesTotal })}</span>}
      </div>
    );
  }

  function compositorTarea(tarea: Tarea) {
    const uso = tarea?.contexto ? Math.min(1, tarea.contexto.usado / tarea.contexto.tope) : 0;
    const puedeResumir = !!tarea?.contexto && !integrada && !trabaja && !enviando && ladoDe(modelo) === "claude" && !modeloOtra;
    return (
      <Compositor
        contextoIA={contextoOtra}
        id={`otra-${id}`}
        etiqueta={t("otraVuelta")}
        texto={otra}
        cambiar={setOtra}
        enviar={() => void enviarEscrito()}
        detener={trabaja ? () => void accion("detener") : undefined}
        puedeEnviar={otra.trim().length >= 3 || !!adjunto}
        ocupado={enviando}
        enCola={locales.length ? locales : tarea.enCola}
        local={!!locales.length}
        placeholder={integrada ? t("ajuste") : trabaja ? t("durante") : t("otraPlaceholder")}
        nota={integrada ? t("notaContinuar") : undefined}
        fallo={fallo}
        mejorar={async (b: string) => (await postJson<{ texto: string }>("/api/shady/charla", { modo: "charlar", motor: "auto", mensajes: [{ rol: "persona", texto: pedidoMejora(b, "cambiar", tarea.repo) }] })).texto}
        voz={enPagina && !integrada && <ConversarPorVoz disabled={trabaja || enviando} decir={decir} />}
        acciones={[
          { comando: "adjuntar", grupo: "contexto", titulo: tAcc("adjuntar"), detalle: tAcc("adjuntarDetalle"), hacer: () => document.querySelector<HTMLInputElement>('.compositor [data-accion="adjuntar"]')?.click() },
          ...(puedeResumir ? [{ comando: "compact", grupo: "contexto" as const, titulo: tAcc("compact"), detalle: tAcc("compactDetalle"), valor: `${Math.round(uso * 100)} %`, hacer: () => void seguir({ pedido: "/compact" }) }] : []),
        ]}
        izquierda={
          <>
            <AdjuntarArchivo redondo adjunto={adjunto} cambiar={setAdjunto} fallo={fallo} />
            {!tarea.pc && <MenuPermisos valor={permisosOtra ?? tarea.permisos ?? "edits"} cambiar={setPermisosOtra} />}
            {!integrada && <MedidorContexto uso={uso} disabled={!puedeResumir} resumir={() => void seguir({ pedido: "/compact" })} />}
            <PastillaAgentes n={trabaja ? 1 + (tarea.ayudantes ?? 0) : 0} />
          </>
        }
        derecha={
          <>
            {cuentas}
            {estadoMotor && (
              <MenuModelo etiqueta={tCambios("modelo")} valor={modelo} cambiar={setModeloOtra} ajustes={contextoOtra.ajustes} repo
                ultracode={ladoDe(modelo) === "claude" ? { activo: ultracodeOtra ?? !!tarea.ultracode, cambiar: setUltracodeOtra } : undefined}
                grupos={gruposCambio(tarea.pc ? { ...estadoMotor, codex: false, codigo: [] } : estadoMotor, modelo, tCambios, nombreMotor, idiomaTarea)} />
            )}
          </>
        }
      />
    );
  }

  const enviarEscrito = useCallback(async () => {
    if (!tarea) return;
    if (otra.trim().length < 3 && !adjunto) return;
    setEnviando(true);
    try {
      const t = await pedir<Tarea>(`/api/shady/tareas/${id}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ modo: "seguir", pedido: otra.trim(), adjunto }) });
      setTarea(t);
      setOtra("");
      setAdjunto(null);
    } catch (err) {
      setAviso({ tipo: "error", texto: String(err) });
    } finally {
      setEnviando(false);
    }
  }, [id, tarea, otra, adjunto]);

  return (
    <div className={enPagina ? "flex flex-1 flex-col gap-2" : "mt-2 space-y-2"}>
      {tarea && resumenTarea(tarea)}
      {listaEventos()}
      {trabaja && tarea && (
        <div className="flex flex-wrap items-center gap-2">
          <Cargando>{t("trabajando")}</Cargando>
          <RelojTarea key={tarea.inicio} inicio={tarea.inicio} estimado={tarea.estimado} />
        </div>
      )}
      {abierta && tarea && accionesTarea(tarea)}
      {tarea && !abierta && !trabaja && (
        <div className="flex flex-wrap items-center gap-2">
          {integrada && borrando === null && (
            <button type="button" className={afinando ? "boton" : "boton boton-primario"} disabled={enviando}
              aria-expanded={afinando} onClick={() => setAfinando(!afinando)}>
              {afinando ? t("cancelarAjuste") : t("continuarIntegrada")}
            </button>
          )}
          {!afinando && botonBorrar}
        </div>
      )}
      {aviso && <Aviso tipo={aviso.tipo}>{aviso.texto}</Aviso>}
      {tarea && !tarea.bloqueo && ((tarea.estado === "error" || tarea.estado === "lista") || (integrada && afinando)) && compositorTarea(tarea)}
    </div>
  );
}
