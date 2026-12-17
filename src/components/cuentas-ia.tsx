"use client";
/**
 * Conectar las cuentas de Claude y de ChatGPT para usar los modelos de la suscripción. Abre la página de
 * cada servicio para entrar; Geeper no ve la contraseña ni la cuenta.
 */
import { useTranslations } from "next-intl";
import { useFraseServidor } from "@/i18n/textos";
import { useCallback, useEffect, useState } from "react";
import { idiomaFormato } from "@/lib/formato";
import { usoTotal } from "@/lib/uso-total";
import { pedir, postJson } from "./comun";
import { PasosClaveNvidia, useClaveNemotron } from "./ia-nemotron";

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
  const [conectadas, setConectadas] = useState<number | null>(null);
  return (
    <div className="relative">
      <button type="button" data-accion="cuentas" className={sutil ? "pastilla-sutil" : "boton px-3 py-1.5 text-sm"} aria-expanded={abierta} onClick={() => setAbierta((a) => !a)}>
        {conectadas !== null ? t("cuentasDe", { n: conectadas }) : t("cuentas")}
      </button>
      <div className={`${abierta ? "" : "hidden "}tarjeta absolute right-0 ${sutil ? "bottom-full mb-2" : "top-full mt-2"} z-30 w-[min(24rem,calc(100vw-2rem))] p-3 text-sm shadow-xl`}>
        <PanelCuentas alConectar={alConectar} alContar={setConectadas} conUso={abierta} />
      </div>
    </div>
  );
}

