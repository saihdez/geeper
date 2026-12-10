"use client";
/** Paso «Lo que te hace diferente»: frases con huecos. Lo escribe la persona; aquí no hay IA. */
import { useState } from "react";
import { fraseDiferencia } from "@/lib/memoria";
import { Aviso } from "./comun";
import { useMemoria } from "./use-memoria";

const VACIA = { aQuien: "", que: "", cuesta: "", hago: "", consiga: "", otros: "", yo: "", pruebas: "", frase: "" };
type Huecos = typeof VACIA;
type Campo = Exclude<keyof Huecos, "pruebas" | "frase">;

const FRASES: { antes: string; campo: Campo; ejemplo: string; luego?: { antes: string; campo: Campo; ejemplo: string } }[] = [
  { antes: "Ayudo a", campo: "aQuien", ejemplo: "familias del barrio", luego: { antes: "que", campo: "que", ejemplo: "quieren pan fresco cada día" } },
  { antes: "Le cuesta", campo: "cuesta", ejemplo: "salir temprano a buscarlo" },
  { antes: "Hago", campo: "hago", ejemplo: "pan que se aparta por WhatsApp", luego: { antes: "para que consiga", campo: "consiga", ejemplo: "tenerlo listo al pasar" } },
  { antes: "A diferencia de", campo: "otros", ejemplo: "el supermercado", luego: { antes: "yo", campo: "yo", ejemplo: "horneo cada mañana" } },
];

export function PasoDiferencia({ negocio }: { negocio: string }) {
  const { datos } = useMemoria();
  // El formulario se arma cuando ya llegó lo guardado, para no pisarlo con vacíos.
  if (!datos) return null;
  return <Formulario key={negocio} negocio={negocio} inicial={{ ...VACIA, ...datos.memoria.diferencia }} />;
}

function Formulario({ negocio, inicial }: { negocio: string; inicial: Huecos }) {
  const { cambiar } = useMemoria();
  const [d, setD] = useState(inicial);
  const [estado, setEstado] = useState<"" | "guardando" | "guardado">("");
  const [error, setError] = useState<string | null>(null);
  const poner = (campo: keyof Huecos, v: string) => {
    setD((x) => ({ ...x, [campo]: v }));
    setEstado("");
  };
  const hueco = (c: { antes: string; campo: Campo; ejemplo: string }) => (
    <label className="block grow basis-56 text-sm">
      <span className="etiqueta">{c.antes}…</span>
      <input className="campo w-full" value={d[c.campo]} maxLength={160} placeholder={`Ej.: ${c.ejemplo}`} onChange={(e) => poner(c.campo, e.target.value)} />
    </label>
  );

  async function guardar(e: React.FormEvent) {
    e.preventDefault();
    setEstado("guardando");
    setError(null);
    try {
      await cambiar(negocio, { accion: "diferencia", diferencia: d });
      setEstado("guardado");
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setEstado("");
    }
  }

  return (
    <form onSubmit={(e) => void guardar(e)} className="space-y-3">
      {FRASES.map((f) => (
        <div key={f.campo} className="flex flex-wrap gap-2">
          {hueco(f)}
          {f.luego && hueco(f.luego)}
        </div>
      ))}
      <label className="block text-sm">
        <span className="etiqueta">Pruebas: cifras o reseñas reales, una por línea</span>
        <textarea className="campo min-h-20 w-full" value={d.pruebas} maxLength={600} onChange={(e) => poner("pruebas", e.target.value)} />
        <span className="text-xs text-tenue">Solo cosas ciertas que dirías en público, sin nombres de clientes. La IA nunca las inventa por ti.</span>
      </label>
      <label className="block text-sm">
        <span className="etiqueta">En una frase</span>
        <input className="campo w-full" value={d.frase || fraseDiferencia(d)} maxLength={400} placeholder="Se arma sola al llenar la primera línea" onChange={(e) => poner("frase", e.target.value)} />
        {d.frase && <button type="button" className="text-xs text-tenue underline" onClick={() => poner("frase", "")}>Volver a armarla sola</button>}
      </label>
      <div className="flex items-center gap-3">
        <button type="submit" className="boton boton-primario" disabled={estado === "guardando"}>Guardar</button>
        {estado === "guardado" && <span className="text-sm text-emerald-300" role="status">Guardado.</span>}
      </div>
      {error && <Aviso tipo="error">{error}</Aviso>}
    </form>
  );
}
