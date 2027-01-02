"use client";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { leerBorradorDemo, MAX_CARACTERES_DEMO, segundosEstimados } from "@/lib/demo-web";
import { dejarGrabacion, grabacionLista } from "@/lib/grabacion-lista";
import { Aviso, postJson, useSondeo, LineaFalta } from "./comun";
import { Grabador } from "./grabador";

interface Plantilla {
  slug: string;
  nombre: string;
}

/** Ejemplo visual de cada estilo: la tarjeta inclinada (3D) o derecha con un acercamiento en el clic. */
function Muestra({ estilo, vertical }: { estilo: "3d" | "plano"; vertical: boolean }) {
  const tarjeta = vertical ? "h-20 w-10" : "h-12 w-20";
  return (
    <div className="flex h-28 items-center justify-center rounded-lg border border-borde bg-fondo" style={{ perspective: "260px" }} aria-hidden>
      <div className={`${tarjeta} relative rounded-md bg-slate-100 shadow-2xl`}
        style={estilo === "3d" ? { transform: "rotateX(16deg) rotateY(-20deg) rotateZ(1deg)" } : undefined}>
        <div className="mx-1.5 mt-1.5 h-1.5 w-2/3 rounded bg-slate-400" />
        <div className="mx-1.5 mt-1 h-1 w-1/2 rounded bg-slate-300" />
        <div className="mx-1.5 mt-1.5 h-2 w-1/3 rounded bg-acento" />
        {estilo === "plano" && <div className="absolute -bottom-1 -right-1 h-5 w-5 rounded-full border-2 border-white/90" />}
      </div>
    </div>
  );
}

/** Lo que falta para poder enviar (UX-31), como claves de «demo.falta»: va debajo del botón apagado. */
export type FaltaDemo = "grabacion" | "link" | "linkPagina" | "voz" | "estilo";

export function faltaDemo(o: { url: string; linkOk: boolean; largo: number; plantilla: string; cargando?: boolean; fuente?: "link" | "grabacion"; archivo?: boolean }): FaltaDemo[] {
  const falta: FaltaDemo[] = [];
  if (o.fuente === "grabacion") {
    // Con grabación el link es opcional (sólo nombra el proyecto); si se escribe, que esté completo.
    if (!o.archivo) falta.push("grabacion");
    if (o.url.trim() && !o.linkOk) falta.push("link");
  } else if (!o.url.trim()) falta.push("linkPagina");
  else if (!o.linkOk) falta.push("link");
  if (o.largo < 3) falta.push("voz");
  // Mientras llegan los estilos no se cuenta como faltante (si no, parpadea un momento).
  if (!o.plantilla && !o.cargando) falta.push("estilo");
  return falta;
}

