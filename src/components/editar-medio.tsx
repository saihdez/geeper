"use client";
/**
 * «Abrir en…» de la Biblioteca (/biblioteca/editar?m=<token>&n=<nombre>): el editor de Media que le toca a la
 * imagen, el audio o el video, a pantalla completa y con el archivo ya cargado. Lo que se exporta vuelve a la
 * Biblioteca como una copia (el original no cambia); el archivo de trabajo del editor se descarga.
 */
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { ruta } from "@/lib/web";
import { useAppCraft, FaltaApp } from "./instalar-app";
import { pedir } from "./comun";
import { pulsarAtajo } from "./abrir-filmcraft";

/** El editor de cada clase de archivo (lo de antes de la barra en su tipo). */
const EDITORES = {
  image: { app: "photocraft", nombre: "PhotoCraft", categoria: "imagenes" },
  audio: { app: "soundcraft", nombre: "SoundCraft", categoria: "audio" },
  video: { app: "filmcraft", nombre: "FilmCraft", categoria: "videos" },
} as const;
type Clase = keyof typeof EDITORES;

const MAX = 512 * 1024 * 1024;
/** Lo exportado que la Biblioteca sabe guardar; lo demás (el proyecto del editor) se descarga. */
const PARA_LA_BIBLIOTECA = /\.(png|jpe?g|webp|wav|mp3|mp4|webm|mov)$/i;
const EXTENSION: Record<string, string> = { jpeg: "jpg", mpeg: "mp3", quicktime: "mov" };

type Ventana = Window & typeof globalThis;

