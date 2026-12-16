"use client";
/**
 * «Cuéntanos» (docs/OPINIONES.md): el cuadro para decir qué falló, una idea o una duda, sin salir de
 * Geeper y sin cuenta en ningún lado. Hay un solo cuadro, montado en el layout; cualquier botón lo abre
 * con `abrirCuentanos()`. El motor arma lo que acompaña al mensaje (versión, equipo) y lo limpia: aquí
 * sólo se manda lo que la persona escribe y en qué pantalla estaba.
 *
 * Piezas:
 * - `BotonCuentanos`: en la barra, siempre a la vista.
 * - `AvisarFallo`: «Avisar a Geeper de este fallo», con el fallo ya puesto. Un toque.
 * - `PreguntaAlTerminar`: «¿Quedó como querías?» 👍 / 👎 con un video terminado (como mucho una vez cada 5).
 * - `FranjaLoPediste`: «Lo que pediste ya está», una vez.
 * - `AjustesOpiniones`: el bloque de Sistema (qué se envía, qué no, no volver a preguntar).
 */
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { ES_WEB } from "@/lib/web";
import { pedir } from "./comun";
import { AvisoDictado, BotonDictar, useDictado } from "./dictado";

type TipoCuadro = "error" | "idea" | "duda";

interface Apertura {
  tipo?: TipoCuadro;
  /** El trabajo que falló: el motor le pone su tipo, etapa y error (limpios). */
  trabajoId?: string;
  /** Viene de 👎 al terminar un video. */
  valoracion?: "mal";
  /** Texto para empezar (por ejemplo, el error de una pantalla). */
  texto?: string;
}

/** Los mismos que `FORMATOS_ADJUNTO` de src/lib/opiniones.ts, por su extensión. */
const EXTENSIONES: Record<string, string> = { md: "md", markdown: "md", txt: "txt", text: "txt", json: "json", csv: "csv", yaml: "yaml", yml: "yaml", toml: "toml", xml: "xml", html: "html", htm: "html", log: "log" };
/** Un archivo de texto más grande que esto no es un plan: es otra cosa. */
const MAX_BYTES_ADJUNTO = 1024 * 1024;
const ACEPTA = Object.keys(EXTENSIONES).map((e) => `.${e}`).join(",");

interface Adjunto {
  nombre: string;
  formato: string;
  texto: string;
}

/** Lee el archivo como texto, o dice en palabras simples por qué no se puede. */
export async function leerAdjunto(archivo: File): Promise<Adjunto> {
  const ext = archivo.name.split(".").pop()?.toLowerCase() ?? "";
  const formato = EXTENSIONES[ext];
  if (!formato) throw new Error("Por ahora sólo puedo leer archivos de texto, como .md, .txt, .json, .csv o .html. Si es un Word o un PDF, guárdalo como texto o copia lo importante en el mensaje.");
  if (archivo.size > MAX_BYTES_ADJUNTO) throw new Error("Ese archivo es muy grande. Sube uno de menos de 1 MB, o copia sólo la parte importante.");
  const texto = await archivo.text();
  if (texto.includes("\u0000")) throw new Error("Ese archivo no parece de texto. Prueba con un .md o un .txt.");
  if (!texto.trim()) throw new Error("Ese archivo está vacío.");
  return { nombre: archivo.name, formato, texto };
}

/** Lo que entra en el cuadro de texto (`MAX_TEXTO` de src/lib/opiniones.ts) y lo que se manda de un archivo. */
const MAX_TEXTO_CUADRO = 4000;
const MAX_ADJUNTO_ENVIADO = 20_000;

/**
 * Al pegar algo que no entra en el cuadro: en vez de cortarlo sin avisar, lo pegado entero va como archivo
 * (.md) y en el cuadro queda lo que ya había, o el título de lo pegado. null si entra o si ya hay archivo.
 */
