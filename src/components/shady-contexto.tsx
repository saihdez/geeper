"use client";
import { esModeloLibre } from "@/servicios/shady/texto";
import { useRef, useState, useSyncExternalStore } from "react";
import { useTranslations } from "next-intl";
import { MAX_BYTES, MAX_IMAGENES, type Contexto } from "@/servicios/shady/contexto";
import { ACEPTA_ADJUNTO, prepararAdjunto, type AdjuntoCharla } from "@/servicios/shady/charla";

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

/** Los niveles de esfuerzo que admite un modelo: «Muy alto» sólo ChatGPT y «Máximo» sólo Opus. */
export function nivelesDe(modelo: string): NonNullable<Nivel>[] {
  if (modelo === "claude:haiku" || modelo === "haiku") return [];
  return niveles.filter((id) => (id !== "xhigh" || modelo.startsWith("chatgpt:")) && (id !== "max" || modelo === "opus" || modelo === "claude:opus"));
}

/** Modo rápido: ChatGPT (velocidad «fast» de Codex) y Claude Code con Opus o Fable. «auto» sólo al cambiar repos (es Claude Code). */
export function admiteRapido(modelo: string, cambia: boolean): boolean {
  return modelo.startsWith("chatgpt:") || /^(claude:)?(opus|fable)$/.test(modelo) || (cambia && modelo === "auto");
}

