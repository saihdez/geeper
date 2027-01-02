"use client";
import { relevoPorCuota } from "@/servicios/shady/continuar-cuota";
import { AtajosTarea } from "./shady-atajos";
import { atajosDe, type Atajo } from "@/servicios/shady/atajos";
/** Una tarea de código de ShadyAI: lo que va haciendo, la barra para pedirle más y cómo se cierra. */
import { useContextoShady } from "./shady-contexto";
import { AccionesTarea, BotonBorrar, CierreTarea, fasesTarea, ListaEventos, PruebasTarea, puedeSeguirLightning, ResumenTarea, RetomarLightning, type Borrando, type Evento, type Tarea } from "./shady-detalle";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useLocale, useTranslations } from "next-intl";
import { RelojTarea } from "./shady-tiempos";
import { useNombreMotor } from "@/i18n/shady";
import { Aviso, Cargando, pedir, postJson } from "./comun";
import { MenuModelo, MenuPermisos, modelosApagados } from "./shady-menus";
import type { PrTarea } from "@/servicios/shady/prs";
import { nombreDeProducto } from "@/lib/productos";
import { VistaPr } from "./shady-pr";
import { useProductos } from "./use-productos";
import { ConversarPorVoz } from "./shady-voz";
import { gruposCambio, useEsperaModelo, type Estado } from "./shady-motor";
import { pedidoMejora } from "@/servicios/shady/mejorar";
import { ladoDe, type Permisos } from "@/servicios/shady/texto";
import { mensajeConAdjunto, type AdjuntoCharla } from "@/servicios/shady/charla";
import { AdjuntarArchivo, Compositor, MedidorContexto, PastillaAgentes, SOLO_ICONO } from "./shady-compositor";

/** Lo que va en el pedido de un cambio: con un archivo, su contenido va a la IA y en pantalla queda lo escrito. */
export const pedidoConArchivo = (texto: string, a: AdjuntoCharla | null) => (a ? { pedido: mensajeConAdjunto(texto, a), visible: texto.trim() } : { pedido: texto.trim() });

/** ¿La página está casi al final? (para seguir bajando sola con lo nuevo sin mover a quien está leyendo arriba) */
export const cercaDelFinal = (caja?: Element | null) => {
  const c = caja ?? document.documentElement;
  return c.clientHeight + c.scrollTop >= c.scrollHeight - 240;
};

/** Lo último que contó la IA, sin el «Terminado.» de cierre. */
const loUltimoQueConto = (eventos: Evento[]) => eventos.findLast((e) => e.tipo === "texto" || (e.tipo === "fin" && e.texto !== "Terminado."))?.texto;

/** El plan que dejó una tarea terminada, para ejecutarlo en Geeper (un PR no deja plan). */
function planDe(tarea: Tarea | null, eventos: Evento[]) {
  if (tarea?.pr || (tarea?.estado !== "lista" && tarea?.estado !== "integrada")) return undefined;
  return loUltimoQueConto(eventos);
}

const SIN_MIRAR: { vacio: boolean; atajos: Atajo[] } = { vacio: false, atajos: [] };

/** De una tarea terminada se sabe de entrada si cambió algo (un plan se ejecuta, no se integra) y si tomó atajos. */
function useCambios(tarea: Tarea | null, { id, vuelta }: { id: string; vuelta: number }) {
  const [cambios, setCambios] = useState<{ vacio: boolean; atajos: Atajo[] }>(SIN_MIRAR);
  const mirar = !tarea?.pr && !tarea?.pc && tarea?.estado === "lista";
  useEffect(() => {
    if (!mirar) return;
    let vivo = true;
    void pedir<{ diff: string }>(`/api/shady/tareas/${id}/diff`).then((r) => { if (vivo) setCambios({ vacio: !r.diff.trim(), atajos: atajosDe(r.diff) }); }, () => undefined);
    return () => { vivo = false; };
  }, [mirar, id, vuelta]);
  return mirar ? cambios : SIN_MIRAR;
}

/** Como en el chat: al abrirla y con lo nuevo, se ve el final (salvo que la persona esté leyendo arriba). */
function useVerElFinal(raiz: React.RefObject<HTMLDivElement | null>, { enPagina, enPanel, activo, n, seguirAbajo }: { enPagina: boolean; enPanel: boolean; activo: boolean; n: number; seguirAbajo: React.RefObject<boolean> }) {
  useEffect(() => {
    if (!activo || !n || !seguirAbajo.current) return;
    const caja = enPagina ? document.documentElement : enPanel ? raiz.current?.parentElement : null;
    caja?.scrollTo({ top: caja.scrollHeight });
  }, [raiz, enPagina, enPanel, activo, n, seguirAbajo]);
}

