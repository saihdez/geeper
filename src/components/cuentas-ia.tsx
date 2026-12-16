"use client";
/**
 * Conectar las cuentas de Claude y de ChatGPT para usar los modelos de la suscripción. Abre la página de
 * cada servicio para entrar; Geeper no ve la contraseña ni la cuenta.
 */
import { useCallback, useEffect, useState } from "react";
import { pedir, postJson } from "./comun";
import { PasosClaveNvidia, useClaveNemotron } from "./ia-nemotron";

interface EstadoCuenta { instalado: boolean; sesion: boolean; entrando?: { url: string | null; pideCodigo: boolean; error?: string } }
type Cuentas = Record<"claude" | "chatgpt", EstadoCuenta>;
const NOMBRE = { claude: "Claude", chatgpt: "ChatGPT" } as const;

/** Botón «Cuentas» con su panel desplegable (ShadyAI). */
export function CuentasIa({ alConectar }: { alConectar?: () => void }) {
  const [abierta, setAbierta] = useState(false);
  const [conectadas, setConectadas] = useState<number | null>(null);
  return (
    <div className="relative">
      <button type="button" className="boton px-3 py-1.5 text-sm" aria-expanded={abierta} onClick={() => setAbierta((a) => !a)}>
        Cuentas{conectadas !== null ? ` · ${conectadas} de 3` : ""}
      </button>
      <div className={`${abierta ? "" : "hidden "}tarjeta absolute right-0 top-full z-30 mt-2 w-[min(24rem,calc(100vw-2rem))] p-3 text-sm shadow-xl`}>
        <PanelCuentas alConectar={alConectar} alContar={setConectadas} conUso={abierta} />
      </div>
    </div>
  );
}

