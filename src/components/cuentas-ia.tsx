"use client";
/**
 * Conectar las cuentas de Claude y de ChatGPT para usar los modelos de la suscripción. Abre la página de
 * cada servicio para entrar; Geeper no ve la contraseña ni la cuenta.
 */
import { useTranslations } from "next-intl";
import { useFraseServidor } from "@/i18n/textos";
import { useCallback, useEffect, useState } from "react";
import { idiomaFormato } from "@/lib/formato";
import { limitesAgotados, usoTotal } from "@/lib/uso-total";
import { pedir, postJson } from "./comun";
import { PasosClaveNvidia, useClaveNemotron } from "./clave-nemotron";
import { componiendo } from "@/lib/teclado";
import { UsoModelos, useUsoModelos } from "./uso-modelos";

interface UnaCuenta { id: string; nombre: string | null; terminal: boolean; sesion: boolean; correo: string | null }
interface EstadoCuenta {
  instalado: boolean; sesion: boolean; cuentas: UnaCuenta[]; usar: string; saltar: boolean; sinTerminal: boolean;
  entrando?: { url: string | null; pideCodigo: boolean; error?: string };
  instalando?: { pct: number; error?: string };
}
type Cuentas = Record<"claude" | "chatgpt", EstadoCuenta>;
const NOMBRE = { claude: "Claude", chatgpt: "ChatGPT" } as const;

/** Botón «Cuentas» con su panel desplegable (ShadyAI). */
/** `sutil`: un dato discreto junto a los modelos, abajo de la barra para escribir (el panel abre hacia arriba). */
export function CuentasIa({ alConectar, sutil }: { alConectar?: () => void; sutil?: boolean }) {
  const t = useTranslations("ajustes.cuentasIa");
  const [abierta, setAbierta] = useState(false);
  const [conectadas, setConectadas] = useState<{ n: number; total: number } | null>(null);
  return (
    <div className="relative">
      <button type="button" data-accion="cuentas" className={sutil ? "pastilla-sutil" : "boton px-3 py-1.5 text-sm"} aria-expanded={abierta} onClick={() => setAbierta((a) => !a)}>
        {conectadas !== null ? t("cuentasDe", conectadas) : t("cuentas")}
      </button>
      {/* En el teléfono va fijo sobre la pantalla: pegado al botón se salía por la izquierda. */}
      <div className={`${abierta ? "" : "hidden "}tarjeta absolute right-0 ${sutil ? "bottom-full mb-2" : "top-full mt-2"} z-30 max-h-[min(44rem,calc(100dvh-10rem))] w-96 overflow-y-auto overscroll-y-contain p-3 text-sm shadow-xl max-sm:fixed max-sm:inset-x-4 max-sm:top-auto max-sm:bottom-4 max-sm:z-50 max-sm:mb-0 max-sm:mt-0 max-sm:max-h-[calc(100dvh-6rem)] max-sm:w-auto`}>
        <span className="float-right ml-2 sm:hidden"><button type="button" className="boton px-3 py-1 text-xs" onClick={() => setAbierta(false)}>{t("cerrar")}</button></span>
        <PanelCuentas alConectar={alConectar} alContar={setConectadas} conUso={abierta} />
      </div>
    </div>
  );
}

