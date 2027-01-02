"use client";
/** Paso «Lo que te hace diferente»: frases con huecos. Lo escribe la persona; aquí no hay IA. */
import { useTranslations } from "next-intl";
import { useState } from "react";
import { fraseDiferencia } from "@/lib/memoria";
import { Aviso } from "./comun";
import { useMemoria } from "./use-memoria";

const VACIA = { aQuien: "", que: "", cuesta: "", hago: "", consiga: "", otros: "", yo: "", pruebas: "", frase: "" };
type Huecos = typeof VACIA;
type Campo = Exclude<keyof Huecos, "pruebas" | "frase">;

/** Las frases con huecos y sus ejemplos están en «ajustes.pasoDiferencia.frases.<campo>». */
const FRASES: { campo: Campo; luego?: Campo }[] = [
  { campo: "aQuien", luego: "que" },
  { campo: "cuesta" },
  { campo: "hago", luego: "consiga" },
  { campo: "otros", luego: "yo" },
];

export function PasoDiferencia({ negocio }: { negocio: string }) {
  const { datos } = useMemoria();
  // El formulario se arma cuando ya llegó lo guardado, para no pisarlo con vacíos.
  if (!datos) return null;
  return <Formulario key={negocio} negocio={negocio} inicial={{ ...VACIA, ...datos.memoria.diferencia }} />;
}

function Formulario({ negocio, inicial }: { negocio: string; inicial: Huecos }) {
  const t = useTranslations("ajustes.pasoDiferencia");
  const { cambiar } = useMemoria();
  const [d, setD] = useState(inicial);
  const [estado, setEstado] = useState<"" | "guardando" | "guardado">("");
  const [error, setError] = useState<string | null>(null);
  const poner = (campo: keyof Huecos, v: string) => {
    setD((x) => ({ ...x, [campo]: v }));
    setEstado("");
  };
  const hueco = (campo: Campo) => (
    <label className="block grow basis-56 text-sm">
      <span className="etiqueta">{t(`frases.${campo}.antes`)}…</span>
      <input className="campo w-full" value={d[campo]} maxLength={160} placeholder={t("ej", { ejemplo: t(`frases.${campo}.ejemplo`) })} onChange={(e) => poner(campo, e.target.value)} />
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
          {hueco(f.campo)}
          {f.luego && hueco(f.luego)}
        </div>
      ))}
      <label className="block text-sm">
        <span className="etiqueta">{t("pruebas")}</span>
        <textarea className="campo min-h-20 w-full" value={d.pruebas} maxLength={600} onChange={(e) => poner("pruebas", e.target.value)} />
        <span className="text-xs text-tenue">{t("pruebasAyuda")}</span>
      </label>
      <label className="block text-sm">
        <span className="etiqueta">{t("enUnaFrase")}</span>
        <input className="campo w-full" value={d.frase || fraseDiferencia(d)} maxLength={400} placeholder={t("seArma")} onChange={(e) => poner("frase", e.target.value)} />
        {d.frase && <button type="button" className="text-xs text-tenue underline" onClick={() => poner("frase", "")}>{t("volverArmar")}</button>}
      </label>
      <div className="flex items-center gap-3">
        <button type="submit" className="boton boton-primario" disabled={estado === "guardando"}>{t("guardar")}</button>
        {estado === "guardado" && <span className="text-sm text-emerald-300" role="status">{t("guardado")}</span>}
      </div>
      {error && <Aviso tipo="error">{error}</Aviso>}
    </form>
  );
}