export function FormDemo() {
  const t = useTranslations("demo");
  const tNuevo = useTranslations("nuevo");
  const router = useRouter();
  const params = useSearchParams();
  const { datos } = useSondeo<{ plantillas: Plantilla[] }>("/api/plantillas", 60_000);
  // «Cambiar el link» de un video que falló vuelve aquí con lo que se había escrito (UX-17).
  const [borrador] = useState(() => leerBorradorDemo(params));
  const [url, setUrl] = useState(borrador.url ?? "");
  const [formato, setFormato] = useState<"9:16" | "16:9">(borrador.formato ?? "9:16");
  const [estilo, setEstilo] = useState<"3d" | "plano">(borrador.estilo ?? "3d");
  const [texto, setTexto] = useState(borrador.texto ?? "");
  const [plantilla, setPlantilla] = useState(borrador.plantilla ?? "");
  const [propio, setPropio] = useState(borrador.propio ?? false);
  const [fuente, setFuente] = useState<"link" | "grabacion">(borrador.fuente ?? "link");
  // Puede venir recién hecha de «Grabar la pantalla»; se usa una vez.
  const [archivo, setArchivo] = useState<File | null>(grabacionLista);
  useEffect(() => dejarGrabacion(null), []);
  const [subida, setSubida] = useState<number | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const seg = segundosEstimados(texto);
  const largo = texto.trim().length;
  const plantillaElegida = (plantilla && (!datos || datos.plantillas.some((p) => p.slug === plantilla)) ? plantilla : datos?.plantillas[0]?.slug) || "";
  const linkOk = /^(https?:\/\/)?[^\s/]+\.[^\s]{2,}/i.test(url.trim());
  const linkMal = !linkOk && url.trim().length > 0;
  const faltan = faltaDemo({ url, linkOk, largo, plantilla: plantillaElegida, cargando: !datos, fuente, archivo: !!archivo }).map((k) => t(`falta.${k}`));
  const conGrabacion = fuente === "grabacion";

  /** La grabación va como cuerpo del pedido, en flujo y con barra de avance (como en Clips). */
  function subirGrabacion(f: File) {
    const q = new URLSearchParams({ nombre: f.name, url: url.trim(), formato, estilo, texto, plantilla: plantillaElegida, propio: propio ? "1" : "0" });
    const x = new XMLHttpRequest();
    x.open("POST", `/api/demos/grabacion?${q.toString()}`);
    x.upload.onprogress = (ev) => ev.lengthComputable && setSubida(ev.loaded / ev.total);
    const fallo = (m: string) => {
      setSubida(null);
      setError(m);
      setEnviando(false);
    };
    x.onload = () => {
      try {
        const r = JSON.parse(x.responseText) as { proyecto?: { id: string }; error?: string };
        if (x.status >= 400 || !r.proyecto) fallo(r.error ?? t("noRecibi"));
        else router.push(`/proyectos/${r.proyecto.id}`);
      } catch {
        fallo(x.status === 413 ? t("muyGrande") : t("noRecibi"));
      }
    };
    x.onerror = () => fallo(t("seCorto"));
    setSubida(0);
    x.send(f);
  }

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    setEnviando(true);
    setError(null);
    if (conGrabacion && archivo) return subirGrabacion(archivo);
    try {
      const r = await postJson<{ proyecto: { id: string } }>("/api/demos", { url: url.trim(), formato, estilo, texto, plantilla: plantillaElegida, propio });
      router.push(`/proyectos/${r.proyecto.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setEnviando(false);
    }
  }

  function seleccionGrabacion() {
    return (
      <section>
        <h2 className="mb-2 font-medium">{t("paso1")}</h2>
        <fieldset className="mb-3">
          <legend className="etiqueta">{t("comoMostrar")}</legend>
          <div className="grid gap-2 sm:grid-cols-2">
            {([["link", t("fuenteLink"), t("fuenteLinkDesc")], ["grabacion", t("fuenteGrab"), t("fuenteGrabDesc")]] as const).map(([v, nombre, desc]) => (
              <label key={v} className="opcion-tarjeta p-2">
                <input type="radio" name="demo-fuente" value={v} checked={fuente === v} onChange={() => setFuente(v)} className="sr-only" />
                <span className="block text-sm font-medium">{nombre}</span>
                <span className="block text-xs text-tenue">{desc}</span>
              </label>
            ))}
          </div>
        </fieldset>
        {conGrabacion && (
          <div className="mb-3 space-y-2">
            <p className="etiqueta">{t("tuGrabacion")}</p>
            {!archivo && <><p className="text-xs text-tenue">{t("grabDesc")}</p><Grabador sinSonido alTerminar={setArchivo} /></>}
            {/* El control del navegador dice «Choose File» en inglés: va oculto y se usa este botón. */}
            <div className="flex flex-wrap items-center gap-3">
              <label className="boton cursor-pointer focus-within:ring-2 focus-within:ring-sky-400">
                {archivo ? t("elegirOtra") : t("elegir")}
                <input id="demo-grabacion" type="file" accept="video/*,.mp4,.mov,.webm,.mkv,.m4v" className="sr-only"
                  onChange={(e) => setArchivo(e.target.files?.[0] ?? null)} />
              </label>
              <span className="min-w-0 break-all text-sm text-tenue">{archivo ? `«${archivo.name}»` : t("ninguna")}</span>
            </div>
            {archivo && <p className="text-xs text-tenue">{t("sinSonido")}</p>}
            <details className="text-xs text-tenue">
              <summary className="cursor-pointer">{t("comoGrabo")}</summary>
              <ul className="mt-1 list-disc space-y-1 pl-5">
                <li>{t("grabWindows")}</li>
                <li>{t("grabMac")}</li>
                <li>{t("grabTelefono")}</li>
                <li>{t("grabDespacio")}</li>
              </ul>
            </details>
          </div>
        )}
        <label className="etiqueta" htmlFor="demo-url">{conGrabacion ? t("linkOpcional") : t("link")}</label>
        <input id="demo-url" className="campo" inputMode="url" autoComplete="url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://tuproducto.com" required={!conGrabacion}
          aria-invalid={linkMal || undefined} aria-describedby={linkMal ? "demo-url-error" : undefined} style={linkMal ? { borderColor: "#f87171" } : undefined} />
        {linkMal && <p id="demo-url-error" className="mt-1 text-xs text-red-400">{t("linkMal")}</p>}
        <label className="mt-2 flex items-start gap-2 text-sm">
          <input type="checkbox" className="mt-1" checked={propio} onChange={(e) => setPropio(e.target.checked)} />
          <span>{t("esMio")}
            <span className="block text-xs text-tenue">{t("esMioAyuda")}</span>
          </span>
        </label>
      </section>
    );
  }

  function opcionesVideo() {
    return (
      <section>
        <h2 className="mb-2 font-medium">{t("paso2")}</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <fieldset>
            <legend className="etiqueta">{tNuevo("forma")}</legend>
            <div className="flex flex-wrap gap-2">
              {([["9:16", t("vertical")], ["16:9", t("horizontal")]] as const).map(([f, nombre]) => (
                <label key={f} className="opcion">
                  <input type="radio" name="demo-formato" value={f} checked={formato === f} onChange={() => setFormato(f)} className="sr-only" />
                  {nombre}
                </label>
              ))}
            </div>
            {!conGrabacion && <p className="mt-1 text-xs text-tenue">{formato === "9:16" ? t("celular") : t("computadora")}</p>}
          </fieldset>
          <div>
            <label className="etiqueta" htmlFor="demo-plantilla">{t("estilo")}</label>
            <select id="demo-plantilla" className="campo" value={plantillaElegida} onChange={(e) => setPlantilla(e.target.value)}>
              {datos?.plantillas.map((p) => <option key={p.slug} value={p.slug}>{p.nombre}</option>)}
            </select>
          </div>
        </div>
        <fieldset className="mt-4">
          <legend className="etiqueta">{t("movimiento")}</legend>
          <div className="grid gap-3 sm:grid-cols-2">
            {([
              ["3d", t("cine"), conGrabacion ? t("cineGrab") : t("cineLink")],
              ["plano", t("sencillo"), conGrabacion ? t("sencilloGrab") : t("sencilloLink")],
            ] as const).map(([v, nombre, desc]) => (
              <label key={v} className="opcion-tarjeta p-2">
                <input type="radio" name="demo-estilo" value={v} checked={estilo === v} onChange={() => setEstilo(v)} className="sr-only" />
                <Muestra estilo={v} vertical={formato === "9:16"} />
                <span className="mt-2 block text-sm font-medium">{nombre}</span>
                <span className="block text-xs text-tenue">{desc}</span>
              </label>
            ))}
          </div>
        </fieldset>
      </section>
    );
  }

  function confirmacion() {
    return (
      <div className="space-y-1">
        <button className="boton boton-primario" disabled={enviando || faltan.length > 0 || !plantillaElegida} aria-describedby={faltan.length ? "demo-falta" : undefined}>
          {subida !== null ? t("subiendo", { n: Math.round(subida * 100) }) : enviando ? t("creando") : t("crear")}
        </button>
        <LineaFalta id="demo-falta" faltan={faltan} />
      </div>
    );
  }

  return (
    <form onSubmit={enviar} className="space-y-6">
      <p className="text-sm text-tenue">
        {conGrabacion ? t("introGrabacion") : t("introLink")}
      </p>

      {seleccionGrabacion()}

      {opcionesVideo()}

      <section>
        <h2 className="mb-2 font-medium">{t("paso3")}</h2>
        <label className="etiqueta" htmlFor="demo-texto">{t("escribelo")}</label>
        <textarea id="demo-texto" className="campo min-h-28" value={texto} maxLength={MAX_CARACTERES_DEMO} onChange={(e) => setTexto(e.target.value)}
          placeholder={t("placeholder")} required />
        <p className={`mt-1 text-xs ${seg > 45 ? "text-red-400" : "text-tenue"}`}>
          {largo === 0 ? t("duraVoz") : `${t("segundos", { n: Math.max(1, Math.round(seg)) })}${seg < 6 ? t("muyCorto") : seg > 35 ? t("largo") : ""} · ${largo}/${MAX_CARACTERES_DEMO}`}
        </p>
      </section>

      {error && <Aviso tipo="error">{error}</Aviso>}
      {confirmacion()}
      <p className="text-xs text-tenue">{t("despues")}</p>
    </form>
  );
}
