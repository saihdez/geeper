"use client";
import { useState, useSyncExternalStore } from "react";
import { useTranslations } from "next-intl";
import { MAX_BYTES, MAX_IMAGENES, type Contexto } from "@/lib/shady/contexto";

type Imagen = NonNullable<Contexto["imagenes"]>[number];

type Nivel = Contexto["nivel"];
const niveles = ["low", "medium", "high", "xhigh", "max"] as const;
const temporales = new Map<string, string>();
const eventoNivel = "geeper:shady:nivel";

function claveNivel(modelo: string) {
  // Claude usa «opus» para cambios y «claude:opus» para la charla.
  return `${eventoNivel}:${modelo.replace(/^claude:/, "")}`;
}

export function nivelActivo(modelo: string): Nivel {
  const clave = claveNivel(modelo);
  let valor = temporales.get(clave);
  if (valor === undefined) {
    try { valor = localStorage.getItem(clave) ?? ""; } catch { return undefined; }
  }
  if (modelo === "claude:haiku") return undefined;
  if (valor === "low" || valor === "medium" || valor === "high") return valor;
  if (valor === "xhigh" && modelo.startsWith("chatgpt:")) return valor;
  if (valor === "max" && (modelo === "opus" || modelo === "claude:opus")) return valor;
}

export function guardarNivel(modelo: string, nivel: Nivel) {
  const clave = claveNivel(modelo);
  try {
    if (nivel) localStorage.setItem(clave, nivel);
    else localStorage.removeItem(clave);
    temporales.delete(clave);
  } catch {
    temporales.set(clave, nivel ?? "");
  }
  window.dispatchEvent(new Event(eventoNivel));
}

function suscribirNivel(actualizar: () => void) {
  window.addEventListener(eventoNivel, actualizar);
  window.addEventListener("storage", actualizar);
  return () => {
    window.removeEventListener(eventoNivel, actualizar);
    window.removeEventListener("storage", actualizar);
  };
}

export function SelectorNivelModelo({ modelo, nivel }: { modelo: string; nivel: Nivel }) {
  const t = useTranslations("shady.contexto");
  return (
    <select className="pastilla" aria-label={t("nivelEtiqueta")} title={t("nivelEtiqueta")} value={nivel ?? ""}
      onChange={(e) => guardarNivel(modelo, (e.target.value || undefined) as Nivel)}>
      <option value="">{t("nivelAuto")}</option>
      {niveles.map((id) => {
        if (id === "xhigh" && !modelo.startsWith("chatgpt:")) return null;
        if (id === "max" && modelo !== "opus" && modelo !== "claude:opus") return null;
        return <option key={id} value={id}>{t(`niveles.${id}`)}</option>;
      })}
    </select>
  );
}

/** Por qué no se pueden pegar esos archivos (la clave de «contexto.pegar»), o null si sí. */
export function validarPegado(archivos: readonly Pick<File, "type" | "size">[], cantidad: number): "muchas" | "formato" | "peso" | null {
  if (!archivos.length) return null;
  if (cantidad + archivos.length > MAX_IMAGENES) return "muchas";
  if (archivos.some((f) => !["image/png", "image/jpeg", "image/webp"].includes(f.type) || !f.size)) {
    return "formato";
  }
  if (archivos.some((f) => f.size > MAX_BYTES)) return "peso";
  return null;
}

function leerImagen(archivo: File): Promise<Imagen> {
  return new Promise((resolve, reject) => {
    const lector = new FileReader();
    lector.onerror = () => reject(new Error("No pude leer la imagen."));
    lector.onload = () => resolve({ tipo: archivo.type as Imagen["tipo"], datos: String(lector.result).split(",")[1]! });
    lector.readAsDataURL(archivo);
  });
}

export function useContextoShady(modelo: string, cambia: boolean, fallo: (mensaje: string | null) => void) {
  const t = useTranslations("shady.contexto");
  const codex = modelo.startsWith("chatgpt:");
  const admite = cambia || codex || modelo.startsWith("claude:");
  const nivel = useSyncExternalStore(suscribirNivel, () => nivelActivo(modelo), () => undefined);
  const [imagenes, setImagenes] = useState<Imagen[]>([]);
  const [leyendo, setLeyendo] = useState(false);
  const incompatible = !admite && imagenes.length > 0;

  async function pegar(e: React.ClipboardEvent<HTMLTextAreaElement>) {
    const archivos = Array.from(e.clipboardData.files);
    if (!archivos.length) return;
    e.preventDefault();
    if (!admite) return fallo(t("eligeModelo"));
    if (leyendo) return;
    const error = validarPegado(archivos, imagenes.length);
    if (error) return fallo(t(`pegar.${error}`, { n: MAX_IMAGENES }));
    fallo(null);
    setLeyendo(true);
    try {
      const nuevas = await Promise.all(archivos.map(leerImagen));
      setImagenes((previas) => [...previas, ...nuevas]);
    } catch {
      fallo(t("noLeer"));
    } finally {
      setLeyendo(false);
    }
  }

  return {
    pegar,
    bloqueado: leyendo || incompatible,
    datos: admite ? { nivel, imagenes: imagenes.length ? imagenes : undefined } : {},
    limpiar: () => setImagenes((actuales) => actuales.filter((x) => !imagenes.includes(x))),
    // Los modelos sin niveles deciden solos cuánto pensar: se dice, para que siempre se vea el esfuerzo.
    selector: admite && modelo !== "claude:haiku" && modelo !== "haiku"
      ? <SelectorNivelModelo modelo={modelo} nivel={nivel} />
      : <span className="pastilla-sutil" title={t("nivelLibreTitulo")}>{t("nivelLibre")}</span>,
    vista: (admite || incompatible) && (
      <div className="flex flex-wrap items-center gap-2 px-2 py-1 text-xs text-tenue">
        {imagenes.map((imagen, i) => (
          <button type="button" key={i} aria-label={t("quitarImagen", { n: i + 1 })} onClick={() => setImagenes((xs) => xs.filter((x) => x !== imagen))}
            className="flex items-center gap-1 rounded border border-borde pr-1">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img className="size-10 object-contain" alt="" src={`data:${imagen.tipo};base64,${imagen.datos}`} /> ×
          </button>
        ))}
        {incompatible ? t("incompatible") : leyendo ? t("leyendo") : !imagenes.length && t("pegaImagenes")}
      </div>
    ),
  };
}