/** Un PR abierto desde su tarea, con el nombre que la persona le da a ese repo. */
function PrDeTarea({ pr, id, volver }: { pr: PrTarea; id: string; volver: () => void }) {
  const { productos } = useProductos();
  return <VistaPr elemento={{ ...pr, nombre: nombreDeProducto(pr.producto, productos ?? undefined) }} tareaInicial={id} volver={volver} />;
}

/**
 * Un cambio pedido: su estado, todo lo que hizo, integrar, probar o descartar, y la misma barra del chat para pedirle
 * más. `cuentas`: en la página de ShadyAI ocupa todo el alto, como una conversación; sin él, va dentro del panel flotante.
 * `lugarBarra`: en el panel, dónde se dibuja la barra para que quede fija abajo. `ejecutar`: hace en Geeper el plan que dejó.
 */
export function DetalleTarea({ lugarBarra, ejecutar, id, alCambiar, cuentas, alContinuar, estadoMotor, irTablero }: { lugarBarra?: HTMLElement | null; ejecutar?: { con: string; disabled: boolean; hacer: (plan: string) => void }; irTablero?: () => void; estadoMotor: Estado | null; alContinuar: (nueva: Tarea) => void; id: string; alCambiar: () => void; cuentas?: React.ReactNode }) {
  const enPagina = cuentas !== undefined;
  const enPanel = lugarBarra !== undefined;
  const amplio = enPagina || enPanel;
  /** En el panel se desplaza la caja que la contiene; en la página, la ventana. */
  const raiz = useRef<HTMLDivElement>(null);
  const t = useTranslations("shady.detalle");
  const [eventos, setEventos] = useState<Evento[]>([]);
  const [tarea, setTarea] = useState<Tarea | null>(null);
  const [diff, setDiff] = useState<string | null>(null);
  const [otra, setOtra] = useState("");
  const [afinando, setAfinando] = useState(false);
  const { integrada, abierta, trabajando, sinIntegrar, cerrada, conCompositor } = fasesTarea(tarea, afinando);
  const trabaja = !!trabajando;
  useEffect(() => {
    if (afinando) document.getElementById(`otra-${id}`)?.focus();
  }, [afinando, id]);
  const nombreMotor = useNombreMotor();
  const [permisosOtra, setPermisosOtra] = useState<Permisos | null>(null);
  // Para terminar la tarea con otro modelo (Claude o ChatGPT): la vuelta siguiente retoma lo hecho.
  const [modeloOtra, setModeloOtra] = useState<string | null>(null);
  const tCambios = useTranslations("shady.cambios");
  const idiomaTarea = useLocale() === "en" ? "en" : "es";
  const [ultracodeOtra, setUltracodeOtra] = useState<boolean | null>(null);
  const [adjunto, setAdjunto] = useState<AdjuntoCharla | null>(null);
  const [aviso, setAviso] = useState<{ tipo: "ok" | "error"; texto: string } | null>(null);
  const fallo = (m: string | null) => setAviso(m ? { tipo: "error", texto: m } : null);
  const modelo = modeloOtra ?? tarea?.modelo ?? "auto";
  const { esperarModelo, espera: esperaModelo } = useEsperaModelo(estadoMotor, modelo);
  const contextoOtra = useContextoShady(modelo, true, fallo, setAdjunto);
  const tAcc = useTranslations("shady.compositor.acciones");
  const [enviando, setEnviando] = useState(false);
  /** Quien conversa por voz espera aquí a que termine la vuelta para oír la respuesta. */
  const alTerminarVuelta = useRef<((texto: string | null) => void) | null>(null);
  const seguirAbajo = useRef(true);
  // El servicio anterior sigue activo hasta que terminen todas sus tareas.
  const pendientes = useRef<{ enviar: () => Promise<Tarea>; texto: string }[]>([]);
  const [locales, setLocales] = useState<string[]>([]);
  const cuantos = useRef(0);
  /** Sube con cada «Seguir» para volver a mirar mientras trabaja. */
  const [vuelta, setVuelta] = useState(0);

  useEffect(() => {
    let vivo = true;
    let espera: ReturnType<typeof setTimeout>;
    const traer = async () => {
      try {
        const r = await pedir<Tarea & { nuevos: Evento[] }>(`/api/shady/tareas/${id}?desde=${cuantos.current}`);
        if (!vivo) return;
        seguirAbajo.current = cuantos.current === 0 || cercaDelFinal(enPanel ? raiz.current?.parentElement : null);
        cuantos.current += r.nuevos.length;
        if (r.nuevos.length) setEventos((e) => [...e, ...r.nuevos]);
        if (pendientes.current.length && r.estado !== "trabajando") {
          if (r.estado === "lista") {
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
              setVuelta(v => v + 1);
            }
          }
          const sinEnviar = pendientes.current.splice(0).map(p => p.texto);
          setOtra(actual => [...sinEnviar, actual].join("\n"));
          setLocales([]);
        }
        if (r.estado !== "trabajando") {
          alTerminarVuelta.current?.(r.estado === "lista" ? loUltimoQueConto(r.nuevos) ?? null : null);
          alTerminarVuelta.current = null;
        }
        setTarea(r);
        if (r.estado === "trabajando") espera = setTimeout(() => void traer(), 2000);
        else alCambiar();
      } catch {
        if (vivo) espera = setTimeout(() => void traer(), 5000);
      }
    };
    void traer();
    return () => {
      vivo = false;
      clearTimeout(espera);
    };
  }, [id, alCambiar, vuelta, enPanel]);

  const esPr = !!tarea?.pr;
  const cambios = useCambios(tarea, { id, vuelta });
  const sinCambios = enPanel && cambios.vacio;
  const plan = ejecutar && planDe(tarea, eventos);
  useVerElFinal(raiz, { enPagina, enPanel, activo: !esPr, n: eventos.length, seguirAbajo });

  /** Con algo escrito o enviándose, los botones que mandan otro pedido esperan. */
  const barraOcupada = enviando || !!adjunto || !!otra.trim();

  async function accion(que: "integrar" | "descartar" | "detener") {
    setAviso(null);
    try {
      const r = await postJson<{ mensaje?: string; estado?: Tarea["estado"] }>(`/api/shady/tareas/${id}/${que}`, {});
      setAviso({ tipo: "ok", texto: r.mensaje ?? (que === "descartar" ? t("descartadaAviso") : t("detenida")) });
      if (que === "detener") {
        pendientes.current = [];
        setLocales([]);
      }
      alCambiar();
      const nuevo = r.estado ?? (que === "integrar" ? "integrada" : que === "descartar" ? "descartada" : undefined);
      setTarea((t) => (t && nuevo ? { ...t, estado: nuevo, prueba: undefined } : t));
      // Si la IA está juntando las dos versiones, se vuelve a mirar cómo avanza.
      if (nuevo === "trabajando") setVuelta((v) => v + 1);
    } catch (e) {
      setAviso({ tipo: "error", texto: e instanceof Error ? e.message : String(e) });
    }
  }

  const [borrando, setBorrando] = useState<Borrando>(null);
  const [borrada, setBorrada] = useState(false);
  async function borrar() {
    setBorrando("borrando");
    try {
      await postJson(`/api/shady/tareas/${id}/borrar`, {});
      setBorrada(true);
      alCambiar();
    } catch (e) {
      setBorrando(null);
      setAviso({ tipo: "error", texto: e instanceof Error ? e.message : String(e) });
    }
  }

  const [preparando, setPreparando] = useState(false);
  async function probar(parar = false) {
    setAviso(null);
    if (!parar) setPreparando(true);
    try {
      const r = await postJson<{ url?: string }>(`/api/shady/tareas/${id}/${parar ? "parar-prueba" : "probar"}`, {});
      setTarea((t) => (t ? { ...t, prueba: parar ? undefined : r.url } : t));
    } catch (e) {
      setAviso({ tipo: "error", texto: e instanceof Error ? e.message : String(e) });
    } finally {
      setPreparando(false);
    }
  }

  async function seguir(que: { pedido: string; visible?: string }, alternativo?: "nemotron-lightning" | "opus" | "chatgpt:gpt-6.3-astra"): Promise<boolean> {
    const destino = alternativo ?? modeloOtra;
    setAviso(null);
    setEnviando(true);
    try {
      if (!alternativo && !(await esperarModelo())) return false;
      const enviar = () => postJson<Tarea>(tarea?.pc ? "/api/shady/pc/tareas" : "/api/shady/tareas", {
        modo: "cambiar", ...contextoOtra.datos, repo: tarea?.repo ?? "geeper", ...que, tarea: id,
        ...(integrada ? { continuarIntegrada: true } : {}),
        ...(permisosOtra && !tarea?.pc ? { permisos: permisosOtra } : {}),
        ...(ultracodeOtra !== null ? { ultracode: ultracodeOtra } : {}),
        ...(destino && destino !== tarea?.modelo ? { modelo: destino, cambiarModelo: true } : {}),
      });
      try {
        const actual = await enviar();
        if (integrada) {
          alContinuar(actual);
          alCambiar();
          return true;
        }
        setTarea(actual);
      } catch (err) {
        if (integrada && err instanceof Error && err.message.startsWith("Esa tarea ya terminó")) throw new Error(t("actualizarServicio"));
        if (!(err instanceof Error) || err.message !== "Esa tarea todavía está trabajando." || pendientes.current.length >= 10) throw err;
        pendientes.current.push({ enviar, texto: que.visible || que.pedido });
        setLocales(pendientes.current.map(p => p.texto));
      }
      setModeloOtra(null);
      setUltracodeOtra(null);
      contextoOtra.limpiar();
      setVuelta((v) => v + 1);
      return true;
    } catch (err) {
      fallo(err instanceof Error ? err.message : String(err));
      return false;
    } finally {
      setEnviando(false);
    }
  }
  async function enviarEscrito() {
    if (!(await seguir(pedidoConArchivo(otra, adjunto)))) return;
    setOtra(actual => actual === otra ? "" : actual);
    setAdjunto(actual => actual === adjunto ? null : actual);
  }
  /** Conversar por voz: manda lo dicho y, cuando termina, devuelve lo último que contó (para leerlo). */
  async function decir(dicho: string): Promise<string | null> {
    if (dicho.trim().length < 3) return null;
    const respuesta = new Promise<string | null>((ok) => { alTerminarVuelta.current = ok; });
    return (await seguir({ pedido: dicho.trim() })) ? respuesta : null;
  }

  // Un PR se decide aquí mismo, con los mismos botones que en el tablero.
  if (tarea?.pr && irTablero) return <PrDeTarea pr={tarea.pr} id={id} volver={irTablero} />;
  if (borrada) return <p className="mt-2 text-xs text-tenue">{t("borrada")}</p>;
  const botonBorrar = <BotonBorrar borrando={borrando} cambiar={setBorrando} borrar={() => void borrar()} sinIntegrar={sinIntegrar} />;
  const verCambios = () => void pedir<{ diff: string }>(`/api/shady/tareas/${id}/diff`).then((r) => setDiff(r.diff));

  /** La acción propia del «/» de la barra: si se puede, resumir la conversación. */
  function accionesCompositor(uso: number, puedeResumir: boolean) {
    if (!puedeResumir) return [];
    return [{ comando: "compact", grupo: "contexto" as const, titulo: tAcc("compact"), detalle: tAcc("compactDetalle"), valor: `${Math.round(uso * 100)} %`, hacer: () => void seguir({ pedido: "/compact" }) }];
  }

  function izquierdaCompositor(tarea: Tarea, uso: number, puedeResumir: boolean) {
    return (
      <>
        <AdjuntarArchivo redondo adjunto={adjunto} cambiar={setAdjunto} fallo={fallo} />
        {!tarea.pc && <span className={enPanel ? SOLO_ICONO : undefined}><MenuPermisos valor={permisosOtra ?? tarea.permisos ?? "edits"} cambiar={setPermisosOtra} /></span>}
        {!integrada && <MedidorContexto uso={uso} disabled={!puedeResumir} resumir={() => void seguir({ pedido: "/compact" })} />}
        {!enPanel && <PastillaAgentes n={trabaja ? 1 + (tarea.ayudantes ?? 0) : 0} />}
      </>
    );
  }

  function derechaCompositor(tarea: Tarea) {
    const ultracode = ladoDe(modelo) === "claude" ? { activo: ultracodeOtra ?? !!tarea.ultracode, cambiar: setUltracodeOtra } : undefined;
    return (
      <>
        {cuentas}
        {estadoMotor && (
          <MenuModelo etiqueta={tCambios("modelo")} valor={modelo} cambiar={setModeloOtra} ajustes={contextoOtra.ajustes} repo ultracode={ultracode}
            grupos={gruposCambio(tarea.pc ? { ...estadoMotor, codex: false, codigo: [] } : estadoMotor, tCambios, nombreMotor, idiomaTarea)} />
        )}
      </>
    );
  }

  /** El texto de ayuda de la barra según si la tarea ya se integró o sigue trabajando. */
  function placeholderCompositor() {
    if (integrada) return t("ajuste");
    return trabaja ? t("durante") : t("otraPlaceholder");
  }

  function compositorTarea(tarea: Tarea) {
    const uso = tarea.contexto ? Math.min(1, tarea.contexto.usado / tarea.contexto.tope) : 0;
    // Claude Code resume al pedírselo; Codex (ChatGPT y los gratis) lo hace solo cuando se llena.
    const puedeResumir = !!tarea.contexto && !integrada && !trabaja && !enviando && ladoDe(modelo) === "claude" && !modeloOtra;
    return (
      <Compositor
        enPanel={enPanel}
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
        placeholder={placeholderCompositor()}
        nota={integrada ? t("notaContinuar") : undefined}
        fallo={fallo}
        mejorar={async (b) => (await postJson<{ texto: string }>("/api/shady/charla", { modo: "charlar", evitar: modelosApagados(), motor: "auto", mensajes: [{ rol: "persona", texto: pedidoMejora(b, "cambiar", tarea.repo) }] })).texto}
        voz={enPagina && !integrada && <ConversarPorVoz disabled={trabaja || enviando} decir={decir} />}
        acciones={accionesCompositor(uso, puedeResumir)}
        izquierda={izquierdaCompositor(tarea, uso, puedeResumir)}
        derecha={derechaCompositor(tarea)}
      />
    );
  }

  /** En el panel, la barra va fija abajo (`lugarBarra`). */
  function barra(tarea: Tarea) {
    if (!enPanel) return compositorTarea(tarea);
    return lugarBarra && createPortal(compositorTarea(tarea), lugarBarra);
  }

  /** Cuánto lleva trabajando o, si se cortó, cómo retomarla. */
  function avance() {
    const relevo = relevoPorCuota(tarea, eventos.at(-1));
    return (
      <>
        {trabajando && (
          <div className="flex flex-wrap items-center gap-2">
            <Cargando>{t("trabajando")}</Cargando>
            <RelojTarea key={trabajando.inicio} inicio={trabajando.inicio} estimado={trabajando.estimado} />
          </div>
        )}
        {relevo && (
          <button type="button" className="boton boton-primario" disabled={barraOcupada}
            onClick={() => void seguir({ pedido: t("retomarPedido") }, relevo.modelo)}>
            {t("continuarCon", { modelo: relevo.nombre })}
          </button>
        )}
        {tarea && puedeSeguirLightning(tarea, eventos, estadoMotor?.codigo) && (
          <RetomarLightning disabled={barraOcupada} retomar={() => void seguir({ pedido: t("retomarPedido") }, "nemotron-lightning")} />
        )}
      </>
    );
  }

  /** Qué hacer con lo que dejó: ejecutar el plan, integrar, probar, descartar o seguir. */
  function cierre() {
    return (
      <>
        {plan && ejecutar && (
          <div className="space-y-1">
            <button type="button" className="boton boton-primario w-full" disabled={ejecutar.disabled} onClick={() => ejecutar.hacer(plan)}>{t("ejecutar")}</button>
            <p className="text-xs text-tenue">{t("ejecutarAyuda", { modelo: ejecutar.con })}</p>
          </div>
        )}
        {abierta && <AccionesTarea tarea={abierta} sinCambios={sinCambios} conEjecutar={!!plan} diff={diff} verCambios={verCambios} preparando={preparando}
          probar={(parar) => void probar(parar)} accion={(que) => void accion(que)} botonBorrar={botonBorrar} />}
        {cerrada && <CierreTarea integrada={integrada} afinando={afinando} enviando={enviando} mostrarContinuar={borrando === null}
          alternar={() => setAfinando(!afinando)} botonBorrar={botonBorrar} />}
      </>
    );
  }

  return (
    <div ref={raiz} className={amplio ? "flex flex-1 flex-col gap-2" : "mt-2 space-y-2"}>
      {tarea && !enPanel && <ResumenTarea tarea={tarea} trabaja={trabaja} modelos={estadoMotor?.modelos} />}
      <ListaEventos eventos={eventos} enPagina={amplio} />
      {tarea?.pruebas && !trabaja && <PruebasTarea pruebas={tarea.pruebas} disabled={barraOcupada} pedir={(que) => void seguir(que)} />}
      <AtajosTarea atajos={cambios.atajos} disabled={barraOcupada} pedir={(que) => void seguir(que)} />
      {esperaModelo}
      {avance()}
      {cierre()}
      {aviso && <Aviso tipo={aviso.tipo}>{aviso.texto}</Aviso>}
      {conCompositor && barra(conCompositor)}
    </div>
  );
}