const claveRapido = (modelo: string) => `geeper:shady:rapido:${modelo.replace(/^claude:/, "")}`;
function rapidoActivo(modelo: string): boolean {
  const clave = claveRapido(modelo);
  const temporal = temporales.get(clave);
  if (temporal !== undefined) return temporal === "1";
  try { return localStorage.getItem(clave) === "1"; } catch { return false; }
}
export function guardarRapido(modelo: string, activo: boolean) {
  const clave = claveRapido(modelo);
  try {
    if (activo) localStorage.setItem(clave, "1");
    else localStorage.removeItem(clave);
    temporales.delete(clave);
  } catch {
    temporales.set(clave, activo ? "1" : "");
  }
  window.dispatchEvent(new Event(eventoNivel));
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

/** Qué es un archivo pegado: imagen, archivo de texto o código (se adjunta), video u otro que no se puede leer. */
export function tipoPegado(archivo: Pick<File, "type" | "name">): "imagen" | "texto" | "video" | "otro" {
  if (archivo.type.startsWith("image/")) return "imagen";
  if (archivo.type.startsWith("video/")) return "video";
  const extension = archivo.name.toLowerCase().match(/\.[a-z0-9]+$/)?.[0];
  return extension && ACEPTA_ADJUNTO.split(",").includes(extension) ? "texto" : "otro";
}

/**
 * `adjuntar`: si se pasa, un archivo de texto o código pegado se adjunta a la charla (como con el «+»).
 * En «Automático» se pueden pegar imágenes: el servicio las manda a un modelo que las ve (src/servicios/shady/enrutador.ts).
 */
export function useContextoShady(modelo: string, cambia: boolean, fallo: (mensaje: string | null) => void, adjuntar?: (a: AdjuntoCharla) => void) {
  const t = useTranslations("shady.contexto");
  const codex = modelo.startsWith("chatgpt:");
  // Nemotron y los de esta PC deciden solos cuánto pensar y no ven imágenes.
  const admite = cambia ? !esModeloLibre(modelo) : codex || modelo.startsWith("claude:");
  const ven = admite || modelo === "auto";
  const nivel = useSyncExternalStore(suscribirNivel, () => nivelActivo(modelo), () => undefined);
  const puedeRapido = admiteRapido(modelo, cambia);
  const rapido = useSyncExternalStore(suscribirNivel, () => puedeRapido && rapidoActivo(modelo), () => false);
  const [imagenes, setImagenes] = useState<Imagen[]>([]);
  const [leyendo, setLeyendo] = useState(false);
  const [vista, setVista] = useState<Imagen | null>(null);
  const ventana = useRef<HTMLDialogElement>(null);
  const incompatible = !ven && imagenes.length > 0;

  async function pegar(e: React.ClipboardEvent<HTMLTextAreaElement>) {
    const pegados = Array.from(e.clipboardData.files);
    if (!pegados.length) return;
    e.preventDefault();
    const tipos = pegados.map(tipoPegado);
    if (tipos.includes("video")) return fallo(t("video"));
    if (tipos.includes("otro")) return fallo(t("otroArchivo"));
    const texto = pegados.find((_, i) => tipos[i] === "texto");
    if (texto) {
      if (!adjuntar) return fallo(t("otroArchivo"));
      if (texto.size > 1024 * 1024) return fallo(t("textoGrande"));
      const a = prepararAdjunto(texto.name, await texto.text());
      if (!a) return fallo(t("textoVacio"));
      fallo(null);
      adjuntar(a);
    }
    const archivos = pegados.filter((_, i) => tipos[i] === "imagen");
    if (!archivos.length) return;
    if (!ven) return fallo(t("eligeModelo"));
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

  function selectorNivel() {
    return admite && modelo !== "claude:haiku" && modelo !== "haiku"
      ? <SelectorNivelModelo modelo={modelo} nivel={nivel} />
      : <span className="pastilla-sutil" title={t("nivelLibreTitulo")}>{t("nivelLibre")}</span>;
  }

  return {
    pegar,
    bloqueado: leyendo || incompatible,
    datos: admite ? { nivel, ...(rapido ? { rapido: true } : {}), imagenes: imagenes.length ? imagenes : undefined } : ven && imagenes.length ? { imagenes } : {},
    /** Para el menú del modelo: el esfuerzo y el modo rápido de este modelo, y cómo cambiarlos. */
    ajustes: {
      nivel,
      niveles: admite ? nivelesDe(modelo) : [],
      cambiarNivel: (n: Nivel) => guardarNivel(modelo, n),
      rapido,
      puedeRapido,
      cambiarRapido: (activo: boolean) => guardarRapido(modelo, activo),
    },
    limpiar: () => setImagenes((actuales) => actuales.filter((x) => !imagenes.includes(x))),
    // Los modelos sin niveles deciden solos cuánto pensar: se dice, para que siempre se vea el esfuerzo.
    selector: selectorNivel(),
    vista: (ven || incompatible) && (
      <div className={`flex flex-wrap items-center gap-2 text-xs text-tenue ${imagenes.length || incompatible || leyendo ? "px-2 py-1" : ""}`}>
        {imagenes.map((imagen, i) => (
          <span key={i} className="flex items-center rounded border border-borde">
            <button type="button" aria-label={t("verImagen", { n: i + 1 })} className="rounded-l"
              onClick={() => { setVista(imagen); ventana.current?.showModal(); }}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img className="size-10 object-contain" alt="" src={`data:${imagen.tipo};base64,${imagen.datos}`} />
            </button>
            <button type="button" aria-label={t("quitarImagen", { n: i + 1 })} className="grid size-10 place-items-center rounded-r hover:text-texto"
              onClick={() => setImagenes((xs) => xs.filter((x) => x !== imagen))}>×</button>
          </span>
        ))}
        {incompatible ? t("incompatible") : leyendo && t("leyendo")}
        <dialog ref={ventana} onClose={() => setVista(null)} aria-label={t("imagenPegada")}
          onClick={(e) => { if (e.target === e.currentTarget) ventana.current?.close(); }}
          className="ventana max-h-[92vh] max-w-[96vw] p-0">
          {/* Un botón y no un <form method="dialog">: esto va dentro del formulario del mensaje. */}
          <div className="flex justify-end p-1">
            <button type="button" className="grid size-10 place-items-center rounded text-lg" aria-label={t("cerrarImagen")} onClick={() => ventana.current?.close()}>×</button>
          </div>
          {vista && (
            // eslint-disable-next-line @next/next/no-img-element
            <img className="max-h-[80vh] max-w-[92vw] object-contain px-3 pb-3" alt={t("imagenPegada")} src={`data:${vista.tipo};base64,${vista.datos}`} />
          )}
        </dialog>
      </div>
    ),
  };
}
