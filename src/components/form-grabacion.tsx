"use client";
/** «Tu grabación, editada sola»: elegir el video y el ritmo; lo demás ya viene listo. */
import { useLocale, useTranslations } from "next-intl";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { dejarGrabacion, grabacionLista } from "@/lib/grabacion-lista";
import { IDS_RITMO, PARTES, type Parte, type Ritmo } from "@/lib/ritmo-grabacion";
import { Aviso, Barra, LineaFalta, useSondeo } from "./comun";
import { subirVideo } from "./subir-video";
import { useRecordar } from "./use-recordar";

type Eleccion = Ritmo | "ejemplo";

export function FormGrabacion() {
  const t = useTranslations("grabar.editar");
  const tg = useTranslations("grabar");
  const tn = useTranslations("nuevo");
  const router = useRouter();
  const { datos: estilos } = useSondeo<{ plantillas: { slug: string; nombre: string }[] }>("/api/plantillas", 60_000);
  const { datos: aprendido } = useSondeo<{ sobran: Parte[] }>("/api/grabacion", 60_000);
  // Puede venir recién hecha de «Grabar la pantalla»; se usa una vez.
  const [archivo, setArchivo] = useState<File | null>(grabacionLista);
  useEffect(() => dejarGrabacion(null), []);
  const [ritmo, setRitmo] = useRecordar<Eleccion>("geeper:grabacion:ritmo", "agil");
  const [formato, setFormato] = useRecordar<"9:16" | "16:9">("geeper:grabacion:formato", "9:16");
  const [plantilla, setPlantilla] = useRecordar("geeper:grabacion:estilo", "");
  const [idioma, setIdioma] = useRecordar("geeper:grabacion:idioma", useLocale());
  const [ejemplo, setEjemplo] = useState("");
  const [titulo, setTitulo] = useState("");
  /** Lo que se apagó a mano; mientras no se toque, manda lo aprendido. */
  const [elegidas, setElegidas] = useState<Parte[] | null>(null);
  const [encima, setEncima] = useState(false);
  const [subida, setSubida] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  const sobran = aprendido?.sobran ?? [];
  const sin = elegidas ?? sobran;
  const estilo = estilos?.plantillas.find((p) => p.slug === plantilla)?.slug ?? estilos?.plantillas[0]?.slug ?? "";
  const enlaceOk = /^https?:\/\/[^\s/]+\.[^\s]+$/i.test(ejemplo.trim());
  const faltan = [...(archivo ? [] : [t("falta.video")]), ...(ritmo === "ejemplo" && !enlaceOk ? [t("falta.enlace")] : [])];
  const ocupado = subida !== null;

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    if (!archivo || faltan.length || !estilo) return;
    setError(null);
    setSubida(0);
    const q = new URLSearchParams({ nombre: archivo.name, formato, plantilla: estilo, titulo: titulo.trim(), idioma, ...(ritmo === "ejemplo" ? { ejemplo: ejemplo.trim() } : { ritmo }) });
    sin.forEach((x) => q.append("sin", x));
    try {
      const r = await subirVideo<{ proyecto: { id: string } }>(`/api/grabacion?${q}`, archivo, setSubida, { recibir: tg("fallas.recibir"), corte: tg("fallas.corte") });
      router.push(`/proyectos/${r.proyecto.id}`);
    } catch (err) {
      setError((err as Error).message);
      setSubida(null);
    }
  }

  function elegirVideo() {
    return (
      <section>
        <h2 className="mb-2 font-medium">{t("paso1")}</h2>
        <label className={`flex cursor-pointer flex-col items-center gap-1 rounded-[10px] border border-dashed p-6 text-center focus-within:ring-2 focus-within:ring-sky-400 max-sm:p-4 ${encima ? "border-sky-400" : "border-borde"}`}
          onDragOver={(e) => { e.preventDefault(); setEncima(true); }}
          onDragLeave={() => setEncima(false)}
          onDrop={(e) => { e.preventDefault(); setEncima(false); const f = e.dataTransfer.files[0]; if (f && !ocupado) setArchivo(f); }}>
          <span className="max-w-full break-all text-sm font-medium">{archivo ? archivo.name : t("elegir")}</span>
          <span className="text-xs text-tenue">{archivo ? t("cambiar") : t("elegirAyuda")}</span>
          <input type="file" accept="video/*,.mp4,.mov,.webm,.mkv,.m4v" className="sr-only" disabled={ocupado}
            onChange={(e) => { const f = e.target.files?.[0]; if (f) setArchivo(f); }} />
        </label>
        {!archivo && <Link href="/grabar" className="mt-2 inline-block text-xs text-acento hover:underline">{t("grabarAhora")}</Link>}
      </section>
    );
  }

  function elegirRitmo() {
    return (
      <fieldset>
        <legend className="mb-2 font-medium">{t("paso2")}</legend>
        <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
          {([...IDS_RITMO, "ejemplo"] as const).map((r) => (
            <label key={r} className="opcion-tarjeta p-3 max-sm:p-2">
              <input type="radio" name="grabacion-ritmo" checked={ritmo === r} onChange={() => setRitmo(r)} className="sr-only" />
              <span className="block text-sm font-medium">{t(`ritmos.${r}.titulo`)}</span>
              <span className="block text-xs text-tenue">{t(`ritmos.${r}.desc`)}</span>
            </label>
          ))}
        </div>
        {ritmo === "ejemplo" && (
          <label className="mt-3 block">
            <span className="etiqueta">{t("enlace")}</span>
            <input className="campo" type="url" inputMode="url" value={ejemplo} onChange={(e) => setEjemplo(e.target.value)} placeholder="https://" />
            <span className="mt-1 block text-xs text-tenue">{t("enlaceAyuda")}</span>
          </label>
        )}
      </fieldset>
    );
  }

  function ajustes() {
    return (
      <details className="tarjeta p-3">
        <summary className="cursor-pointer text-sm font-medium">{tn("ajustes")}</summary>
        <div className="mt-3 grid gap-4 sm:grid-cols-2">
          <fieldset>
            <legend className="etiqueta">{tn("forma")}</legend>
            <div className="flex flex-wrap gap-2">
              {(["9:16", "16:9"] as const).map((f) => (
                <label key={f} className="opcion">
                  <input type="radio" name="grabacion-forma" checked={formato === f} onChange={() => setFormato(f)} className="sr-only" />
                  {t(f === "9:16" ? "vertical" : "horizontal")}
                </label>
              ))}
            </div>
          </fieldset>
          <fieldset>
            <legend className="etiqueta">{t("idioma")}</legend>
            <div className="flex flex-wrap gap-2">
              {(["es", "en"] as const).map((x) => (
                <label key={x} className="opcion">
                  <input type="radio" name="grabacion-idioma" checked={idioma === x} onChange={() => setIdioma(x)} className="sr-only" />
                  {t(`idiomas.${x}`)}
                </label>
              ))}
            </div>
          </fieldset>
          <label>
            <span className="etiqueta">{tn("estiloCanal")}</span>
            <select className="campo" value={estilo} onChange={(e) => setPlantilla(e.target.value)}>
              {estilos?.plantillas.map((p) => <option key={p.slug} value={p.slug}>{p.nombre}</option>)}
            </select>
          </label>
          <label>
            <span className="etiqueta">{t("tituloVideo")}</span>
            <input className="campo" value={titulo} maxLength={80} onChange={(e) => setTitulo(e.target.value)} placeholder={t("tituloEjemplo")} />
          </label>
          <fieldset className="sm:col-span-2">
            <legend className="etiqueta">{t("agregar")}</legend>
            <div className="flex flex-wrap gap-x-5 gap-y-2">
              {PARTES.map((x) => (
                <label key={x} className="flex min-h-8 items-center gap-2 text-sm">
                  <input type="checkbox" checked={!sin.includes(x)} onChange={(e) => setElegidas(e.target.checked ? sin.filter((y) => y !== x) : [...sin, x])} />
                  {t(`partes.${x}`)}
                </label>
              ))}
            </div>
          </fieldset>
        </div>
      </details>
    );
  }

  return (
    <form onSubmit={(e) => void enviar(e)} className="space-y-6 max-lg:space-y-4">
      <p className="text-sm text-tenue">{t("intro")}</p>
      {elegirVideo()}
      {elegirRitmo()}
      {!elegidas && sobran.length > 0 && <Aviso tipo="info">{t("aprendido", { partes: sobran.map((x) => t(`partes.${x}`).toLocaleLowerCase()).join(", ") })}</Aviso>}
      {ajustes()}
      {ocupado && <Barra valor={subida} etiqueta={tg("subiendo")} />}
      {error && <Aviso tipo="error">{error}</Aviso>}
      <div className="space-y-1">
        <button className="boton boton-primario" disabled={ocupado || faltan.length > 0 || !estilo} aria-describedby={faltan.length ? "grabacion-falta" : undefined}>{t("crear")}</button>
        <LineaFalta id="grabacion-falta" faltan={faltan} />
      </div>
      <p className="text-xs text-tenue">{t("despues")}</p>
    </form>
  );
}