/** Claude, ChatGPT y Nemotron: conectar, y cuánto queda de cada plan. */
export function PanelCuentas({ alConectar, alContar, conUso = true }: { alConectar?: () => void; alContar?: (n: number) => void; conUso?: boolean }) {
  const [cuentas, setCuentas] = useState<Cuentas | null>(null);
  const [codigo, setCodigo] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [esperando, setEsperando] = useState<"claude" | "chatgpt" | null>(null);

  const cargar = useCallback(() => pedir<Cuentas>("/api/cuentas-ia").then(setCuentas, () => {}), []);
  useEffect(() => void cargar(), [cargar]);
  const enCurso = cuentas && (["claude", "chatgpt"] as const).find((c) => cuentas[c].entrando && !cuentas[c].entrando?.error);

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

  async function entrar(c: "claude" | "chatgpt") {
    setError(null);
    setEsperando(c);
    try {
      const r = await postJson<{ url: string | null }>("/api/cuentas-ia", { accion: "entrar", cuenta: c });
      if (!r.url) setError(`${NOMBRE[c]} no dio la página para entrar. Prueba otra vez.`);
      await cargar();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setEsperando(null);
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
  const uso = useUso(hayUso);
  if (!cuentas) return null;
  return (
        <div className="space-y-3 text-sm">
          <p className="text-xs text-tenue">Conecta tus cuentas para usar sus modelos aquí. Geeper no ve tu contraseña ni muestra tus claves.</p>
          {(["claude", "chatgpt"] as const).map((c) => {
            const e = cuentas[c];
            return (
              <div key={c} className="space-y-2 rounded-xl bg-[rgb(var(--tinta)/.05)] p-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium">{NOMBRE[c]}</span>
                  {e.sesion ? (
                    <span className="text-xs text-verde">✓ Conectada</span>
                  ) : !e.instalado ? (
                    <span className="text-xs text-tenue">{c === "claude" ? "Falta Claude Code" : "Falta Codex"}</span>
                  ) : e.entrando && !e.entrando.error ? (
                    <button type="button" className="text-xs text-enlace" onClick={() => void accion(c, "cancelar")}>Cancelar</button>
                  ) : (
                    <button type="button" className="boton boton-primario px-3 py-1 text-xs" disabled={esperando !== null} onClick={() => void entrar(c)}>
                      {esperando === c ? "Abriendo…" : "Conectar"}
                    </button>
                  )}
                </div>
                {e.sesion && hayUso && <BarrasUso uso={uso?.[c]} />}
                {e.entrando?.error && <p className="text-xs text-naranja">{e.entrando.error}</p>}
                {e.entrando && !e.entrando.error && (
                  <div className="space-y-2">
                    {e.entrando.url ? (
                      <a className="boton boton-primario block px-3 py-1.5 text-center text-xs" href={e.entrando.url} target="_blank" rel="noopener noreferrer">Abrir la página para entrar</a>
                    ) : (
                      <p className="text-xs text-tenue">Preparando la página…</p>
                    )}
                    <p className="text-xs text-tenue">Entra con tu cuenta en esa página, desde esta computadora. Al terminar, esto se actualiza solo.</p>
                    {e.entrando.pideCodigo && (
                      <form className="flex gap-1.5" onSubmit={(ev) => { ev.preventDefault(); void accion(c, "codigo"); }}>
                        <label className="sr-only" htmlFor={`codigo-${c}`}>Código de la página</label>
                        <input id={`codigo-${c}`} className="campo min-w-0 flex-1 text-base sm:text-xs" value={codigo} onChange={(ev) => setCodigo(ev.target.value)} placeholder="Pega aquí el código que te dio" />
                        <button type="submit" className="boton px-2 text-xs" disabled={codigo.trim().length < 4}>Listo</button>
                      </form>
                    )}
                  </div>
                )}
              </div>
            );
          })}
          <FilaNemotron n={nemotron} />
          {error && <p className="text-xs text-naranja">{error}</p>}
          <p className="text-xs text-tenue">Los modelos nuevos pueden tardar hasta un minuto en aparecer en la lista.</p>
        </div>
  );
}

interface Limite { nombre: string; usado: number; reinicia: string | null }
interface UsoCuenta { plan: string | null; limites: Limite[]; error?: string }
type Uso = Record<"claude" | "chatgpt", UsoCuenta>;

/** Pide el uso al abrir y cada 2 minutos mientras se ve. */
function useUso(activo: boolean): Uso | null {
  const [uso, setUso] = useState<Uso | null>(null);
  useEffect(() => {
    if (!activo) return;
    let vivo = true;
    const traer = () => void pedir<Uso>("/api/cuentas-ia/uso").then((u) => { if (vivo) setUso(u); }, () => {});
    traer();
    const reloj = setInterval(traer, 120_000);
    return () => { vivo = false; clearInterval(reloj); };
  }, [activo]);
  return uso;
}

const MESES: Record<string, string> = { Jan: "ene", Feb: "feb", Mar: "mar", Apr: "abr", May: "may", Jun: "jun", Jul: "jul", Aug: "ago", Sep: "sep", Oct: "oct", Nov: "nov", Dec: "dic" };
/** «Dec 20, 7:59pm» o una fecha ISO → «20 dic, 7:59 p. m.» */
export function cuandoReinicia(t: string): string {
  if (/^\d{4}-\d{2}-\d{2}T/.test(t)) {
    return new Date(t).toLocaleString("es", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true });
  }
  const m = t.match(/^([A-Z][a-z]{2}) (\d{1,2}),?\s*(\d{1,2})(?::(\d{2}))?\s*(am|pm)$/i);
  if (!m) return t;
  const [, mes, dia, h, min = "00", ap] = m;
  return `${dia} ${MESES[mes!] ?? mes}, ${h}:${min} ${ap!.toLowerCase() === "am" ? "a. m." : "p. m."}`;
}

function BarrasUso({ uso }: { uso?: UsoCuenta }) {
  if (!uso) return <p className="text-xs text-tenue">Viendo cuánto queda…</p>;
  if (uso.error && !uso.limites.length) return <p className="text-xs text-tenue">{uso.error}</p>;
  return (
    <div className="space-y-2">
      {uso.plan && <p className="text-xs text-tenue">{uso.plan}</p>}
      {uso.limites.map((l) => {
        const pct = Math.max(0, Math.min(100, l.usado));
        const color = pct >= 90 ? "bg-red-500" : pct >= 70 ? "bg-naranja" : "bg-acento";
        return (
          <div key={l.nombre} className="space-y-1">
            <div className="flex justify-between gap-2 text-xs">
              <span>{l.nombre}</span>
              <span className="tabular-nums text-tenue">{Math.round(pct)} % usado</span>
            </div>
            <div className="h-1.5 overflow-hidden rounded-full bg-[rgb(var(--tinta)/.1)]" role="progressbar" aria-label={l.nombre} aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100}>
              <div className={`h-full rounded-full ${color}`} style={{ width: `${pct}%` }} />
            </div>
            {l.reinicia && <p className="text-[11px] text-tenue">Se reinicia el {cuandoReinicia(l.reinicia)}</p>}
          </div>
        );
      })}
    </div>
  );
}

