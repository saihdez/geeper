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

export function CuentasIa({ alConectar }: { alConectar?: () => void }) {
  const [cuentas, setCuentas] = useState<Cuentas | null>(null);
  const [abierta, setAbierta] = useState(false);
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
  return (
    <div className="relative">
      <button type="button" className="boton px-3 py-1.5 text-sm" aria-expanded={abierta} onClick={() => setAbierta((a) => !a)}>
        Cuentas{cuentas ? ` · ${conectadas} de 3` : ""}
      </button>
      {abierta && cuentas && (
        <div className="tarjeta absolute right-0 top-full z-30 mt-2 w-[min(22rem,calc(100vw-2rem))] space-y-3 p-3 text-sm shadow-xl">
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
      )}
    </div>
  );
}

/** Nemotron (NVIDIA): no es una suscripción, va con una clave gratis que se pega aquí. */
function FilaNemotron({ n }: { n: ReturnType<typeof useClaveNemotron> }) {
  const { estado, clave, setClave, cambiando, setCambiando, ocupado, aviso, setAviso, guardar, probar } = n;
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
