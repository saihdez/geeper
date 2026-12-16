"use client";
import { useState } from "react";
import { MAX_BYTES, MAX_IMAGENES, type Contexto } from "@/lib/shady/contexto";

type Imagen = NonNullable<Contexto["imagenes"]>[number];

function leerImagen(archivo: File): Promise<Imagen> {
  return new Promise((resolve, reject) => {
    const lector = new FileReader();
    lector.onerror = () => reject(new Error("No pude leer la imagen."));
    lector.onload = () => resolve({ tipo: archivo.type as Imagen["tipo"], datos: String(lector.result).split(",")[1]! });
    lector.readAsDataURL(archivo);
  });
}

export function useContextoShady(modelo: string, cambia: boolean, fallo: (mensaje: string | null) => void) {
  const codex = modelo.startsWith("chatgpt:");
  const admite = cambia || codex || modelo.startsWith("claude:");
  const [nivel, setNivel] = useState<Contexto["nivel"]>();
  const [imagenes, setImagenes] = useState<Imagen[]>([]);
  const [leyendo, setLeyendo] = useState(false);
  const extra = codex ? "xhigh" : modelo === "opus" || modelo === "claude:opus" ? "max" : undefined;
  const elegido = nivel === "max" || nivel === "xhigh" ? (nivel === extra ? nivel : undefined) : nivel;
  const incompatible = !admite && imagenes.length > 0;

  async function pegar(e: React.ClipboardEvent<HTMLTextAreaElement>) {
    const archivos = Array.from(e.clipboardData.files).filter((f) => f.type.startsWith("image/"));
    if (!archivos.length) return;
    e.preventDefault();
    if (!admite) return fallo("Elige Claude o ChatGPT para pegar imágenes.");
    if (leyendo) return;
    if (imagenes.length + archivos.length > MAX_IMAGENES) return fallo(`Puedes pegar hasta ${MAX_IMAGENES} imágenes.`);
    if (archivos.some((f) => !["image/png", "image/jpeg", "image/webp"].includes(f.type) || !f.size || f.size > MAX_BYTES)) {
      return fallo("Usa imágenes PNG, JPG o WebP de hasta 4,5 MB cada una.");
    }
    fallo(null);
    setLeyendo(true);
    try {
      const nuevas = await Promise.all(archivos.map(leerImagen));
      setImagenes((previas) => [...previas, ...nuevas]);
    } catch {
      fallo("No pude leer la imagen. Vuelve a copiarla.");
    } finally {
      setLeyendo(false);
    }
  }

  return {
    pegar,
    bloqueado: leyendo || incompatible,
    datos: admite ? { nivel: modelo === "claude:haiku" ? undefined : elegido, imagenes: imagenes.length ? imagenes : undefined } : {},
    limpiar: () => setImagenes((actuales) => actuales.filter((x) => !imagenes.includes(x))),
    selector: admite && modelo !== "claude:haiku" && (
      <select className="pastilla" aria-label="Nivel de razonamiento" title="Nivel de razonamiento" value={elegido ?? ""}
        onChange={(e) => setNivel((e.target.value || undefined) as Contexto["nivel"])}>
        <option value="">Nivel automático</option>
        <option value="low">Bajo</option>
        <option value="medium">Medio</option>
        <option value="high">Alto</option>
        {extra && <option value={extra}>{codex ? "Muy alto" : "Máximo"}</option>}
      </select>
    ),
    vista: (admite || incompatible) && (
      <div className="flex flex-wrap items-center gap-2 px-2 py-1 text-xs text-tenue">
        {imagenes.map((imagen, i) => (
          <button type="button" key={i} aria-label={`Quitar imagen ${i + 1}`} onClick={() => setImagenes((xs) => xs.filter((x) => x !== imagen))}
            className="flex items-center gap-1 rounded border border-borde pr-1">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img className="size-10 object-contain" alt="" src={`data:${imagen.tipo};base64,${imagen.datos}`} /> ×
          </button>
        ))}
        {incompatible ? "Quita las imágenes o elige Claude o ChatGPT." : leyendo ? "Leyendo…" : !imagenes.length && "Pega imágenes con Ctrl+V"}
      </div>
    ),
  };
}
