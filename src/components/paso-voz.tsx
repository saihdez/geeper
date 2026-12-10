"use client";
/** Paso «Cómo hablas»: tres listas de fichas, a mano o propuestas desde textos que pega la persona. */
import { useState } from "react";
import { sinRepetir, type Voz } from "@/lib/memoria";
import { Aviso, AVISO_DESPERTANDO, postJson } from "./comun";
import { useMemoria } from "./use-memoria";

const LISTAS = [
  { id: "suena", titulo: "Cómo suenas", ejemplo: "cercano", max: 8 },
  { id: "usa", titulo: "Palabras que usas", ejemplo: "hecho en casa", max: 20 },
  { id: "nunca", titulo: "Lo que nunca dirías", ejemplo: "baratísimo", max: 20 },
] as const;
type Campo = (typeof LISTAS)[number]["id"];

export function PasoVoz({ negocio }: { negocio: string }) {
  const { datos, cambiar } = useMemoria();
  const voz = (datos?.memoria.voz ?? { suena: [], usa: [], nunca: [] }) as Voz;
  const [nuevo, setNuevo] = useState<Record<Campo, string>>({ suena: "", usa: "", nunca: "" });
  const [textos, setTextos] = useState("");
  const [propuesta, setPropuesta] = useState<Record<Campo, string[]> | null>(null);
  const [fuera, setFuera] = useState<string[]>([]);
  const [pensando, setPensando] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!datos) return null;

  async function guardar(v: Voz): Promise<boolean> {
    setGuardando(true);
    setError(null);
    try {
      await cambiar(negocio, { accion: "voz", voz: v });
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      return false;
    } finally {
      setGuardando(false);
    }
  }
  async function proponer() {
    setPensando(true);
    setError(null);
    setPropuesta(null);
    try {
      setPropuesta((await postJson<{ propuesta: Record<Campo, string[]> }>("/api/memoria/proponer-voz", { textos })).propuesta);
      setFuera([]);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setPensando(false);
    }
  }
  const clave = (c: Campo, t: string) => `${c}:${t}`;
  async function aceptar() {
    if (!propuesta) return;
    const junto = (c: Campo, max: number) => sinRepetir([...voz[c], ...propuesta[c].filter((t) => !fuera.includes(clave(c, t)))]).slice(0, max);
    if (await guardar({ suena: junto("suena", 8), usa: junto("usa", 20), nunca: junto("nunca", 20) })) {
      setPropuesta(null);
      setTextos("");
    }
  }

  return (
    <div className="space-y-4">
      {LISTAS.map((l) => (
        <div key={l.id} className="space-y-1">
          <p className="etiqueta">{l.titulo}</p>
          <div className="flex flex-wrap gap-2">
            {voz[l.id].map((t) => (
              <button key={t} type="button" className="opcion" disabled={guardando} aria-label={`Quitar «${t}»`} onClick={() => void guardar({ ...voz, [l.id]: voz[l.id].filter((x) => x !== t) })}>{t} ✕</button>
            ))}
          </div>
          <form className="flex flex-wrap gap-2" onSubmit={(e) => {
            e.preventDefault();
            const t = nuevo[l.id].trim();
            if (t) void guardar({ ...voz, [l.id]: [...voz[l.id], t] }).then((bien) => bien && setNuevo((n) => ({ ...n, [l.id]: "" })));
          }}>
            <input className="campo min-w-0 flex-1" aria-label={l.titulo} value={nuevo[l.id]} maxLength={60} placeholder={`Ej.: ${l.ejemplo}`} onChange={(e) => setNuevo((n) => ({ ...n, [l.id]: e.target.value }))} />
            <button type="submit" className="boton" disabled={guardando || !nuevo[l.id].trim() || voz[l.id].length >= l.max}>Añadir</button>
          </form>
        </div>
      ))}

      <details className="rounded-lg border border-borde p-3">
        <summary className="cursor-pointer text-sm">Proponer con mis textos</summary>
        <div className="mt-2 space-y-2">
          <p className="text-sm text-tenue">Pega publicaciones, respuestas o lo de tu página. Quita antes los nombres y teléfonos de clientes. Se lee solo en esta PC (usa la tarjeta de video) y no se guarda.</p>
          <textarea className="campo min-h-32 w-full" aria-label="Tus textos" value={textos} maxLength={6000} onChange={(e) => setTextos(e.target.value)} />
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" className="boton" disabled={pensando || textos.trim().length < 80} onClick={() => void proponer()}>{pensando ? "Leyendo…" : "Proponer"}</button>
            {pensando && <span className="text-xs text-tenue" role="status">{AVISO_DESPERTANDO}</span>}
          </div>
          {propuesta && (
            <div className="space-y-2 rounded-lg border border-cyan-900 bg-cyan-950/20 p-3">
              <p className="text-sm">Esto propone la IA. Toca lo que NO quieras y guarda el resto.</p>
              {LISTAS.map((l) => propuesta[l.id].length > 0 && (
                <div key={l.id}>
                  <p className="text-xs text-tenue">{l.titulo}</p>
                  <div className="flex flex-wrap gap-2">
                    {propuesta[l.id].map((t) => (
                      <button key={t} type="button" className="opcion" aria-pressed={!fuera.includes(clave(l.id, t))}
                        onClick={() => setFuera((f) => (f.includes(clave(l.id, t)) ? f.filter((x) => x !== clave(l.id, t)) : [...f, clave(l.id, t)]))}>
                        <span className={fuera.includes(clave(l.id, t)) ? "line-through opacity-50" : ""}>{t}</span>
                      </button>
                    ))}
                  </div>
                </div>
              ))}
              <button type="button" className="boton boton-primario" disabled={guardando} onClick={() => void aceptar()}>Guardar lo marcado</button>
              <button type="button" className="boton ml-2" onClick={() => setPropuesta(null)}>Descartar</button>
            </div>
          )}
        </div>
      </details>
      {error && <Aviso tipo="error">{error}</Aviso>}
    </div>
  );
}