/** Claude, ChatGPT y Nemotron: conectar, y cuánto queda de cada plan. */
export function PanelCuentas({ alConectar, alContar, conUso = true }: { alConectar?: () => void; alContar?: (c: { n: number; total: number }) => void; conUso?: boolean }) {
  const t = useTranslations("ajustes.cuentasIa");
  const fr = useFraseServidor();
  const [cuentas, setCuentas] = useState<Cuentas | null>(null);
  const [codigo, setCodigo] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [esperando, setEsperando] = useState<"claude" | "chatgpt" | null>(null);
  const [servicio, setServicio] = useState<"claude" | "chatgpt" | "nemotron" | "pc">("claude");
  const usoModelos = useUsoModelos(conUso);

  const cargar = useCallback(() => pedir<Cuentas>("/api/cuentas-ia").then(setCuentas, () => {}), []);
  useEffect(() => void cargar(), [cargar]);
  const enCurso = cuentas && (["claude", "chatgpt"] as const).find((c) => (cuentas[c].entrando && !cuentas[c].entrando?.error) || (cuentas[c].instalando && !cuentas[c].instalando?.error));

  // Mientras se inicia sesión, mira cada 2 s si ya entró.
  useEffect(() => {
    if (!enCurso) return;
    const reloj = setInterval(() => {
      void pedir<Cuentas>("/api/cuentas-ia").then((c) => {
        setCuentas(c);
        if (c[enCurso].sesion && !c[enCurso].entrando) alConectar?.();
      }, () => {});
    }, 2000);
    return () => clearInterval(reloj);
  }, [enCurso, alConectar]);

  async function entrar(c: "claude" | "chatgpt", id?: string) {
    setError(null);
    setEsperando(c);
    try {
      const r = await postJson<{ url: string | null }>("/api/cuentas-ia", { accion: "entrar", cuenta: c, ...(id ? { id } : {}) });
      if (!r.url) setError(t("sinPagina", { nombre: NOMBRE[c] }));
      await cargar();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setEsperando(null);
    }
  }
  async function instalar(c: "claude" | "chatgpt") {
    setError(null);
    try {
      await postJson("/api/cuentas-ia", { accion: "instalar", cuenta: c });
      await cargar();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }
  async function accion(c: "claude" | "chatgpt", a: "codigo" | "cancelar") {
    setError(null);
    try {
      await postJson("/api/cuentas-ia", a === "codigo" ? { accion: a, cuenta: c, codigo } : { accion: a, cuenta: c });
      setCodigo("");
      await cargar();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }

  const nemotron = useClaveNemotron(alConectar);
  const hayUso = conUso && !!cuentas && (cuentas.claude.sesion || cuentas.chatgpt.sesion);
  // Al agregar o quitar una cuenta se vuelve a pedir el uso, para que la nueva no se quede «viendo».
  const claveUso = cuentas ? (["claude", "chatgpt"] as const).map((c) => cuentas[c].cuentas.filter((x) => x.sesion).map((x) => x.id).join(",")).join("|") : "";
  const uso = useUso(hayUso && !enCurso, claveUso);
  // Cada conexión cuenta: cada cuenta de Claude y de ChatGPT, y Nemotron.
  const deServicio = (c: "claude" | "chatgpt") => (cuentas?.[c].cuentas ?? []).map((x) =>
    conUso && uso?.[c]?.[x.id]?.requiereEntrada ? { ...x, sesion: false } : x);
  const conectadas = deServicio("claude").filter((x) => x.sesion).length + deServicio("chatgpt").filter((x) => x.sesion).length + (nemotron.estado?.configurada ? 1 : 0);
  const posibles = deServicio("claude").length + deServicio("chatgpt").length + 1;
  useEffect(() => { if (cuentas) alContar?.({ n: conectadas, total: posibles }); }, [cuentas, conectadas, posibles, alContar]);
  if (!cuentas) return null;

  function acceso(c: "claude" | "chatgpt", e: EstadoCuenta) {
    return (
      <div className="flex items-center justify-between gap-2 empty:hidden">
        {!e.instalado && e.instalando && !e.instalando.error ? (
          <span className="text-xs tabular-nums text-tenue">{t("instalando", { pct: e.instalando.pct })}</span>
        ) : !e.instalado ? (
          <button type="button" className="boton boton-primario px-3 py-1 text-xs" onClick={() => void instalar(c)}
            title={c === "claude" ? t("faltaClaude") : t("faltaCodex")}>
            {e.instalando?.error ? t("reintentarInstalar") : t("instalar")}
          </button>
        ) : e.entrando && !e.entrando.error ? (
          <button type="button" className="text-xs text-enlace" onClick={() => void accion(c, "cancelar")}>{t("cancelar")}</button>
        ) : !e.cuentas.length ? (
          <button type="button" className="boton boton-primario px-3 py-1 text-xs" disabled={esperando !== null} onClick={() => void entrar(c)}>
            {esperando === c ? t("abriendo") : t("conectar")}
          </button>
        ) : null}
      </div>
    );
  }

  function instrucciones(c: "claude" | "chatgpt", e: EstadoCuenta) {
    return (
      e.entrando && !e.entrando.error && (
        <div className="space-y-2">
          {e.entrando.url ? (
            <a className="boton boton-primario block px-3 py-1.5 text-center text-xs" href={e.entrando.url} target="_blank" rel="noopener noreferrer">{t("abrirPagina")}</a>
          ) : (
            <p className="text-xs text-tenue">{t("preparando")}</p>
          )}
          <p className="text-xs text-tenue">{t("entraConTuCuenta")}</p>
          {e.entrando.pideCodigo && (
            <div className="flex gap-1.5">
              <label className="sr-only" htmlFor={`codigo-${c}`}>{t("codigoDe")}</label>
              <input id={`codigo-${c}`} className="campo min-w-0 flex-1 text-base sm:text-xs" value={codigo} onChange={(ev) => setCodigo(ev.target.value)} placeholder={t("pegaCodigo")}
                onKeyDown={(ev) => { if (ev.key === "Enter" && !componiendo(ev)) { ev.preventDefault(); if (codigo.trim().length >= 4) void accion(c, "codigo"); } }} />
              <button type="button" className="boton px-2 text-xs" disabled={codigo.trim().length < 4} onClick={() => void accion(c, "codigo")}>{t("listo")}</button>
            </div>
          )}
        </div>
      )
    );
  }

  function panelServicio(c: "claude" | "chatgpt", estado: EstadoCuenta) {
    const e = { ...estado, cuentas: deServicio(c) };
    return (
      <div key={c} className="space-y-2">
        {acceso(c, e)}
        {e.instalado && !e.cuentas.length && !e.entrando && <p className="text-xs text-tenue">{t("ningunaConectada")}</p>}
        {e.instalado && (
          <ListaCuentas tipo={c} e={e} uso={hayUso ? uso?.[c] : undefined} ocupado={esperando !== null || (!!e.entrando && !e.entrando.error)}
            entrar={(id) => void entrar(c, id)} cambio={() => void cargar().then(() => alConectar?.())} fallo={setError} />
        )}
        {!e.instalado && e.instalando && !e.instalando.error && (
          <div className="h-1.5 overflow-hidden rounded bg-[rgb(var(--tinta)/.1)]" role="progressbar" aria-valuenow={e.instalando.pct} aria-valuemin={0} aria-valuemax={100}>
            <div className="h-full w-full origin-left bg-acento transition-transform duration-300 ease-out motion-reduce:transition-none" style={{ transform: `scaleX(${e.instalando.pct / 100})` }} />
          </div>
        )}
        {!e.instalado && !e.instalando && <p className="text-xs text-tenue">{c === "claude" ? t("instalarClaude") : t("instalarCodex")}</p>}
        {e.instalando?.error && <p className="text-xs text-naranja">{fr(e.instalando.error, true)}</p>}
        {e.entrando?.error && <p className="text-xs text-naranja">{fr(e.entrando.error, true)}</p>}
        {instrucciones(c, e)}
      </div>
    );
  }

  function pestanas() {
    return (
      <div role="tablist" aria-label={t("servicios")} className="grid grid-cols-4 gap-1 rounded-xl bg-[rgb(var(--tinta)/.05)] p-1">
        {(["claude", "chatgpt", "nemotron", "pc"] as const).map((s) => {
          const n = s === "pc" ? 0 : s === "nemotron" ? (nemotron.estado?.configurada ? 1 : 0) : deServicio(s).filter((x) => x.sesion).length;
          return (
            <button key={s} type="button" role="tab" id={`servicio-${s}`} aria-selected={servicio === s} aria-controls="panel-servicio" onClick={() => setServicio(s)}
              className={`flex items-center justify-center gap-1.5 rounded-lg px-2 py-1.5 text-xs max-sm:gap-1 max-sm:px-0.5 max-sm:text-[11px] ${servicio === s ? "bg-[rgb(var(--tinta)/.14)] font-medium" : "text-tenue"}`}>
              {s === "pc" ? t("estaPc") : s === "nemotron" ? t("nemotron.nombre") : NOMBRE[s]}
              {n > 0 && <span className="tabular-nums text-verde">{n}</span>}
            </button>
          );
        })}
      </div>
    );
  }

  return (
    <div className="space-y-3 text-sm">
      <p className="text-xs text-tenue">{t("intro")}</p>
      {/* Una pestaña por servicio, con cuántas cuentas tiene conectadas. */}
      {pestanas()}
      <div id="panel-servicio" role="tabpanel" aria-labelledby={`servicio-${servicio}`} className="space-y-3">
        {servicio === "pc" ? <p className="text-xs text-tenue">{t("estaPcDetalle")}</p> : servicio === "nemotron" ? <FilaNemotron n={nemotron} /> : panelServicio(servicio, cuentas[servicio])}
        <UsoModelos lugar={servicio === "nemotron" ? "nvidia" : servicio} uso={usoModelos} />
      </div>
      {error && <p className="text-xs text-naranja">{error}</p>}
      <p className="text-xs text-tenue">{t("tardan")}</p>
    </div>
  );
}

interface Limite { nombre: string; usado: number; reinicia: string | null }
interface UsoCuenta { plan: string | null; limites: Limite[]; error?: string; requiereEntrada?: boolean }
/** El uso de cada cuenta, por id. */
type Uso = Record<"claude" | "chatgpt", Record<string, UsoCuenta>>;

type UsoDeCuentas = Record<string, UsoCuenta> | undefined;
type NombresCuentas = Map<string, string>;
/** Qué cuenta se está renombrando y lo escrito. */
interface Edicion { editando: string | null; setEditando: (id: string | null) => void; nombre: string; setNombre: (n: string) => void }

/** El punto de color de cada ficha: sin sesión, sin cupo o disponible. */
function colorCuenta(c: UnaCuenta, uso: UsoDeCuentas) {
  if (!c.sesion) return "bg-naranja";
  return limitesAgotados(uso?.[c.id]?.limites ?? []).length ? "bg-red-500" : "bg-verde";
}

function FichasCuentas({ cuentas, nombres, uso, activa: idActiva, elegir }: { cuentas: UnaCuenta[]; nombres: NombresCuentas; uso: UsoDeCuentas; activa: string; elegir: (id: string) => void }) {
  const t = useTranslations("ajustes.cuentasIa");
  return (
    <div role="tablist" aria-label={t("usoPorCuenta")} className="flex flex-wrap gap-1">
      {["todas", ...cuentas.map((c) => c.id)].map((id) => {
        const c = cuentas.find((x) => x.id === id);
        const activa = idActiva === id;
        return (
          <button key={id} type="button" role="tab" aria-selected={activa} onClick={() => elegir(id)} title={c?.correo ?? undefined}
            className={`flex min-w-0 max-w-full items-center gap-1.5 rounded-full px-2.5 py-1 text-xs ${activa ? "bg-[rgb(var(--tinta)/.14)] font-medium" : "bg-[rgb(var(--tinta)/.05)] text-tenue"}`}>
            {c && <span aria-hidden className={`size-1.5 shrink-0 rounded-full ${colorCuenta(c, uso)}`} />}
            <span className="truncate">{c ? nombres.get(c.id) : t("pestanaTodas")}</span>
          </button>
        );
      })}
    </div>
  );
}

/** La cuenta elegida: su nombre, su uso y qué se puede hacer con ella. */
function DetalleCuenta({ c, nombre: titulo, uso, ocupado, entrar, enviar, edicion, turno }: {
  c: UnaCuenta; nombre: string | undefined; uso: UsoDeCuentas; ocupado: boolean; entrar: (id?: string) => void;
  enviar: (cuerpo: Record<string, unknown>) => Promise<void>; edicion: Edicion;
  /** Con varias cuentas: si es la que se usa primero o se puede elegir. */
  turno: "enUso" | "elegible" | null;
}) {
  const t = useTranslations("ajustes.cuentasIa");
  const { editando, setEditando, nombre, setNombre } = edicion;
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
        {editando === c.id ? (
          <div className="flex min-w-0 flex-1 gap-1">
            <label className="sr-only" htmlFor={`nombre-${c.id}`}>{t("nombreDe")}</label>
            <input id={`nombre-${c.id}`} autoFocus className="campo min-w-0 flex-1 py-0.5 text-base sm:text-xs" value={nombre} maxLength={60} onChange={(ev) => setNombre(ev.target.value)}
              onKeyDown={(ev) => { if (ev.key === "Enter" && !componiendo(ev)) { ev.preventDefault(); setEditando(null); void enviar({ accion: "nombre", id: c.id, nombre }); } }} />
            <button type="button" className="boton px-2 text-xs" onClick={() => { setEditando(null); void enviar({ accion: "nombre", id: c.id, nombre }); }}>{t("guardarNombre")}</button>
          </div>
        ) : (
          <span className="min-w-0 break-all text-xs font-medium">
            {titulo}
            {c.terminal && <span className="font-normal text-tenue"> · {t("deTerminal")}</span>}
          </span>
        )}
        {c.sesion ? <span className="text-xs text-verde">{t("conectada")}</span> : (
          <button type="button" className="text-xs text-enlace" disabled={ocupado} onClick={() => entrar(c.id)}>{t("entrarDeNuevo")}</button>
        )}
      </div>
      {!c.sesion && <p className="text-[11px] text-tenue">{uso?.[c.id]?.requiereEntrada ? t("sesionVencida") : t("sinSesion")}</p>}
      {c.sesion && uso && <BarrasUso uso={uso[c.id]} />}
      <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs">
        {turno && (turno === "enUso"
          ? <span className="text-tenue">{t("enUso")}</span>
          : <button type="button" className="text-enlace" onClick={() => void enviar({ accion: "elegir", usar: c.id })}>{t("usarEsta")}</button>)}
        {!c.terminal && editando !== c.id && (
          <button type="button" className="text-enlace" onClick={() => { setEditando(c.id); setNombre(c.nombre ?? ""); }}>{t("renombrar")}</button>
        )}
        <button type="button" className="text-enlace" onClick={() => {
          if (window.confirm(c.terminal ? t("confirmarTerminal") : t("confirmarDesconectar"))) void enviar({ accion: "desconectar", id: c.id });
        }}>{c.terminal ? t("quitarDeGeeper") : t("desconectar")}</button>
      </div>
    </div>
  );
}

/** Todas juntas: cuántas están conectadas y el uso total, o cuándo vuelve el cupo si ya no queda. */
function TodasLasCuentas({ cuentas, nombres, uso }: { cuentas: UnaCuenta[]; nombres: NombresCuentas; uso: UsoDeCuentas }) {
  const t = useTranslations("ajustes.cuentasIa");
  const fr = useFraseServidor();
  const conectadas = cuentas.filter((c) => c.sesion);
  const total = usoTotal(conectadas.flatMap((c) => uso?.[c.id] ?? []));
  const conSesion = conectadas.length;
  const sinCupo = conSesion > 0 && total.bloqueadas === conSesion;
  return (
    <div className="space-y-2">
      <p className="text-xs text-tenue">{t("cuentasConectadas", { n: conSesion, total: cuentas.length })}</p>
      {uso && conSesion > 0 && (
        <div role="status" className="space-y-1 text-xs">
          {sinCupo ? (
            <>
              <p className="font-medium text-red-400">{t("sinCupo")}</p>
              {conectadas.map((c) => (
                <div key={c.id}>
                  <p className="truncate font-medium">{nombres.get(c.id)}</p>
                  {limitesAgotados(uso[c.id]!.limites).map((l) => (
                    <p key={l.nombre} className="text-tenue">
                      {fr(l.nombre)} · {t("usado", { pct: 100 })}
                      {l.reinicia && <span className="block">{t("reinicia", { cuando: cuandoReinicia(l.reinicia) })}</span>}
                    </p>
                  ))}
                </div>
              ))}
            </>
          ) : (
            <>
              {total.cuentas > 0 && <p>{t("conCupo", { n: total.cuentas - total.bloqueadas, total: total.cuentas })}</p>}
              {total.cuentas < conSesion && <p className="text-tenue">{t("sinDatosUso", { n: conSesion - total.cuentas })}</p>}
            </>
          )}
        </div>
      )}
      {uso && !sinCupo && total.cuentas > 0 && (
        <>
          {total.cuentas > 1 && <p className="text-[11px] text-tenue">{t("usoTotal", { n: total.cuentas })}</p>}
          <BarrasUso uso={{ plan: null, limites: total.limites }} />
        </>
      )}
    </div>
  );
}

/**
 * Las cuentas de un servicio: cada una con su uso; elegir cuál se usa primero, agregar otra, quitar y si
 * se salta a otra cuando una se queda sin uso.
 */
function ListaCuentas({ tipo, e, uso, ocupado, entrar, cambio, fallo }: {
  tipo: "claude" | "chatgpt"; e: EstadoCuenta; uso?: Record<string, UsoCuenta>; ocupado: boolean;
  entrar: (id?: string) => void; cambio: () => void; fallo: (m: string | null) => void;
}) {
  const t = useTranslations("ajustes.cuentasIa");
  const [editando, setEditando] = useState<string | null>(null);
  const [nombre, setNombre] = useState("");
  const edicion: Edicion = { editando, setEditando, nombre, setNombre };
  const enviar = async (cuerpo: Record<string, unknown>) => {
    fallo(null);
    try {
      await postJson("/api/cuentas-ia", { cuenta: tipo, ...cuerpo });
      cambio();
    } catch (err) {
      fallo(err instanceof Error ? err.message : String(err));
    }
  };
  const varias = e.cuentas.length > 1;
  // Fichas: «Todas» (el total, al empezar) y una por cuenta; debajo, lo de la elegida.
  const [ficha, setFicha] = useState("todas");
  const usada = e.cuentas.some((c) => c.id === e.usar) ? e.usar : e.cuentas[0]?.id;
  let n = 1;
  const nombres = new Map(e.cuentas.map((c) => [c.id, c.nombre || c.correo || (c.terminal ? t("deTerminal") : t("cuentaN", { n: ++n }))]));
  const elegida = varias ? e.cuentas.find((c) => c.id === ficha) : e.cuentas[0];

  return (
    <div className="space-y-3">
      {varias && (
        <FichasCuentas cuentas={e.cuentas} nombres={nombres} uso={uso} activa={elegida?.id ?? "todas"} elegir={setFicha} />
      )}
      {elegida ? (
        <DetalleCuenta c={elegida} nombre={nombres.get(elegida.id)} uso={uso} ocupado={ocupado} entrar={entrar} enviar={enviar} edicion={edicion}
          turno={varias ? (elegida.id === usada ? "enUso" : "elegible") : null} />
      ) : (
        <TodasLasCuentas cuentas={e.cuentas} nombres={nombres} uso={uso} />
      )}
      {varias && (
        <label className="flex items-center gap-2 text-xs">
          <input type="checkbox" checked={e.saltar} onChange={(ev) => void enviar({ accion: "elegir", saltar: ev.target.checked })} />
          {t("saltar")}
        </label>
      )}
      <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs">
        {e.cuentas.length > 0 && <button type="button" className="text-enlace" disabled={ocupado} onClick={() => entrar()}>{t("agregar")}</button>}
        {e.sinTerminal && <button type="button" className="text-enlace" onClick={() => void enviar({ accion: "volverTerminal" })}>{t("volverTerminal")}</button>}
      </div>
    </div>
  );
}

/** Pide el uso al abrir, cuando cambian las cuentas y cada minuto mientras se ve. */
function useUso(activo: boolean, clave: string): Uso | null {
  const [uso, setUso] = useState<Uso | null>(null);
  useEffect(() => {
    if (!activo) return;
    let vivo = true;
    const traer = () => void pedir<Uso>("/api/cuentas-ia/uso").then((u) => { if (vivo) setUso(u); }, () => {});
    traer();
    const reloj = setInterval(traer, 60_000);
    return () => { vivo = false; clearInterval(reloj); };
  }, [activo, clave]);
  return uso;
}

const MESES: Record<string, string> = { Jan: "ene", Feb: "feb", Mar: "mar", Apr: "abr", May: "may", Jun: "jun", Jul: "jul", Aug: "ago", Sep: "sep", Oct: "oct", Nov: "nov", Dec: "dic" };
/** «Dec 20, 7:59pm» o una fecha ISO → «20 dic, 7:59 p. m.» (en inglés: «Dec 20, 7:59 pm»). */
export function cuandoReinicia(t: string): string {
  const ingles = idiomaFormato().startsWith("en");
  if (/^\d{4}-\d{2}-\d{2}T/.test(t)) {
    return new Date(t).toLocaleString(ingles ? "en" : "es", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true });
  }
  const m = t.match(/^([A-Z][a-z]{2}) (\d{1,2}),?\s*(\d{1,2})(?::(\d{2}))?\s*(am|pm)$/i);
  if (!m) return t;
  const [, mes, dia, h, min = "00", ap] = m;
  if (ingles) return `${mes} ${dia}, ${h}:${min} ${ap!.toLowerCase()}`;
  return `${dia} ${MESES[mes!] ?? mes}, ${h}:${min} ${ap!.toLowerCase() === "am" ? "a. m." : "p. m."}`;
}

