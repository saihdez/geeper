"use client";
/** «Mejorar» de Música y voz: sube una grabación y la devuelve sin ruido y a buen volumen (voz-limpia.ts, sin tarjeta). */
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Aviso, pedir } from "./comun";

const TIPOS = ["voz", "volumen"] as const;

export function MejorarAudio({ alPedir }: { alPedir: () => void }) {
  const t = useTranslations("voces.crearAudio");
  const [archivo, setArchivo] = useState<File | null>(null);
  const [tipo, setTipo] = useState<(typeof TIPOS)[number]>("voz");
  const [enviando, setEnviando] = useState(false);
  const [fallo, setFallo] = useState<string | null>(null);

  async function enviar(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!archivo || enviando) return;
    const formulario = e.currentTarget;
    setEnviando(true);
    setFallo(null);
    const cuerpo = new FormData();
    cuerpo.append("archivo", archivo);
    cuerpo.append("tipo", tipo);
    try {
      await pedir("/api/audio/mejorar", { method: "POST", body: cuerpo });
      formulario.reset();
      setArchivo(null);
      alPedir();
    } catch (x) {
      setFallo((x as Error).message);
    } finally {
      setEnviando(false);
    }
  }

  return (
    <form onSubmit={(e) => void enviar(e)} className="space-y-4">
      <p className="text-sm text-tenue">{t("mejorarQue")}</p>
      <label className="block text-sm font-medium">{t("mejorarArchivo")}
        <input type="file" accept="audio/*,video/*" className="campo mt-1" onChange={(e) => setArchivo(e.target.files?.[0] ?? null)} />
      </label>
      <fieldset className="border-0 p-0">
        <legend className="mb-1.5 text-sm font-medium">{t("mejorarTipo")}</legend>
        <div className="flex flex-wrap gap-2">
          {TIPOS.map((x) => <button key={x} type="button" className="opcion" aria-pressed={tipo === x} onClick={() => setTipo(x)}>{t(`mejorarTipos.${x}`)}</button>)}
        </div>
      </fieldset>
      <button type="submit" className="boton boton-primario" disabled={!archivo || enviando}>{t("mejorarBoton")}</button>
      {fallo && <Aviso tipo="error">{fallo}</Aviso>}
    </form>
  );
}