/** Nemotron (NVIDIA): no es una suscripción, va con una clave gratis que se pega aquí. */
function FilaNemotron({ n }: { n: ReturnType<typeof useClaveNemotron> }) {
  const { estado, clave, setClave, cambiando, setCambiando, ocupado, aviso, setAviso, guardar, probar, quitar } = n;
  if (!estado) return null;
  const pedirClave = !estado.configurada || cambiando;
  return (
    <div className="space-y-2 rounded-xl bg-[rgb(var(--tinta)/.05)] p-2.5">
      <div className="flex items-center justify-between gap-2">
        <span className="font-medium">Nemotron <span className="text-xs font-normal text-tenue">(NVIDIA, gratis)</span></span>
        {estado.configurada && !cambiando ? (
          <span className="text-xs text-verde">✓ Conectada</span>
        ) : !cambiando ? (
          <button type="button" className="boton boton-primario px-3 py-1 text-xs" onClick={() => { setCambiando(true); setAviso(null); }}>Conectar</button>
        ) : null}
      </div>
      {estado.configurada && !cambiando && (
        <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs">
          <button type="button" className="text-enlace" disabled={!!ocupado} onClick={() => void probar()}>{ocupado === "probar" ? "Probando…" : "Probar la clave"}</button>
          <button type="button" className="text-enlace" disabled={!!ocupado} onClick={() => { setCambiando(true); setAviso(null); }}>Cambiar la clave</button>
          {estado.origen === "geeper" && (
            <button type="button" className="text-enlace" disabled={!!ocupado} onClick={() => void quitar()}>{ocupado === "quitar" ? "Quitando…" : "Quitar la clave"}</button>
          )}
        </div>
      )}
      {pedirClave && cambiando && (
        <div className="space-y-2 text-xs">
          <PasosClaveNvidia />
          <form className="flex gap-1.5" onSubmit={(e) => void guardar(e)}>
            <label className="sr-only" htmlFor="clave-nvidia-cuentas">Clave de NVIDIA</label>
            <input id="clave-nvidia-cuentas" type="password" autoComplete="off" spellCheck={false} className="campo min-w-0 flex-1 text-base sm:text-xs"
              placeholder="nvapi-…" value={clave} onChange={(e) => setClave(e.target.value)} />
            <button type="submit" className="boton boton-primario px-2 text-xs" disabled={!!ocupado || !clave.trim()}>{ocupado === "guardar" ? "Probando…" : "Guardar"}</button>
          </form>
          <button type="button" className="text-enlace" onClick={() => { setCambiando(false); setClave(""); }}>Cancelar</button>
        </div>
      )}
      {aviso && <p className={`text-xs ${aviso.tipo === "ok" ? "text-verde" : "text-naranja"}`}>{aviso.texto}</p>}
    </div>
  );
}