export function repartirPegado(actual: string, pegado: string, hayAdjunto: boolean): { texto: string; adjunto: Adjunto; cortado: boolean } | null {
  if (hayAdjunto || actual.length + pegado.length <= MAX_TEXTO_CUADRO) return null;
  const titulo = pegado.split("\n").map((l) => l.replace(/^[#>*\-\s]+/, "").trim()).find(Boolean) ?? "";
  return {
    texto: actual.trim() ? actual : titulo.slice(0, 300),
    adjunto: { nombre: "Texto pegado.md", formato: "md", texto: pegado },
    cortado: pegado.length > MAX_ADJUNTO_ENVIADO,
  };
}

const EVENTO = "geeper:cuentanos";

export function abrirCuentanos(a: Apertura = {}) {
  window.dispatchEvent(new CustomEvent<Apertura>(EVENTO, { detail: a }));
}

export interface MensajeOpinion {
  clave: string;
  creado: string;
  tipo: "error" | "idea" | "duda" | "gusto" | "voto" | "uso";
  texto: string;
  estado: "pendiente" | "recibida" | "en-lista" | "hecha" | "descartada";
  publico?: number;
  version?: string;
  motivo?: string;
  avisado: boolean;
  /** Llevó un archivo (su formato). */
  adjunto?: string;
}

export interface ResumenOpiniones {
  mensajes: MensajeOpinion[];
  ajustes: { preguntarAlTerminar: boolean; conteos: boolean };
  votos: number[];
  pendientes: number;
  envioApagado: boolean;
}

interface Respuesta {
  mensaje: MensajeOpinion;
  enviado: boolean;
  envioApagado: boolean;
}

/** Lo que el motor devuelve en «Ver lo que se envía». */
interface Previa {
  opinion: {
    texto: string;
    contacto?: string;
    adjunto?: { formato: string; texto: string };
    contexto: { version: string; plataforma: string; modo: string; pantalla?: string; tarjeta?: string; trabajo?: { tipo: string; etapa: string; error: string }; valoracion?: string };
  };
}

export const enviarOpinion = (cuerpo: Record<string, unknown>, previa = false) =>
  pedir<Respuesta & Previa>(`/api/opiniones${previa ? "?vista=previa" : ""}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...cuerpo, ...(ES_WEB ? { web: true } : {}) }) });

const cambiarAjustes = (cuerpo: Record<string, unknown>) =>
  pedir<ResumenOpiniones & { preguntar: boolean }>("/api/opiniones", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify(cuerpo) });

/** Qué decirle a la persona después de enviar. Nunca un error por falta de conexión. */
/** Qué pasó con lo enviado, como clave de «opiniones.enviado». */
export function claveEnviado(r: Pick<Respuesta, "enviado" | "envioApagado">): "apagado" | "enviado" | "guardado" {
  return r.envioApagado ? "apagado" : r.enviado ? "enviado" : "guardado";
}

export function textoEnviado(r: Pick<Respuesta, "enviado" | "envioApagado">): string {
  return { apagado: "Lo guardé en esta computadora. El envío está apagado, así que no sale de aquí.", enviado: "¡Gracias! Ya nos llegó. Verás cómo avanza en «Ideas y pedidos».", guardado: "Lo guardé. Se envía solo cuando haya conexión." }[claveEnviado(r)];
}

const OPCIONES: { tipo: TipoCuadro; titulo: string; ayuda: string; ejemplo: string }[] = [
  { tipo: "error", titulo: "Algo no funcionó", ayuda: "Qué intentabas hacer y qué pasó.", ejemplo: "Quise crear el video y se quedó en «Armando» mucho rato." },
  { tipo: "idea", titulo: "Tengo una idea", ayuda: "Qué te gustaría que Geeper hiciera.", ejemplo: "Que pueda elegir el color de los subtítulos." },
  { tipo: "duda", titulo: "Tengo una duda", ayuda: "Lo que no te quedó claro.", ejemplo: "¿Cómo pongo mi logo en todos los videos?" },
];

const NOMBRE_PLATAFORMA: Record<string, string> = { windows: "Windows", mac: "Mac", linux: "Linux", wsl: "Windows (con Linux)" };
const NOMBRE_MODO: Record<string, string> = { escritorio: "app de escritorio", web: "Geeper en la web", dev: "versión de desarrollo" };

/** Lo que sale de la PC, en palabras: una línea por cosa. */
export function lineasPrevia(o: Previa["opinion"]): { que: string; valor: string }[] {
  const c = o.contexto;
  return [
    { que: "Tu mensaje", valor: o.texto || "(vacío)" },
    ...(o.adjunto ? [{ que: `Tu archivo (.${o.adjunto.formato})`, valor: o.adjunto.texto.length > 1500 ? `${o.adjunto.texto.slice(0, 1500)}…\n(y ${(o.adjunto.texto.length - 1500).toLocaleString("es")} caracteres más)` : o.adjunto.texto }] : []),
    ...(o.contacto ? [{ que: "Cómo te avisamos (no se publica)", valor: o.contacto }] : []),
    { que: "Versión de Geeper", valor: c.version },
    { que: "Equipo", valor: [NOMBRE_PLATAFORMA[c.plataforma] ?? c.plataforma, NOMBRE_MODO[c.modo] ?? c.modo, c.tarjeta].filter(Boolean).join(" · ") },
    ...(c.pantalla ? [{ que: "Pantalla", valor: c.pantalla }] : []),
    ...(c.trabajo ? [{ que: "El fallo", valor: [c.trabajo.etapa, c.trabajo.error].filter(Boolean).join(" — ") || c.trabajo.tipo }] : []),
    ...(c.valoracion ? [{ que: "¿Quedó como querías?", valor: c.valoracion === "bien" ? "Sí" : "No" }] : []),
  ];
}

export function DialogoOpinion() {
  const ruta = usePathname() ?? "/";
  const dialogo = useRef<HTMLDialogElement>(null);
  const idTexto = useId();
  const idContacto = useId();
  const idTitulo = useId();
  const selector = useRef<HTMLInputElement>(null);
  const [abierto, setAbierto] = useState(false);
  const [tipo, setTipo] = useState<TipoCuadro | null>(null);
  const [apertura, setApertura] = useState<Apertura>({});
  const [texto, setTexto] = useState("");
  const campoTexto = useRef<HTMLTextAreaElement>(null);
  const [contacto, setContacto] = useState("");
  const [adjunto, setAdjunto] = useState<Adjunto | null>(null);
  const [avisoPegado, setAvisoPegado] = useState<string | null>(null);
  const [previa, setPrevia] = useState<Previa["opinion"] | null>(null);
  const voz = useDictado({ valor: texto, cambiar: (v) => { setTexto(v); setPrevia(null); }, campo: campoTexto, max: 4000 });
  const [enviando, setEnviando] = useState(false);
  const [hecho, setHecho] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const abrir = (e: Event) => {
      const a = (e as CustomEvent<Apertura>).detail ?? {};
      setApertura(a);
      setTipo(a.tipo ?? null);
      setTexto(a.texto ?? "");
      setAdjunto(null);
      setAvisoPegado(null);
      setPrevia(null);
      setHecho(null);
      setError(null);
      setAbierto(true);
    };
    window.addEventListener(EVENTO, abrir);
    return () => window.removeEventListener(EVENTO, abrir);
  }, []);

  useEffect(() => {
    const d = dialogo.current;
    if (!d) return;
    if (abierto && !d.open) d.showModal();
    if (!abierto && d.open) d.close();
  }, [abierto]);

  const cerrar = useCallback(() => setAbierto(false), []);

  const cuerpo = () => ({
    tipo: tipo ?? "idea",
    texto,
    ...(contacto.trim() ? { contacto: contacto.trim() } : {}),
    ...(adjunto ? { adjunto: { formato: adjunto.formato, texto: adjunto.texto } } : {}),
    pantalla: ruta,
    ...(apertura.trabajoId ? { trabajoId: apertura.trabajoId } : {}),
    ...(apertura.valoracion ? { valoracion: apertura.valoracion } : {}),
  });

  async function verPrevia() {
    if (previa) return setPrevia(null);
    setError(null);
    try {
      setPrevia((await enviarOpinion(cuerpo(), true)).opinion);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    setEnviando(true);
    setError(null);
    try {
      const r = await enviarOpinion(cuerpo());
      setHecho(textoEnviado(r));
      setTexto("");
      setAdjunto(null);
      setPrevia(null);
      window.dispatchEvent(new Event("geeper:opiniones"));
    } catch (e) {
      // Sólo llega aquí si el motor de esta PC no responde, o si falta escribir algo.
      setError(e instanceof Error ? e.message : "No pude guardarlo. Prueba otra vez en un momento.");
    } finally {
      setEnviando(false);
    }
  }

  async function elegirArchivo(e: React.ChangeEvent<HTMLInputElement>) {
    const archivo = e.target.files?.[0];
    e.target.value = "";
    if (!archivo) return;
    setError(null);
    setPrevia(null);
    try {
      setAdjunto(await leerAdjunto(archivo));
    } catch (err) {
      setError(err instanceof Error ? err.message : "No pude leer ese archivo.");
    }
  }

  const opcion = OPCIONES.find((o) => o.tipo === tipo);
  return (
    <dialog ref={dialogo} onClose={cerrar} onClick={(e) => { if (e.target === e.currentTarget) cerrar(); }} aria-labelledby={idTitulo}
      className="m-auto w-[min(34rem,calc(100vw-2rem))] rounded-lg border border-borde bg-slate-900 p-0 text-slate-100 shadow-2xl backdrop:bg-black/60">
      {abierto && (
        <div className="max-h-[85dvh] space-y-4 overflow-y-auto p-5">
          <div className="flex items-start gap-3">
            <h2 id={idTitulo} className="flex-1 text-lg font-semibold">{hecho ? "Listo" : "Cuéntanos"}</h2>
            <button type="button" className="boton py-1" onClick={cerrar} aria-label="Cerrar">✕</button>
          </div>

          {hecho ? (
            <>
              <p role="status">{hecho}</p>
              <div className="flex flex-wrap gap-2">
                <button type="button" className="boton boton-primario" onClick={cerrar}>Cerrar</button>
                <Link href="/opiniones" className="boton" onClick={cerrar}>Ver mis mensajes</Link>
              </div>
            </>
          ) : !tipo ? (
            <>
              <p className="text-sm text-tenue">Tu mensaje llega a quienes hacen Geeper. No hace falta ninguna cuenta.</p>
              <div className="grid gap-2">
                {OPCIONES.map((o) => (
                  <button key={o.tipo} type="button" className="tarjeta p-3 text-left hover:bg-white/5" onClick={() => setTipo(o.tipo)}>
                    <span className="block font-medium">{o.titulo}</span>
                    <span className="block text-sm text-tenue">{o.ayuda}</span>
                  </button>
                ))}
              </div>
              <p className="text-sm"><Link href="/opiniones" className="underline" onClick={cerrar}>Ver lo que ya pediste y lo que otros piden</Link></p>
            </>
          ) : (
            <form className="space-y-3" onSubmit={(e) => void enviar(e)}>
              <p className="text-sm">
                <span className="font-medium">{opcion?.titulo}</span>{" "}
                {!apertura.tipo && <button type="button" className="text-tenue underline" onClick={() => { setTipo(null); setPrevia(null); }}>Cambiar</button>}
              </p>
              {apertura.trabajoId && <p className="text-sm text-tenue">Ya va el detalle del fallo: no hace falta que lo copies.</p>}
              <div className="space-y-1">
                <label htmlFor={idTexto} className="text-sm">{apertura.valoracion ? "¿Qué no quedó como querías?" : opcion?.ayuda}{apertura.trabajoId ? " (opcional)" : ""}</label>
                <textarea ref={campoTexto} id={idTexto} autoFocus className="campo min-h-28 w-full" maxLength={4000} value={texto} placeholder={opcion?.ejemplo}
                  onChange={(e) => { setTexto(e.target.value); setPrevia(null); }}
                  onPaste={(e) => {
                    const c = e.currentTarget;
                    const sinSeleccion = c.value.slice(0, c.selectionStart) + c.value.slice(c.selectionEnd);
                    const r = repartirPegado(sinSeleccion, e.clipboardData.getData("text"), !!adjunto);
                    if (!r) return;
                    e.preventDefault();
                    setTexto(r.texto);
                    setAdjunto(r.adjunto);
                    setPrevia(null);
                    setAvisoPegado(`Era muy largo para el cuadro: lo pusimos entero como archivo adjunto.${r.cortado ? " Se mandan las primeras 20.000 letras." : ""} Si quieres, escribe arriba en pocas palabras qué pides.`);
                  }} />
                {texto.length > MAX_TEXTO_CUADRO - 500 && (
                  <p className="text-xs text-tenue tabular-nums">{texto.length.toLocaleString("es")} de {MAX_TEXTO_CUADRO.toLocaleString("es")} letras. Si necesitas más, adjúntalo como archivo.</p>
                )}
                {avisoPegado && adjunto && <p className="text-xs text-sky-300" role="status">{avisoPegado}</p>}
              </div>
              <div className="space-y-1">
                <input ref={selector} type="file" accept={ACEPTA} className="sr-only" tabIndex={-1} aria-hidden="true" onChange={(e) => void elegirArchivo(e)} />
                {adjunto ? (
                  <p className="flex flex-wrap items-center gap-2 text-sm">
                    <span className="min-w-0 [overflow-wrap:anywhere]">📎 {adjunto.nombre}</span>
                    <button type="button" className="text-tenue underline" onClick={() => { setAdjunto(null); setPrevia(null); }}>Quitar</button>
                  </p>
                ) : (
                  <button type="button" className="boton py-1 text-sm" onClick={() => selector.current?.click()}>Adjuntar un archivo</button>
                )}
                <p className="text-xs text-tenue">
                  {tipo === "idea" ? "¿Ya tienes tu idea escrita paso a paso? Súbela (.md o .txt) y la usamos para planear cómo hacerla." : "Opcional: un archivo de texto (.md, .txt…) con más detalle, o el registro de un fallo."} El nombre del archivo no se envía.
                </p>
              </div>
              <div className="space-y-1">
                <label htmlFor={idContacto} className="text-sm">¿Cómo te avisamos? <span className="text-tenue">(opcional)</span></label>
                <input id={idContacto} className="campo w-full" maxLength={200} value={contacto} autoComplete="email" placeholder="Tu correo o tu usuario, si quieres que te respondamos"
                  onChange={(e) => { setContacto(e.target.value); setPrevia(null); }} />
                <p className="text-xs text-tenue">Sólo lo vemos nosotros. Nunca se publica.</p>
              </div>
              {error && <p className="rounded border border-red-800 bg-red-950/50 px-3 py-2 text-sm" role="alert">{error}</p>}
              <div className="flex flex-wrap items-center gap-2">
                <BotonDictar {...voz.boton} disabled={enviando} />
                <button type="submit" className="boton boton-primario" disabled={enviando}>{enviando ? "Enviando…" : "Enviar"}</button>
                <button type="button" className="text-sm text-tenue underline" aria-expanded={!!previa} onClick={() => void verPrevia()}>Ver lo que se envía</button>
              </div>
              <AvisoDictado aviso={voz.aviso} />
              {previa && (
                <div className="tarjeta space-y-2 p-3 text-sm">
                  <p className="text-tenue">Esto es todo lo que sale de tu computadora. Las carpetas, nombres de archivos, correos y claves se cambian por ‹…›. No van tus videos, ni tus proyectos, ni tus cuentas.</p>
                  <dl className="space-y-1">
                    {lineasPrevia(previa).map((l) => (
                      <div key={l.que} className="[overflow-wrap:anywhere]"><dt className="inline text-tenue">{l.que}: </dt><dd className="inline whitespace-pre-wrap">{l.valor}</dd></div>
                    ))}
                  </dl>
                </div>
              )}
            </form>
          )}
        </div>
      )}
    </dialog>
  );
}

/** «Cuéntanos» en la barra de la izquierda. */
export function BotonCuentanos({ alAbrir }: { alAbrir?: () => void }) {
  const t = useTranslations("opiniones");
  return (
    <button type="button" className="panel-enlace w-full" onClick={() => { alAbrir?.(); abrirCuentanos(); }}>
      <svg viewBox="0 0 24 24" aria-hidden="true" className="h-5 w-5 shrink-0 fill-none stroke-current" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
        <path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12Z" />
      </svg>
      <span className="panel-nombre">{t("boton")}</span>
    </button>
  );
}

const CLAVE_AVISADOS = "geeper.opiniones.fallos-avisados";

function yaAvisado(id: string): boolean {
  try {
    return (JSON.parse(localStorage.getItem(CLAVE_AVISADOS) ?? "[]") as string[]).includes(id);
  } catch {
    return false;
  }
}

function marcarAvisado(id: string) {
  try {
    const lista = (JSON.parse(localStorage.getItem(CLAVE_AVISADOS) ?? "[]") as string[]).filter((x) => x !== id);
    localStorage.setItem(CLAVE_AVISADOS, JSON.stringify([...lista, id].slice(-100)));
  } catch {
    // Sin almacenamiento: el botón vuelve a aparecer al recargar, nada más.
  }
}

/**
 * «Avisar a Geeper de este fallo»: un toque y sale, con el fallo ya puesto (del trabajo, o el texto de
 * una pantalla que falló). Después ofrece «Contar más».
 */
export function AvisarFallo({ trabajoId, texto, className = "boton" }: { trabajoId?: string; texto?: string; className?: string }) {
  const t = useTranslations("opiniones");
  const ruta = usePathname() ?? "/";
  const clave = trabajoId ?? `pantalla:${texto ?? ""}`;
  const [estado, setEstado] = useState<"listo" | "enviando" | "hecho">(() => (typeof window !== "undefined" && yaAvisado(clave) ? "hecho" : "listo"));
  const [aviso, setAviso] = useState<string | null>(null);

  async function avisar() {
    setEstado("enviando");
    try {
      const r = await enviarOpinion({ tipo: "error", texto: trabajoId ? "" : (texto ?? ""), pantalla: ruta, ...(trabajoId ? { trabajoId } : {}) });
      marcarAvisado(clave);
      setAviso(t(`enviado.${claveEnviado(r)}`));
      setEstado("hecho");
    } catch {
      // Sin motor no se puede ni guardar: que lo cuente con el cuadro.
      setEstado("listo");
      abrirCuentanos({ tipo: "error", trabajoId, texto });
    }
  }

  if (estado === "hecho") {
    return (
      <span className="inline-flex flex-wrap items-center gap-2 text-sm text-emerald-300" role="status">
        {aviso ?? t("yaAvisaste")}
        <button type="button" className="text-tenue underline" onClick={() => abrirCuentanos({ tipo: "error", trabajoId, texto })}>{t("contarMas")}</button>
      </span>
    );
  }
  return (
    <button type="button" className={className} disabled={estado === "enviando"} title={t("avisarAyuda")} onClick={() => void avisar()}>
      {estado === "enviando" ? t("avisando") : t("avisarFallo")}
    </button>
  );
}

/**
 * «¿Quedó como querías?» al terminar un video. El motor decide si toca (como mucho una vez cada 5 videos,
 * nunca con algo trabajando, y no si la persona pidió no volver a preguntar).
 */
export function PreguntaAlTerminar({ videoId }: { videoId: string }) {
  const [mostrar, setMostrar] = useState(false);
  const [gracias, setGracias] = useState<string | null>(null);

  useEffect(() => {
    let vivo = true;
    cambiarAjustes({ videoTerminado: videoId })
      .then((r) => vivo && setMostrar(r.preguntar))
      .catch(() => undefined);
    return () => {
      vivo = false;
    };
  }, [videoId]);

  if (gracias) return <p className="text-sm text-tenue" role="status">{gracias}</p>;
  if (!mostrar) return null;

  async function valorar(v: "bien" | "mal") {
    setGracias("¡Gracias!");
    try {
      await enviarOpinion({ tipo: "gusto", valoracion: v, pantalla: "/proyectos/[id]" });
    } catch {
      // No es grave: era sólo una valoración.
    }
    if (v === "mal") abrirCuentanos({ tipo: "error", valoracion: "mal" });
  }

  return (
    <div className="flex flex-wrap items-center gap-2 text-sm" role="group" aria-label="¿Quedó como querías?">
      <span>¿Quedó como querías?</span>
      <button type="button" className="boton py-1" aria-label="Sí, quedó bien" onClick={() => void valorar("bien")}>👍</button>
      <button type="button" className="boton py-1" aria-label="No, algo no quedó bien" onClick={() => void valorar("mal")}>👎</button>
      <button type="button" className="text-xs text-tenue underline"
        onClick={() => { setGracias("Listo, no volveremos a preguntar. Puedes cambiarlo en Sistema."); void cambiarAjustes({ preguntarAlTerminar: false }).catch(() => undefined); }}>
        No volver a preguntar
      </button>
    </div>
  );
}

/** Corta un texto largo para mostrarlo en una línea. */
export const resumir = (t: string, max = 80) => (t.length > max ? `${t.slice(0, max - 1)}…` : t);

/** «Lo que pediste ya está»: una franja, una sola vez por pedido. */
export function FranjaLoPediste() {
  const [hechos, setHechos] = useState<MensajeOpinion[]>([]);

  useEffect(() => {
    let vivo = true;
    pedir<ResumenOpiniones>("/api/opiniones")
      .then((r) => {
        const nuevos = r.mensajes.filter((m) => m.estado === "hecha" && !m.avisado);
        if (!vivo || !nuevos.length) return;
        setHechos(nuevos);
        // Se marca al mostrarla: no vuelve a salir aunque la persona no la cierre.
        void cambiarAjustes({ avisado: nuevos.map((m) => m.clave) }).catch(() => undefined);
      })
      .catch(() => undefined);
    return () => {
      vivo = false;
    };
  }, []);

  if (!hechos.length) return null;
  const primero = hechos[0]!;
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-0 z-50 flex justify-center px-4 pb-4">
      <div role="status" className="pointer-events-auto flex w-full max-w-3xl flex-wrap items-center gap-2 rounded-lg border border-emerald-800 bg-emerald-950 px-3 py-2 text-sm shadow-lg">
        <p className="min-w-0 flex-1">
          Lo que pediste ya está{primero.version ? ` en la versión ${primero.version}` : ""}: «{resumir(primero.texto || "tu pedido")}»
          {hechos.length > 1 ? ` y ${hechos.length - 1} más` : ""}.
        </p>
        <Link href="/opiniones" className="boton py-1" onClick={() => setHechos([])}>Ver</Link>
        <button type="button" className="boton py-1" onClick={() => setHechos([])} aria-label="Cerrar el aviso">✕</button>
      </div>
    </div>
  );
}

/** El bloque «Tus opiniones» de Sistema. */
export function AjustesOpiniones() {
  const [datos, setDatos] = useState<ResumenOpiniones | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    pedir<ResumenOpiniones>("/api/opiniones").then(setDatos).catch((e: unknown) => setError(e instanceof Error ? e.message : String(e)));
  }, []);

  async function cambiar(cuerpo: Record<string, unknown>) {
    try {
      setDatos(await cambiarAjustes(cuerpo));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }

  return (
    <section className="tarjeta space-y-2 p-3 text-sm" aria-labelledby="tus-opiniones">
      <h2 id="tus-opiniones" className="font-medium">Tus opiniones</h2>
      <p className="text-tenue">
        Con «Cuéntanos» nos llega lo que escribes, la versión de Geeper, tu sistema y tu tarjeta de video, y en qué pantalla
        estabas. <strong className="font-medium text-slate-200">Nunca</strong> tus videos, tus proyectos, los nombres de tus archivos ni tus cuentas.
        Nada se envía sin que pulses «Enviar».
      </p>
      {datos?.envioApagado && <p className="text-amber-200">El envío está apagado en esta computadora: los mensajes se guardan aquí y no salen.</p>}
      {datos && datos.pendientes > 0 && !datos.envioApagado && <p className="text-tenue">{datos.pendientes === 1 ? "Un mensaje espera" : `${datos.pendientes} mensajes esperan`} a que haya conexión.</p>}
      {datos && (
        <div className="space-y-1">
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={datos.ajustes.preguntarAlTerminar} onChange={(e) => void cambiar({ preguntarAlTerminar: e.target.checked })} />
            Preguntar «¿Quedó como querías?» de vez en cuando al terminar un video
          </label>
        </div>
      )}
      {error && <p className="text-red-300" role="alert">{error}</p>}
      <p><Link href="/opiniones" className="underline">Ver tus mensajes e ideas</Link></p>
    </section>
  );
}
