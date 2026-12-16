"use client";
import { SelectorModelo } from "@/components/selector-modelo";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { Aviso, AvisoTarjeta, LineaFalta, faltanConGuardar, postJson, useGuardeAntes } from "./comun";
import { ruta } from "@/lib/web";

/** El ejemplo va siempre en el idioma que se elige, para ver cómo suena. */
const IDIOMAS = [
  { id: "es", ejemplo: "Los faros todavía guían a los barcos…" },
  { id: "en", ejemplo: "Lighthouses still guide ships…" },
  { id: "pt", ejemplo: "Os faróis ainda guiam os navios…" },
  { id: "fr", ejemplo: "Les phares guident encore les navires…" },
  { id: "it", ejemplo: "I fari guidano ancora le navi…" },
] as const;

/**
 * «Hacer una versión en otro idioma»: crea una copia traducida (el original no cambia) y lleva a ella
 * para ver el avance. Pensado para quien no sabe de video: un idioma, un botón, qué va a pasar y cuánto tarda.
 */
export function PanelTraducir({ proyectoId, idiomaActual, ocupado }: { proyectoId: string; idiomaActual: string; ocupado: boolean }) {
  const t = useTranslations("paneles.traducir");
  const router = useRouter();
  const opciones = IDIOMAS.filter((x) => x.id !== idiomaActual);
  const [idioma, setIdioma] = useState<string>(opciones[0]?.id ?? "en");
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const guarde = useGuardeAntes();
  const faltaGuardar = faltanConGuardar(guarde);

  async function crear() {
    setEnviando(true);
    setError(null);
    try {
      const r = await postJson<{ proyecto: { id: string } }>(`/api/proyectos/${proyectoId}/traducir`, { idioma });
      router.push(`/proyectos/${r.proyecto.id}`);
    } catch (e) {
      setError((e as Error).message);
      setEnviando(false);
    }
  }

  return (
    <section className="tarjeta space-y-3 p-4" aria-labelledby="titulo-traducir">
      <div>
        <h2 id="titulo-traducir" className="font-medium">{t("titulo")}</h2>
        <p className="text-sm text-tenue">{t.rich("intro", { b: (c) => <strong>{c}</strong> })}</p>
      </div>
      <fieldset>
        <legend className="etiqueta">{t("aQueIdioma")}</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {opciones.map((x) => (
            <label key={x.id} className={`flex cursor-pointer flex-col rounded-lg border px-3 py-2 ${idioma === x.id ? "border-sky-500 bg-sky-950/40" : "border-borde hover:bg-white/5"}`}>
              <span className="flex items-center gap-2">
                <input type="radio" name="idioma-traducir" value={x.id} checked={idioma === x.id} onChange={() => setIdioma(x.id)} disabled={enviando} />
                <span className="font-medium">{t(`idiomas.${x.id}.nombre`)}</span>
              </span>
              <span className="pl-6 text-xs italic text-tenue">{x.ejemplo}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <AvisoTarjeta g={guarde}>{t("nota")}</AvisoTarjeta>
      {error && <Aviso tipo="error">{error}</Aviso>}
      <div className="space-y-1">
        <SelectorModelo tarea="traducir" />
        <button type="button" className="boton boton-primario" disabled={ocupado || enviando || faltaGuardar.length > 0}
          aria-describedby={faltaGuardar.length ? guarde.idFalta : undefined} onClick={() => void crear()}>
          {enviando ? t("creando") : t("crear", { idioma: t(`idiomas.${idioma as "es"}.corto`) })}
        </button>
        <LineaFalta id={guarde.idFalta} faltan={faltaGuardar} />
      </div>
    </section>
  );
}

export interface AjusteV {
  escena: string;
  acciones: ("acortada" | "lento" | "repite")[];
  velocidad?: number;
}
export interface InformeTraduccionV {
  de: { id: string; nombre: string };
  idioma: string;
  ajustes: AjusteV[];
  sinTraducir: string[];
}

/** Lo que hizo la traducción y qué conviene revisar, en palabras simples. */
export function InformeTraduccion({ informe, escenas }: { informe: InformeTraduccionV; escenas: { id: string; numero: number }[] }) {
  const t = useTranslations("paneles.traducir.informe");
  const tt = useTranslations("paneles.traducir");
  const nombre = IDIOMAS.some((x) => x.id === informe.idioma) ? tt(`idiomas.${informe.idioma as "es"}.corto`) : informe.idioma;
  const explicar = (a: AjusteV): string => {
    const partes: string[] = [];
    if (a.acciones.includes("acortada")) partes.push(t("acortada"));
    if (a.acciones.includes("repite")) partes.push(t("repite"));
    else if (a.acciones.includes("lento")) partes.push(t("lento", { velocidad: String(a.velocidad ?? "") }));
    const texto = partes.join("; ");
    return texto.charAt(0).toUpperCase() + texto.slice(1) + ".";
  };
  const numero = (id: string) => escenas.find((e) => e.id === id)?.numero;
  const revisar = informe.ajustes.filter((a) => a.acciones.includes("acortada") || a.acciones.includes("repite"));
  const lentas = informe.ajustes.filter((a) => !revisar.includes(a));
  return (
    <Aviso tipo={revisar.length || informe.sinTraducir.length ? "alerta" : "ok"}>
      <p>
        {t.rich("intro", { idioma: nombre, nombre: informe.de.nombre, a: (c) => <a className="underline" href={ruta(`/proyectos/${informe.de.id}`)}>{c}</a> })}
        {!revisar.length && !informe.sinTraducir.length && t("todoEntro")}
      </p>
      {(revisar.length > 0 || lentas.length > 0) && (
        <ul className="mt-2 list-disc space-y-1 pl-5">
          {[...revisar, ...lentas].map((a) => (
            <li key={a.escena}>
              <a className="underline" href={`#escena-${a.escena}`}>{t("escena", { numero: numero(a.escena) ?? a.escena })}</a>: {explicar(a)}
            </li>
          ))}
        </ul>
      )}
      {informe.sinTraducir.length > 0 && (
        <p className="mt-2">
          {t("sinTraducir", { lista: informe.sinTraducir.map((x) => `«${x}»`).join(", ") })}
        </p>
      )}
    </Aviso>
  );
}