function BarrasUso({ uso }: { uso?: UsoCuenta }) {
  const t = useTranslations("ajustes.cuentasIa");
  const fr = useFraseServidor();
  if (!uso) return <p className="text-xs text-tenue">{t("viendo")}</p>;
  if (uso.error && !uso.limites.length) return <p className="text-xs text-tenue">{fr(uso.error, true)}</p>;
  return (
    <div className="space-y-2">
      {uso.plan && <p className="text-xs text-tenue">{fr(uso.plan)}</p>}
      {uso.limites.map((l) => {
        const pct = Math.max(0, Math.min(100, l.usado));
        const color = pct >= 90 ? "bg-red-500" : pct >= 70 ? "bg-naranja" : "bg-acento";
        return (
          <div key={l.nombre} className="space-y-1">
            <div className="flex justify-between gap-2 text-xs">
              <span>{fr(l.nombre)}</span>
              <span className="tabular-nums text-tenue">{t("usado", { pct: Math.round(pct) })}</span>
            </div>
            <div className="h-1.5 overflow-hidden rounded-full bg-[rgb(var(--tinta)/.1)]" role="progressbar" aria-label={fr(l.nombre)} aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100}>
              <div className={`h-full rounded-full ${color}`} style={{ width: `${pct}%` }} />
            </div>
            {l.reinicia && <p className="text-[11px] text-tenue">{t("reinicia", { cuando: cuandoReinicia(l.reinicia) })}</p>}
          </div>
        );
      })}
    </div>
  );
}

