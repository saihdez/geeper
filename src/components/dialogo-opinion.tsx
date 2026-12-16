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
import type { Traductor } from "@/i18n/ajustes";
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
export async function leerAdjunto(archivo: File, t: Traductor<"ajustes.dialogoOpinion">): Promise<Adjunto> {
  const ext = archivo.name.split(".").pop()?.toLowerCase() ?? "";
  const formato = EXTENSIONES[ext];
  if (!formato) throw new Error(t("errores.noEsTexto"));
  if (archivo.size > MAX_BYTES_ADJUNTO) throw new Error(t("errores.muyGrande"));
  const texto = await archivo.text();
  if (texto.includes("\u0000")) throw new Error(t("errores.noParece"));
  if (!texto.trim()) throw new Error(t("errores.vacio"));
  return { nombre: archivo.name, formato, texto };
}

/** El nombre del archivo que se arma al pegar un texto largo; en pantalla se dice en el idioma de la interfaz. */
export const NOMBRE_PEGADO = "Texto pegado.md";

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
    adjunto: { nombre: NOMBRE_PEGADO, formato: "md", texto: pegado },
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

export function textoEnviado(r: Pick<Respuesta, "enviado" | "envioApagado">, t: Traductor<"opiniones">): string {
  return t(`enviado.${claveEnviado(r)}`);
}

const TIPOS_CUADRO: TipoCuadro[] = ["error", "idea", "duda"];

/** Lo que sale de la PC, en palabras: una línea por cosa. */
export function lineasPrevia(o: Previa["opinion"], t: Traductor<"ajustes.dialogoOpinion">): { que: string; valor: string }[] {
  const c = o.contexto;
  const plataforma = ["windows", "mac", "linux", "wsl"].includes(c.plataforma) ? t(`plataforma.${c.plataforma as "windows"}`) : c.plataforma;
  const modo = ["escritorio", "web", "dev"].includes(c.modo) ? t(`modo.${c.modo as "web"}`) : c.modo;
  return [
    { que: t("previa.mensaje"), valor: o.texto || t("previa.vacio") },
    ...(o.adjunto ? [{ que: t("previa.archivo", { extension: o.adjunto.formato }), valor: o.adjunto.texto.length > 1500 ? t("previa.archivoMas", { inicio: o.adjunto.texto.slice(0, 1500), n: o.adjunto.texto.length - 1500 }) : o.adjunto.texto }] : []),
    ...(o.contacto ? [{ que: t("previa.contacto"), valor: o.contacto }] : []),
    { que: t("previa.version"), valor: c.version },
    { que: t("previa.equipo"), valor: [plataforma, modo, c.tarjeta].filter(Boolean).join(" · ") },
    ...(c.pantalla ? [{ que: t("previa.pantalla"), valor: c.pantalla }] : []),
    ...(c.trabajo ? [{ que: t("previa.fallo"), valor: [c.trabajo.etapa, c.trabajo.error].filter(Boolean).join(" — ") || c.trabajo.tipo }] : []),
    ...(c.valoracion ? [{ que: t("previa.gusto"), valor: c.valoracion === "bien" ? t("previa.si") : t("previa.no") }] : []),
  ];
}

