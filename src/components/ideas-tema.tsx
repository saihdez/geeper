"use client";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { PRESETS } from "@/lib/presets";
import { postJson } from "./comun";
import { SelectorModelo } from "./selector-modelo";
import { usePerfil } from "./use-perfil";
import { UsarDatos } from "./usar-datos";
import { GuardarIdea } from "./mis-ideas";
import { componiendo } from "@/lib/teclado";

/**
 * «No sé de qué hablar» (ideas-tema.ts). Nada se busca solo: la persona ve qué palabras se envían a
 * YouTube, las cambia si quiere y pulsa. Mientras busca, el campo del tema sigue libre.
 */
export function IdeasTema({ escrito, plantilla, alElegir }: { escrito: string; plantilla: string; alElegir: (idea: string) => void }) {
  const t = useTranslations("compartido");
  const [usarDatos, setUsarDatos] = useState(true);
  const { perfil } = usePerfil();
  const [disponible, setDisponible] = useState(false);
  const [abierto, setAbierto] = useState(false);
  const [palabras, setPalabras] = useState("");
  const [estado, setEstado] = useState<{ cargando?: boolean; ideas?: string[]; error?: string }>({});

  useEffect(() => {
    let vivo = true;
    fetch("/api/ideas-tema")
      .then((r) => (r.ok ? (r.json() as Promise<{ disponible?: boolean }>) : null))
      .then((d) => vivo && setDisponible(!!d?.disponible))
      .catch(() => {});
    return () => {
      vivo = false;
    };
  }, []);
  if (!disponible) return null;

  const abrir = () => {
    setPalabras(escrito.trim() || (perfil && perfil.preset !== "generico" ? PRESETS[perfil.preset].nombre : ""));
    setAbierto(true);
  };
  const buscar = async () => {
    setEstado({ cargando: true });
    try {
      setEstado(await postJson<{ ideas: string[] }>("/api/ideas-tema", { consulta: palabras, plantilla, usarDatos }));
    } catch (e) {
      setEstado({ error: e instanceof Error ? e.message : String(e) });
    }
  };
  const corta = palabras.trim().length < 3;

  if (!abierto) {
    return <button type="button" className="mt-1 text-xs text-cyan-300 underline" onClick={abrir}>{t("noSeQue")}</button>;
  }
  return (
    <div className="mt-2 space-y-2 rounded-lg border border-borde p-3 text-sm">
      <label className="block">
        <span className="etiqueta">{t("buscoYoutube")}</span>
        {/* Enter busca; no envía el formulario del video. */}
        <input className="campo w-full" value={palabras} maxLength={80} placeholder={t("ejemploPalabras")}
          onChange={(e) => setPalabras(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== "Enter" || componiendo(e)) return;
            e.preventDefault();
            if (!corta && !estado.cargando) void buscar();
          }} />
      </label>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className="boton py-1 text-sm" disabled={corta || estado.cargando} onClick={() => void buscar()}>
          {estado.cargando ? t("buscando") : estado.ideas ? t("buscarOtraVez") : t("buscarIdeas")}
        </button>
        <SelectorModelo tarea="ideas-tema" />
        <Link className="text-xs text-cyan-300 underline" href={`/diagnostico?ver=hablan&tema=${encodeURIComponent(palabras.trim())}`}>{t("verGente")}</Link>
      </div>
      <UsarDatos para="temas" plantilla={plantilla} usar={usarDatos} alCambiar={setUsarDatos} />
      {estado.cargando && <p className="text-xs text-tenue" role="status">{t("mirando")}</p>}
      {estado.error && <p className="text-xs text-red-300" role="alert">{estado.error}</p>}
      {estado.ideas && (
        <div className="flex flex-wrap gap-2" role="group" aria-label={t("ideasTema")}>
          <span className="w-full text-xs text-tenue">{t("tocaTema")}</span>
          {estado.ideas.map((i) => (
            <span key={i} className="flex flex-col items-start gap-1">
              <button type="button" className="rounded border border-borde px-3 py-1 text-left hover:border-cyan-700" onClick={() => alElegir(i)}>{i}</button>
              <GuardarIdea texto={i} origen="temas" />
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