function descargar(nombre: string, datos: Blob) {
  const url = URL.createObjectURL(datos);
  const a = document.createElement("a");
  a.href = url;
  a.download = nombre;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/** Una transferencia con el archivo, del tipo que espera la ventana del editor. */
function transferencia(w: Ventana, archivo: File) {
  const datos = new w.DataTransfer();
  datos.items.add(new w.File([archivo], archivo.name, { type: archivo.type }));
  return datos;
}

/** Suelta el archivo sobre el lienzo del editor, como si se arrastrara. False si el editor todavía no escucha. */
function soltar(w: Ventana, lienzo: HTMLCanvasElement, archivo: File): boolean {
  const { width, height } = lienzo.getBoundingClientRect();
  const evento = (tipo: string) => new w.DragEvent(tipo, { dataTransfer: transferencia(w, archivo), cancelable: true, clientX: width / 2, clientY: height / 2 });
  // Quien acepta archivos cancela el «dragover»: así se sabe que ya arrancó.
  if (lienzo.dispatchEvent(evento("dragover"))) return false;
  lienzo.dispatchEvent(evento("drop"));
  return true;
}

/**
 * Para PhotoCraft, que al soltarle una imagen la abre y además la pone encima como otra capa: se le pide «Abrir»
 * (Ctrl+O) y se contesta su selector con el archivo. Se llama hasta que devuelve true.
 */
function abrirConSelector(w: Ventana, lienzo: HTMLCanvasElement, archivo: File): boolean {
  const marca = lienzo.dataset;
  if (marca.geeper === "abierto") return true;
  if (!marca.geeper) {
    marca.geeper = "esperando";
    const original = w.HTMLInputElement.prototype.click;
    w.HTMLInputElement.prototype.click = function () {
      if (this.type !== "file") return original.call(this);
      w.HTMLInputElement.prototype.click = original;
      marca.geeper = "abierto";
      this.files = transferencia(w, archivo).files;
      this.dispatchEvent(new w.Event("change", { bubbles: true }));
    };
  }
  pulsarAtajo(w, lienzo, "o");
  return false;
}

export function EditarMedio() {
  const t = useTranslations("media.editarMedio");
  const params = useSearchParams();
  const token = params.get("m") ?? "";
  const titulo = params.get("n")?.trim() || t("sinNombre");
  const marco = useRef<HTMLIFrameElement>(null);
  const [archivo, setArchivo] = useState<File | null>(null);
  const [estado, setEstado] = useState(() => t("preparando"));
  const [error, setError] = useState<string | null>(null);
  const sucio = useRef(false);

  const clase = archivo?.type.split("/")[0] as Clase | undefined;
  const editor = clase ? EDITORES[clase] : null;
  const app = useAppCraft(editor?.app ?? null);
  const instalada = Boolean(app.app?.instalada);

  useEffect(() => {
    let vivo = true;
    (async () => {
      const r = await fetch(ruta(`/api/biblioteca/${encodeURIComponent(token)}`));
      const tipo = r.headers.get("content-type") ?? "";
      if (!r.ok || !(tipo.split("/")[0]! in EDITORES)) throw new Error(t("noSeAbre"));
      if (Number(r.headers.get("content-length")) > MAX) throw new Error(t("pesaMucho"));
      const sub = tipo.split("/")[1]!;
      const datos = await r.blob();
      const nombre = titulo.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, " ").slice(0, 60).trim();
      if (vivo) setArchivo(new File([datos], `${nombre}.${EXTENSION[sub] ?? sub}`, { type: tipo }));
    })().catch((e: Error) => vivo && setError(e.message));
    return () => { vivo = false; };
  }, [token, titulo, t]);

  useEffect(() => {
    const salir = (e: BeforeUnloadEvent) => { if (sucio.current) e.preventDefault(); };
    addEventListener("beforeunload", salir);
    return () => removeEventListener("beforeunload", salir);
  }, []);

  useEffect(() => {
    if (!instalada || !archivo || !editor) return;
    const w = marco.current?.contentWindow as Ventana | null | undefined;
    if (!w) return;
    const abierto = () => setEstado(t(editor.app === "filmcraft" ? "abiertoVideo" : "abierto", { editor: editor.nombre }));

    /** Lo que el editor entrega: lo exportado va a la Biblioteca; si no se puede guardar, se descarga para no perderlo. */
    async function recibir(nombre: string, leer: Promise<Blob>) {
      sucio.current = false;
      try {
        const datos = await leer;
        if (!PARA_LA_BIBLIOTECA.test(nombre)) {
          descargar(nombre, datos);
          setEstado(t("descargado", { nombre }));
          return;
        }
        setEstado(t("guardando"));
        const f = new FormData();
        f.append("archivo", datos, nombre);
        f.append("nombre", t("copia", { nombre: titulo }));
        f.append("de", token);
        await pedir("/api/biblioteca", { method: "POST", body: f }).catch((e: Error) => { descargar(nombre, datos); throw e; });
        setError(null);
        setEstado(t("guardado"));
      } catch (e) {
        setError(t("noSeGuardo", { mensaje: (e as Error).message }));
      }
    }

    // FilmCraft tiene su propio acuerdo con la página que lo muestra (HOSTING.md); los demás descargan con un enlace.
    async function alMensaje(e: MessageEvent) {
      if (e.origin !== location.origin || e.source !== w) return;
      const d = (e.data ?? {}) as { type?: string; name?: string; bytes?: ArrayBuffer; error?: string };
      if (d.type === "filmcraft:ready") {
        const bytes = await archivo!.arrayBuffer();
        w!.postMessage({ type: "filmcraft:open", name: archivo!.name, bytes }, location.origin, [bytes]);
        abierto();
      } else if (d.type === "filmcraft:failed") setError(t("noArranco", { editor: editor!.nombre, mensaje: d.error ?? "" }));
      else if (d.type === "filmcraft:save" && d.name && d.bytes) void recibir(d.name, Promise.resolve(new Blob([d.bytes])));
    }
    function alClic(e: MouseEvent) {
      const a = (e.target as Element | null)?.closest?.("a");
      if (!a?.download || !a.href.startsWith("blob:")) return;
      // El proyecto del editor se descarga como siempre: con eso ya no se pierde nada.
      sucio.current = false;
      if (!PARA_LA_BIBLIOTECA.test(a.download)) return;
      e.preventDefault();
      void recibir(a.download, fetch(a.href).then((r) => r.blob()));
    }
    const tocado = () => { sucio.current = true; };

    let escuchado: Ventana["document"] | undefined;
    const quitar = () => {
      escuchado?.removeEventListener("click", alClic, true);
      for (const x of ["pointerdown", "keydown"]) escuchado?.removeEventListener(x, tocado, true);
    };
    if (editor.app === "filmcraft") addEventListener("message", alMensaje);
    // El documento del marco cambia al cargar: se escucha en el que quede.
    const desde = Date.now();
    let cargado = editor.app === "filmcraft";
    const entregar = editor.app === "photocraft" ? abrirConSelector : soltar;
    const espera = setInterval(() => {
      if (w.document !== escuchado && w.document.querySelector("canvas")) {
        quitar();
        escuchado = w.document;
        escuchado.addEventListener("click", alClic, true);
        for (const x of ["pointerdown", "keydown"]) escuchado.addEventListener(x, tocado, true);
      }
      const lienzo = w.document.querySelector("canvas");
      if (!cargado && lienzo && entregar(w, lienzo, archivo)) {
        cargado = true;
        abierto();
      }
      if (cargado && escuchado) clearInterval(espera);
      else if (Date.now() - desde > 90_000) {
        clearInterval(espera);
        setError(t("noArranco", { editor: editor.nombre, mensaje: "" }));
      }
    }, 1000);
    return () => {
      clearInterval(espera);
      quitar();
      removeEventListener("message", alMensaje);
    };
  }, [instalada, archivo, editor, titulo, token, t]);

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-[#1b1b1b]">
      <div className="flex min-h-10 shrink-0 flex-wrap items-center gap-x-3 gap-y-1 border-b border-borde bg-fondo px-3 py-1 text-sm">
        <Link href={editor ? `/biblioteca?c=${editor.categoria}` : "/biblioteca"} className="text-tenue hover:text-white" onClick={(e) => {
          if (sucio.current && !confirm(t("confirmarSalir"))) e.preventDefault();
        }}>{t("volver")}</Link>
        {editor && <span className="font-medium">{editor.nombre}</span>}
        <span className="min-w-0 truncate text-tenue">{titulo}</span>
        {!error && <span className="text-xs text-tenue" role="status">{estado}</span>}
        {error && <span className="text-xs text-red-300" role="alert">{error}</span>}
      </div>
      {editor && instalada && (
        <iframe ref={marco} title={editor.nombre} className="w-full flex-1 border-0" allow="clipboard-read; clipboard-write; fullscreen"
          src={ruta(`/craft/${editor.app}/index.html${{ photocraft: "", soundcraft: "?empty", filmcraft: "?host=parent" }[editor.app]}`)} />
      )}
      {editor && !instalada && <FaltaApp nombre={editor.nombre} estado={app} />}
    </div>
  );
}