export function DialogoOpinion() {
  const t = useTranslations("ajustes.dialogoOpinion");
  const tOp = useTranslations("opiniones");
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
      setHecho(textoEnviado(r, tOp));
      setTexto("");
      setAdjunto(null);
      setPrevia(null);
      window.dispatchEvent(new Event("geeper:opiniones"));
    } catch (e) {
      // Sólo llega aquí si el motor de esta PC no responde, o si falta escribir algo.
      setError(e instanceof Error ? e.message : t("errores.noGuardo"));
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
      setAdjunto(await leerAdjunto(archivo, t));
    } catch (err) {
      setError(err instanceof Error ? err.message : t("errores.noLeyo"));
    }
  }

  const opcion = tipo ? { titulo: t(`opciones.${tipo}.titulo`), ayuda: t(`opciones.${tipo}.ayuda`), ejemplo: t(`opciones.${tipo}.ejemplo`) } : null;
  return (
    <dialog ref={dialogo} onClose={cerrar} onClick={(e) => { if (e.target === e.currentTarget) cerrar(); }} aria-labelledby={idTitulo}
      className="ventana w-[min(34rem,calc(100vw-2rem))]">
      {abierto && (
        <div className="max-h-[85dvh] space-y-4 overflow-y-auto p-6">
          <div className="flex items-center gap-3">
            <h2 id={idTitulo} className="flex-1 text-lg font-semibold">{hecho ? t("listo") : t("titulo")}</h2>
            <button type="button" className="boton-cerrar" onClick={cerrar} aria-label={t("cerrarAria")}><svg viewBox="0 0 24 24" aria-hidden="true" className="h-4 w-4 fill-none stroke-current" strokeWidth={2} strokeLinecap="round"><path d="M6 6l12 12M18 6 6 18" /></svg></button>
          </div>

          {hecho ? (
            <>
              <p role="status">{hecho}</p>
              <div className="flex flex-wrap gap-2">
                <button type="button" className="boton boton-primario" onClick={cerrar}>{t("cerrar")}</button>
                <Link href="/opiniones" className="boton" onClick={cerrar}>{t("verMensajes")}</Link>
              </div>
            </>
          ) : !tipo ? (
            <>
              <p className="text-sm text-tenue">{t("intro")}</p>
              <div className="grid gap-2">
                {TIPOS_CUADRO.map((o) => (
                  <button key={o} type="button" className="opcion-ventana" onClick={() => setTipo(o)}>
                    <span className="block font-medium">{t(`opciones.${o}.titulo`)}</span>
                    <span className="block text-sm text-tenue">{t(`opciones.${o}.ayuda`)}</span>
                  </button>
                ))}
              </div>
              <p className="text-sm"><Link href="/opiniones" className="underline" onClick={cerrar}>{t("verPedidos")}</Link></p>
            </>
          ) : (
            <form className="space-y-3" onSubmit={(e) => void enviar(e)}>
              <p className="text-sm">
                <span className="font-medium">{opcion?.titulo}</span>{" "}
                {!apertura.tipo && <button type="button" className="text-tenue underline" onClick={() => { setTipo(null); setPrevia(null); }}>{t("cambiar")}</button>}
              </p>
              {apertura.trabajoId && <p className="text-sm text-tenue">{t("detalleFallo")}</p>}
              <div className="space-y-1">
                <label htmlFor={idTexto} className="text-sm">{apertura.valoracion ? t("queNoQuedo") : opcion?.ayuda}{apertura.trabajoId ? t("opcional") : ""}</label>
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
                    setAvisoPegado(t("pegado", { corte: r.cortado ? t("pegadoCorte") : "" }));
                  }} />
                {texto.length > MAX_TEXTO_CUADRO - 500 && (
                  <p className="text-xs text-tenue tabular-nums">{t("contador", { n: texto.length, max: MAX_TEXTO_CUADRO })}</p>
                )}
                {avisoPegado && adjunto && <p className="text-xs text-sky-300" role="status">{avisoPegado}</p>}
              </div>
              <div className="space-y-1">
                <input ref={selector} type="file" accept={ACEPTA} className="sr-only" tabIndex={-1} aria-hidden="true" onChange={(e) => void elegirArchivo(e)} />
                {adjunto ? (
                  <p className="flex flex-wrap items-center gap-2 text-sm">
                    <span className="min-w-0 [overflow-wrap:anywhere]">📎 {adjunto.nombre === NOMBRE_PEGADO ? t("textoPegado") : adjunto.nombre}</span>
                    <button type="button" className="text-tenue underline" onClick={() => { setAdjunto(null); setPrevia(null); }}>{t("quitar")}</button>
                  </p>
                ) : (
                  <button type="button" className="boton py-1 text-sm" onClick={() => selector.current?.click()}>{t("adjuntar")}</button>
                )}
                <p className="text-xs text-tenue">
                  {t("adjuntoAyuda", { ayuda: tipo === "idea" ? t("adjuntoAyudaIdea") : t("adjuntoAyudaOtro") })}
                </p>
              </div>
              <div className="space-y-1">
                <label htmlFor={idContacto} className="text-sm">{t("contactoEtiqueta")} <span className="text-tenue">{t("opcional").trim()}</span></label>
                <input id={idContacto} className="campo w-full" maxLength={200} value={contacto} autoComplete="email" placeholder={t("contactoEjemplo")}
                  onChange={(e) => { setContacto(e.target.value); setPrevia(null); }} />
                <p className="text-xs text-tenue">{t("contactoNota")}</p>
              </div>
              {error && <p className="rounded border border-red-800 bg-red-950/50 px-3 py-2 text-sm" role="alert">{error}</p>}
              <div className="flex flex-wrap items-center gap-2">
                <BotonDictar {...voz.boton} disabled={enviando} />
                <button type="submit" className="boton boton-primario" disabled={enviando}>{enviando ? t("enviando") : t("enviar")}</button>
                <button type="button" className="text-sm text-tenue underline" aria-expanded={!!previa} onClick={() => void verPrevia()}>{t("verEnvio")}</button>
              </div>
              <AvisoDictado aviso={voz.aviso} />
              {previa && (
                <div className="tarjeta space-y-2 p-3 text-sm">
                  <p className="text-tenue">{t("previaExplica")}</p>
                  <dl className="space-y-1">
                    {lineasPrevia(previa, t).map((l) => (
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
  const t = useTranslations("ajustes.dialogoOpinion.pregunta");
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
    setGracias(t("gracias"));
    try {
      await enviarOpinion({ tipo: "gusto", valoracion: v, pantalla: "/proyectos/[id]" });
    } catch {
      // No es grave: era sólo una valoración.
    }
    if (v === "mal") abrirCuentanos({ tipo: "error", valoracion: "mal" });
  }

  return (
    <div className="flex flex-wrap items-center gap-2 text-sm" role="group" aria-label={t("titulo")}>
      <span>{t("titulo")}</span>
      <button type="button" className="boton py-1" aria-label={t("bien")} onClick={() => void valorar("bien")}>👍</button>
      <button type="button" className="boton py-1" aria-label={t("mal")} onClick={() => void valorar("mal")}>👎</button>
      <button type="button" className="text-xs text-tenue underline"
        onClick={() => { setGracias(t("noVolveremos")); void cambiarAjustes({ preguntarAlTerminar: false }).catch(() => undefined); }}>
        {t("noVolver")}
      </button>
    </div>
  );
}

/** Corta un texto largo para mostrarlo en una línea. */
export const resumir = (t: string, max = 80) => (t.length > max ? `${t.slice(0, max - 1)}…` : t);

/** «Lo que pediste ya está»: una franja, una sola vez por pedido. */
export function FranjaLoPediste() {
  const t = useTranslations("ajustes.dialogoOpinion.franja");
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
          {t("texto", { version: primero.version ? t("version", { version: primero.version }) : "", pedido: resumir(primero.texto || t("tuPedido")), mas: hechos.length > 1 ? t("mas", { n: hechos.length - 1 }) : "" })}
        </p>
        <Link href="/opiniones" className="boton py-1" onClick={() => setHechos([])}>{t("ver")}</Link>
        <button type="button" className="boton py-1" onClick={() => setHechos([])} aria-label={t("cerrar")}>✕</button>
      </div>
    </div>
  );
}

/** El bloque «Tus opiniones» de Sistema. */
export function AjustesOpiniones() {
  const t = useTranslations("ajustes.dialogoOpinion.ajustes");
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
      <h2 id="tus-opiniones" className="font-medium">{t("titulo")}</h2>
      <p className="text-tenue">
        {t.rich("intro", { b: (c) => <strong className="font-medium text-[var(--color-texto)]">{c}</strong> })}
      </p>
      {datos?.envioApagado && <p className="text-amber-200">{t("envioApagado")}</p>}
      {datos && datos.pendientes > 0 && !datos.envioApagado && <p className="text-tenue">{t("pendientes", { n: datos.pendientes })}</p>}
      {datos && (
        <div className="space-y-1">
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={datos.ajustes.preguntarAlTerminar} onChange={(e) => void cambiar({ preguntarAlTerminar: e.target.checked })} />
            {t("preguntar")}
          </label>
        </div>
      )}
      {error && <p className="text-red-300" role="alert">{error}</p>}
      <p><Link href="/opiniones" className="underline">{t("verMensajes")}</Link></p>
    </section>
  );
}