/** Nemotron (NVIDIA): no es una suscripción, va con una clave gratis que se pega aquí. */
function FilaNemotron({ n }: { n: ReturnType<typeof useClaveNemotron> }) {
  const t = useTranslations("ajustes.cuentasIa");
  const fr = useFraseServidor();
  const { estado, clave, setClave, cambiando, setCambiando, ocupado, aviso, setAviso, guardar, probar, quitar } = n;
  if (!estado) return null;
  const pedirClave = !estado.configurada || cambiando;
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs text-tenue">{t("nemotron.detalle")}</span>
        {estado.configurada && !cambiando ? (
          <span className="text-xs text-verde">{t("conectada")}</span>
        ) : !cambiando ? (
          <button type="button" className="boton boton-primario px-3 py-1 text-xs" onClick={() => { setCambiando(true); setAviso(null); }}>{t("conectar")}</button>
        ) : null}
      </div>
      {estado.configurada && !cambiando && (
        <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs">
          <button type="button" className="text-enlace" disabled={!!ocupado} onClick={() => void probar()}>{ocupado === "probar" ? t("nemotron.probando") : t("nemotron.probarClave")}</button>
          <button type="button" className="text-enlace" disabled={!!ocupado} onClick={() => { setCambiando(true); setAviso(null); }}>{t("nemotron.cambiar")}</button>
          {estado.origen === "geeper" && (
            <button type="button" className="text-enlace" disabled={!!ocupado} onClick={() => void quitar()}>{ocupado === "quitar" ? t("nemotron.quitando") : t("nemotron.quitar")}</button>
          )}
        </div>
      )}
      {pedirClave && cambiando && (
        <div className="space-y-2 text-xs">
          <PasosClaveNvidia />
          <div className="flex gap-1.5">
            <label className="sr-only" htmlFor="clave-nvidia-cuentas">{t("nemotron.claveDe")}</label>
            <input id="clave-nvidia-cuentas" type="password" autoComplete="off" spellCheck={false} className="campo min-w-0 flex-1 text-base sm:text-xs"
              placeholder="nvapi-…" value={clave} onChange={(e) => setClave(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter" && !componiendo(e)) { e.preventDefault(); if (!ocupado && clave.trim()) void guardar(); } }} />
            <button type="button" className="boton boton-primario px-2 text-xs" disabled={!!ocupado || !clave.trim()} onClick={() => void guardar()}>{ocupado === "guardar" ? t("nemotron.probando") : t("nemotron.guardar")}</button>
          </div>
          <button type="button" className="text-enlace" onClick={() => { setCambiando(false); setClave(""); }}>{t("nemotron.cancelar")}</button>
        </div>
      )}
      {aviso && <p className={`text-xs ${aviso.tipo === "ok" ? "text-verde" : "text-naranja"}`}>{fr(aviso.texto, true)}</p>}
    </div>
  );
}