/** Claude, ChatGPT y Nemotron: conectar, y cuánto queda de cada plan. */
export function PanelCuentas({ alConectar, alContar, conUso = true }: { alConectar?: () => void; alContar?: (n: number) => void; conUso?: boolean }) {
  const t = useTranslations("ajustes.cuentasIa");
  const fr = useFraseServidor();
  const [cuentas, setCuentas] = useState<Cuentas | null>(null);
  const [codigo, setCodigo] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [esperando, setEsperando] = useState<"claude" | "chatgpt" | null>(null);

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
  const conectadas = (cuentas ? (["claude", "chatgpt"] as const).filter((c) => cuentas[c].sesion).length : 0) + (nemotron.estado?.configurada ? 1 : 0);
  useEffect(() => { if (cuentas) alContar?.(conectadas); }, [cuentas, conectadas, alContar]);
  const hayUso = conUso && !!cuentas && (cuentas.claude.sesion || cuentas.chatgpt.sesion);
  // Al agregar o quitar una cuenta se vuelve a pedir el uso, para que la nueva no se quede «viendo».
  const claveUso = cuentas ? (["claude", "chatgpt"] as const).map((c) => cuentas[c].cuentas.filter((x) => x.sesion).map((x) => x.id).join(",")).join("|") : "";
  const uso = useUso(hayUso, claveUso);
  if (!cuentas) return null;
  return (
        <div className="space-y-3 text-sm">
          <p className="text-xs text-tenue">{t("intro")}</p>
          {(["claude", "chatgpt"] as const).map((c) => {
            const e = cuentas[c];
            return (
              <div key={c} className="space-y-2 rounded-xl bg-[rgb(var(--tinta)/.05)] p-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium">{NOMBRE[c]}</span>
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
                {e.instalado && (
                  <ListaCuentas tipo={c} e={e} uso={hayUso ? uso?.[c] : undefined} ocupado={esperando !== null || (!!e.entrando && !e.entrando.error)}
                    entrar={(id) => void entrar(c, id)} cambio={() => void cargar().then(() => alConectar?.())} fallo={setError} />
                )}
                {!e.instalado && e.instalando && !e.instalando.error && (
                  <div className="h-1.5 overflow-hidden rounded bg-[rgb(var(--tinta)/.1)]" role="progressbar" aria-valuenow={e.instalando.pct} aria-valuemin={0} aria-valuemax={100}>
                    <div className="h-full rounded bg-acento transition-[width] duration-300" style={{ width: `${e.instalando.pct}%` }} />
                  </div>
                )}
                {!e.instalado && !e.instalando && <p className="text-xs text-tenue">{c === "claude" ? t("instalarClaude") : t("instalarCodex")}</p>}
                {e.instalando?.error && <p className="text-xs text-naranja">{fr(e.instalando.error, true)}</p>}
                {e.entrando?.error && <p className="text-xs text-naranja">{fr(e.entrando.error, true)}</p>}
                {e.entrando && !e.entrando.error && (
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
                          onKeyDown={(ev) => { if (ev.key === "Enter") { ev.preventDefault(); if (codigo.trim().length >= 4) void accion(c, "codigo"); } }} />
                        <button type="button" className="boton px-2 text-xs" disabled={codigo.trim().length < 4} onClick={() => void accion(c, "codigo")}>{t("listo")}</button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
          <FilaNemotron n={nemotron} />
          {error && <p className="text-xs text-naranja">{error}</p>}
          <p className="text-xs text-tenue">{t("tardan")}</p>
        </div>
  );
}

interface Limite { nombre: string; usado: number; reinicia: string | null }
interface UsoCuenta { plan: string | null; limites: Limite[]; error?: string }
/** El uso de cada cuenta, por id. */
type Uso = Record<"claude" | "chatgpt", Record<string, UsoCuenta>>;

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
  // El total, abierto al empezar; el de cada cuenta, cerrado (con una sola cuenta, el suyo se ve siempre).
  const [verTotal, setVerTotal] = useVerUso(`geeper.cuentas.usoTotal.${tipo}`, true);
  // El uso de cada cuenta se abre en esa cuenta («Ver uso»); empieza cerrado.
  const [abiertas, setAbiertas] = useState<ReadonlySet<string>>(() => new Set());
  const alternarUso = (id: string) => setAbiertas((a) => { const n = new Set(a); if (!n.delete(id)) n.add(id); return n; });
  const conUso = e.cuentas.filter((c) => c.sesion && uso?.[c.id]).map((c) => uso![c.id]!);
  const total = usoTotal(conUso);
  const usada = e.cuentas.some((c) => c.id === e.usar) ? e.usar : e.cuentas[0]?.id;
  let n = 1;
  const nombreDe = (c: UnaCuenta) => (c.terminal ? t("deTerminal") : c.nombre || c.correo || t("cuentaN", { n: ++n }));
  return (
    <div className="space-y-2">
      {uso && e.cuentas.some((c) => c.sesion) && (
        <div className="space-y-1.5 px-2">
          {total.cuentas > 1 && (
            <>
              <button type="button" className="flex w-full items-center justify-between gap-2 text-left text-xs font-medium" aria-expanded={verTotal}
                onClick={() => setVerTotal(!verTotal)}>
                {t("usoTotal", { n: total.cuentas })}
                <span className="text-enlace">{verTotal ? t("ocultarTotal") : t("verTotal")}</span>
              </button>
              {verTotal && <BarrasUso uso={{ plan: null, limites: total.limites }} />}
            </>
          )}
        </div>
      )}
      {e.cuentas.map((c) => {
        const titulo = nombreDe(c);
        return (
          <div key={c.id} className={`space-y-1.5 rounded-lg p-2 ${varias && c.id === usada ? "ring-1 ring-acento/50" : ""}`}>
            <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
              {editando === c.id ? (
                <div className="flex min-w-0 flex-1 gap-1">
                  <label className="sr-only" htmlFor={`nombre-${c.id}`}>{t("nombreDe")}</label>
                  <input id={`nombre-${c.id}`} autoFocus className="campo min-w-0 flex-1 py-0.5 text-base sm:text-xs" value={nombre} maxLength={60} onChange={(ev) => setNombre(ev.target.value)}
                    onKeyDown={(ev) => { if (ev.key === "Enter") { ev.preventDefault(); setEditando(null); void enviar({ accion: "nombre", id: c.id, nombre }); } }} />
                  <button type="button" className="boton px-2 text-xs" onClick={() => { setEditando(null); void enviar({ accion: "nombre", id: c.id, nombre }); }}>{t("guardarNombre")}</button>
                </div>
              ) : (
                <span className="min-w-0 truncate text-xs font-medium" title={c.correo ?? undefined}>
                  {titulo}
                  {c.terminal && c.correo && <span className="font-normal text-tenue"> · {c.correo}</span>}
                </span>
              )}
              {c.sesion ? <span className="text-xs text-verde">{t("conectada")}</span> : (
                <button type="button" className="text-xs text-enlace" disabled={ocupado} onClick={() => entrar(c.id)}>{t("entrarDeNuevo")}</button>
              )}
            </div>
            {c.sesion && uso && (abiertas.has(c.id) || !varias) && <BarrasUso uso={uso[c.id]} />}
            {!c.sesion && <p className="text-[11px] text-tenue">{t("sinSesion")}</p>}
            <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs">
              {varias && c.sesion && uso?.[c.id] && (
                <button type="button" className="text-enlace" aria-expanded={abiertas.has(c.id)} onClick={() => alternarUso(c.id)}>
                  {abiertas.has(c.id) ? t("ocultarUsoCuenta") : t("verUsoCuenta")}
                </button>
              )}
              {varias && (c.id === usada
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
      })}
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

/** Si una parte del uso se ve o no (se recuerda en este navegador; `porDefecto` hasta que la persona elija). */
function useVerUso(clave: string, porDefecto: boolean): [boolean, (v: boolean) => void] {
  // La lista sólo se dibuja en el navegador (después de pedir las cuentas), así que se puede leer al empezar.
  const [ver, setVer] = useState(() => {
    try {
      const v = typeof localStorage === "undefined" ? null : localStorage.getItem(clave);
      return v === null ? porDefecto : v === "si";
    } catch {
      return porDefecto;
    }
  });
  const cambiar = (v: boolean) => {
    setVer(v);
    try { localStorage.setItem(clave, v ? "si" : "no"); } catch { /* sin almacenamiento */ }
  };
  return [ver, cambiar];
}

/** Pide el uso al abrir, cuando cambian las cuentas y cada 2 minutos mientras se ve. */
function useUso(activo: boolean, clave: string): Uso | null {
  const [uso, setUso] = useState<Uso | null>(null);
  useEffect(() => {
    if (!activo) return;
    let vivo = true;
    const traer = () => void pedir<Uso>("/api/cuentas-ia/uso").then((u) => { if (vivo) setUso(u); }, () => {});
    traer();
    const reloj = setInterval(traer, 120_000);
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
    <div className="space-y-2 rounded-xl bg-[rgb(var(--tinta)/.05)] p-2.5">
      <div className="flex items-center justify-between gap-2">
        <span className="font-medium">{t("nemotron.nombre")} <span className="text-xs font-normal text-tenue">{t("nemotron.detalle")}</span></span>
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
              onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); if (!ocupado && clave.trim()) void guardar(); } }} />
            <button type="button" className="boton boton-primario px-2 text-xs" disabled={!!ocupado || !clave.trim()} onClick={() => void guardar()}>{ocupado === "guardar" ? t("nemotron.probando") : t("nemotron.guardar")}</button>
          </div>
          <button type="button" className="text-enlace" onClick={() => { setCambiando(false); setClave(""); }}>{t("nemotron.cancelar")}</button>
        </div>
      )}
      {aviso && <p className={`text-xs ${aviso.tipo === "ok" ? "text-verde" : "text-naranja"}`}>{fr(aviso.texto, true)}</p>}
    </div>
  );
}
