"use client";
import Link from "next/link";
import { ModeloLigero } from "./modelo-ligero";
import { EnlaceWorkflows } from "@/components/enlace-workflows";
import { SelectorModelo } from "@/components/selector-modelo";
import { valoresPara } from "@/lib/presets";
import { usePerfil } from "./use-perfil";
import { SoloAvanzado } from "./solo-avanzado";
import { useEffect, useMemo, useState } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { useCatalogo3d } from "@/i18n/escenas";
import { useTituloEscena3d } from "@/i18n/catalogos";
import { useEtapaSimple, useFraseServidor } from "@/i18n/textos";
import { Aviso, AvisoTarjeta, Barra, LineaFalta, archivo, faltanConGuardar, pedir, postJson, useGuardeAntes, useSondeo } from "./comun";
import { useDeNegocio } from "./de-negocio";
import { EditarEnBlender } from "./editar-en-blender";
import { ElegirFoto } from "./elegir-foto";
import { ElegirLugar } from "./elegir-lugar";
import { miniaturaCuadrada, type Adornos3d, type Superficie3d } from "@/lib/polyhaven-catalogo";
import type { OpcionVoz } from "@/lib/audio-opciones";
import { Ideas3d } from "./ideas-3d";
import { SelectorVoz, useGruposDeVoces } from "./selector-voz";
import {
  APARATOS_3D, PILAS_3D, CON_AMBIENTE_3D, COLORES_CAPAS_3D, COLORES_LOGO, MAX_CAPAS_3D, DURACION_3D, ESTILOS_3D, FONDOS_3D, INFO_PLANTILLAS, MAX_DATOS_3D, MAX_DIALOGO, MAX_PUNTOS_3D, MOVIMIENTOS_3D, OBJETOS_3D, PALETAS_3D,
  PLANTILLAS_3D, minutosEstimados,
  type Acabado3d, type Ambiente3d, type Calidad3d, type Colores3d, type Corte3d, type Escenario3d, type FondoSalida3d, type Formato3d, type InfoPlantilla3d, type Objeto3d, type Personaje3d, type Plantilla3d, type Salida3d, type TipoDatos3d,
} from "@/lib/escenas3d-catalogo";
import { ruta } from "@/lib/web";
import { useIrAlAncla } from "./ir-al-ancla";
import { VerEnBiblioteca } from "./ver-en-biblioteca";
import { GrupoVentanas, Secciones, usePaginado } from "./ventanas";

interface EstadoInstalacion { fase: string; progreso: number; detalle: string; disponible: boolean; mb: number | null }
export interface CorridaV {
  id: string;
  titulo: string;
  creada: string;
  estado: "preparada" | "hecha" | "fallida";
  error?: string;
  segundos?: number;
  pedido: { plantilla: Plantilla3d; formato: Formato3d; duracion: number; salida?: Salida3d; fondo_salida?: FondoSalida3d };
  video: string | null;
  /** WebM con alfa (video) o null. */
  transparente: string | null;
  /** PNG (salida «imagen») o null. */
  imagen: string | null;
  portada: string | null;
  negocioId?: string | null;
}
export interface TrabajoV { id: string; estado: string; etapa: string; progreso: number; corrida: string | null; proyecto: string | null; escena: string | null }
export interface Datos3d {
  blender: { listo: boolean; version: string | null; instalacion: EstadoInstalacion };
  describirConIa: boolean;
  corridas: CorridaV[];
  trabajos: TrabajoV[];
}

/** Lo que llega del editor cuando la escena 3D es para una escena de un video. */
export interface Destino3d { proyecto: string; escena: string; numero: number; formato: Formato3d; duracion: number }

export function useEscenas3d(ms = 4000) {
  return useSondeo<Datos3d>("/api/escenas-3d", ms);
}

// ---------------------------------------------------------------- piezas chicas

function Opciones<T extends string>({ valor, opciones, cambiar, columnas = 3, conTexto = false }: { valor: T; opciones: readonly { id: T; titulo: string; texto?: string }[]; cambiar: (v: T) => void; columnas?: 2 | 3; conTexto?: boolean }) {
  // En el teléfono van de a dos y sin la explicación, salvo que haga falta para elegir.
  return (
    <div className={`grid gap-2 ${conTexto ? "grid-cols-1" : "grid-cols-2"} ${columnas === 2 ? "sm:grid-cols-2" : "sm:grid-cols-3"}`}>
      {opciones.map((o) => (
        <button key={o.id} type="button" aria-pressed={valor === o.id} onClick={() => cambiar(o.id)}
          className={`rounded-lg border p-2 text-left ${valor === o.id ? "border-acento bg-acento/10" : "border-borde hover:border-acento/60"}`}>
          <span className="block text-sm font-medium">{o.titulo}</span>
          {o.texto && <span className={`block text-xs text-tenue${conTexto ? "" : " max-sm:hidden"}`}>{o.texto}</span>}
        </button>
      ))}
    </div>
  );
}

/** Como `Opciones`, con una muestra cuadrada arriba (una miniatura de Poly Haven o el color). */
function Muestras<T extends string>({ valor, opciones, cambiar, ancho = "lg:grid-cols-8" }: { valor: T; opciones: readonly { id: T; titulo: string; texto: string; miniatura: string | null; color?: string }[]; cambiar: (v: T) => void; ancho?: "lg:grid-cols-8" | "lg:grid-cols-5" }) {
  return (
    <div className={`grid grid-cols-3 gap-2 sm:grid-cols-4 ${ancho}`}>
      {opciones.map((o) => (
        <button key={o.id} type="button" aria-pressed={valor === o.id} onClick={() => cambiar(o.id)} title={o.texto}
          className={`overflow-hidden rounded-lg border text-left ${valor === o.id ? "border-acento bg-acento/10 ring-2 ring-acento" : "border-borde hover:border-acento/60"}`}>
          {o.miniatura ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={o.miniatura} alt="" loading="lazy" className={`aspect-[3/1] w-full bg-black/30 object-cover sm:aspect-[2/1] ${ancho === "lg:grid-cols-8" ? "lg:aspect-[4/3]" : ""}`} />
          ) : (
            <span className={`block aspect-[3/1] w-full sm:aspect-[2/1] ${ancho === "lg:grid-cols-8" ? "lg:aspect-[4/3]" : ""} ${o.color ? "" : "bg-white/5"}`} style={o.color ? { background: o.color } : undefined} aria-hidden />
          )}
          <span className="block px-2 py-1 text-xs font-medium sm:pb-0 sm:text-sm">{o.titulo}</span>
          <span className="block px-2 pb-1.5 text-xs text-tenue max-sm:hidden">{o.texto}</span>
        </button>
      ))}
    </div>
  );
}

function Puntos({ c }: { c: Colores3d }) {
  return (
    <span className="flex shrink-0 overflow-hidden rounded-full border border-white/20" aria-hidden>
      {[c.fondo, c.principal, c.acento].map((x, i) => <span key={i} className="h-5 w-5" style={{ background: x }} />)}
    </span>
  );
}

function Paso({ n, titulo, children }: { n: number; titulo: string; children: React.ReactNode }) {
  return (
    <fieldset className="space-y-3 max-sm:space-y-2">
      <legend className="flex items-center gap-2 font-medium">
        <span className="grid h-6 w-6 place-items-center rounded-full bg-acento/20 text-xs text-acento" aria-hidden>{n}</span>
        {titulo}
      </legend>
      {children}
    </fieldset>
  );
}

// ---------------------------------------------------------------- instalar Blender

/** Explica qué es y lo instala con un clic, con su avance. */
export function PrepararBlender({ datos, recargar, corto = false }: { datos: Datos3d; recargar: () => void; corto?: boolean }) {
  const tr = useTranslations("escenas.escenas3d");
  const [error, setError] = useState<string | null>(null);
  const i = datos.blender.instalacion;
  const trabajando = ["descargando", "verificando", "descomprimiendo"].includes(i.fase);
  useEffect(() => {
    if (!trabajando) return;
    const t = setInterval(recargar, 1000);
    return () => clearInterval(t);
  }, [trabajando, recargar]);
  async function instalar() {
    setError(null);
    try {
      await postJson("/api/sistema/blender", {});
      recargar();
    } catch (e) {
      setError((e as Error).message);
    }
  }
  if (!i.disponible) {
    return <Aviso tipo="alerta">{tr("noSeInstala")}</Aviso>;
  }
  return (
    <div className="tarjeta space-y-3 p-4">
      <p className="font-medium">{tr("necesitaPrograma")}</p>
      {!corto && (
        <p className="text-sm text-tenue">
          {tr("programaExplica", { mb: i.mb ?? 400 })}
        </p>
      )}
      <button type="button" className="boton boton-primario" disabled={trabajando} onClick={() => void instalar()}>
        {trabajando ? tr("instalando") : tr("instalarClic")}
      </button>
      {trabajando && (
        <div className="space-y-1" aria-live="polite">
          <Barra valor={i.progreso} />
          <p className="text-xs text-tenue">{i.detalle}</p>
        </div>
      )}
      {i.fase === "error" && <Aviso tipo="error">{tr("noInstalo", { detalle: i.detalle })}</Aviso>}
      {error && <Aviso tipo="error">{error}</Aviso>}
    </div>
  );
}

// ---------------------------------------------------------------- crear

interface Estado3d {
  plantilla: Plantilla3d | null;
  texto: string;
  estilo: (typeof ESTILOS_3D)[number]["id"];
  movimiento: (typeof MOVIMIENTOS_3D)[number]["id"];
  acabado: Acabado3d;
  ambiente: Ambiente3d;
  estilo_fondo: (typeof FONDOS_3D)[number]["id"];
  colores_logo: (typeof COLORES_LOGO)[number]["id"];
  paleta: string | null;
  colores: Colores3d;
  formato: Formato3d;
  duracion: number;
  calidad: Calidad3d;
  tipo_datos: TipoDatos3d;
  pila: (typeof PILAS_3D)[number]["id"];
  aparato: (typeof APARATOS_3D)[number]["id"];
  porcentaje: number;
  /** Filas de la tabla: el número como lo escribe la persona («1,200», «3.5»). */
  datos: { etiqueta: string; valor: string }[];
  unidad: string;
  salida: Salida3d;
  fondo_salida: FondoSalida3d;
  /** Con «Un lugar real»: el id del lugar de Poly Haven. */
  lugar: string | null;
  /** Con «Una foto»: la sube la persona o elige una de un lugar real («<lugar>/<foto>» de Poly Haven). */
  modoFoto: "subir" | "lugar";
  foto_lugar: string | null;
  /** «Tu producto»: de qué es el pedestal y qué va a los lados. */
  superficie: Superficie3d;
  adornos: Adornos3d;
  personaje: Personaje3d;
  escenario: Escenario3d;
  /** Puntos del cartel; vacío si no explica por puntos. */
  puntos: string[];
  dialogo: string;
  voz: string;
  /** El personaje dice un texto (con una voz de Geeper) o una grabación que sube la persona. */
  modoVoz: "escribir" | "subir";
  objeto: Objeto3d;
  /** «Por dentro»: capas de arriba hacia abajo. */
  capas: { nombre: string; color: string }[];
  corte: Corte3d;
}

/** Segundos que tarda en decirse un texto (unas 14 letras por segundo). */
const segundosDe = (t: string) => Math.max(1, Math.round(t.trim().length / 14));

/** «1,200» / «1.200» → 1200; «3,5» / «3.5» → 3.5; vacío o texto → null. */
export function numeroEscrito(t: string): number | null {
  const x = t.trim().replace(/\s/g, "").replace(/^[$€]/, "").replace(/%$/, "");
  if (!x) return null;
  const n = /^-?\d{1,3}([.,]\d{3})+$/.test(x) ? x.replace(/[.,]/g, "") : x.replace(",", ".");
  const v = Number(n);
  return Number.isFinite(v) ? v : null;
}

/** Las unidades de los datos; «Ninguna» (id vacío) se dice con «escenas3d.datos.ninguna». */
const UNIDADES = [{ id: "", titulo: "" }, { id: "%", titulo: "%" }, { id: "$", titulo: "$" }, { id: "kg", titulo: "kg" }] as const;

const inicial = (destino?: Destino3d, plantilla: Plantilla3d | null = null): Estado3d => ({
  plantilla, texto: "", estilo: "brillante", movimiento: "entra", acabado: "normal", ambiente: "ninguno", estilo_fondo: "burbujas", colores_logo: "originales",
  paleta: PALETAS_3D[0]!.id, colores: { ...PALETAS_3D[0]!.colores },
  formato: destino?.formato ?? "9:16",
  duracion: Math.min(DURACION_3D.max, Math.max(DURACION_3D.min, Math.round(destino?.duracion ?? DURACION_3D.porDefecto))),
  calidad: "normal",
  tipo_datos: "barras",
  pila: "billetes",
  aparato: "telefono",
  porcentaje: 50,
  datos: [{ etiqueta: "", valor: "" }, { etiqueta: "", valor: "" }, { etiqueta: "", valor: "" }],
  unidad: "",
  salida: "video",
  fondo_salida: "color",
  lugar: null,
  modoFoto: "subir",
  foto_lugar: null,
  superficie: "color",
  adornos: "ninguno",
  personaje: "bolita",
  escenario: "liso",
  puntos: [],
  dialogo: "",
  voz: "kokoro:ef_dora",
  modoVoz: "escribir",
  objeto: "taza",
  capas: COLORES_CAPAS_3D.slice(0, 3).map((color) => ({ nombre: "", color })),
  corte: "bloque",
});

/** Si el texto se usa: en «Un objeto en 3D», sólo los objetos que tienen dónde escribir. */
const usaTexto = (e: Estado3d, campos: readonly string[]) =>
  campos.includes("texto") && (e.plantilla !== "objeto" || OBJETOS_3D.find((o) => o.id === e.objeto)!.conTexto);

/** Elegir el objeto, con su miniatura, y ver la forma con los colores elegidos (la arma Sculta al momento). */
function ElegirObjeto({ e, poner }: { e: Estado3d; poner: (x: Partial<Estado3d>) => void }) {
  const tr = useTranslations("escenas.escenas3d");
  const cat = useCatalogo3d();
  const actual = cat.objetos.find((o) => o.id === e.objeto)!;
  const { pagina, botones } = usePaginado(cat.objetos, 6);
  // Mientras se arrastra el selector de color, la vista previa espera a que se quede quieto.
  const [previa, setPrevia] = useState("");
  const [fallo, setFallo] = useState(false);
  useEffect(() => {
    const q = new URLSearchParams({ objeto: e.objeto, principal: e.colores.principal, acento: e.colores.acento });
    const t = setTimeout(() => { setFallo(false); setPrevia(`/api/escenas-3d/objeto?${q}`); }, 350);
    return () => clearTimeout(t);
  }, [e.objeto, e.colores.principal, e.colores.acento]);
  return (
    <div className="space-y-2">
      <p className="text-sm">{tr("queObjeto")}</p>
      <div className="rejilla-miniaturas gap-2 max-sm:grid-cols-3!">
        {pagina.map((o) => {
          const sel = e.objeto === o.id;
          return (
            <button key={o.id} type="button" aria-pressed={sel} onClick={() => poner({ objeto: o.id })}
              className={`overflow-hidden rounded-lg border text-left transition-colors ${sel ? "border-acento ring-2 ring-acento" : "border-borde hover:border-acento/60"}`}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={`/api/escenas-3d/previa/objeto-${o.id}`} alt="" className="aspect-video w-full bg-black/20 object-cover sm:aspect-[4/3]" loading="lazy" />
              <span className="block p-2">
                <span className="block text-sm font-medium">{o.titulo}</span>
              </span>
            </button>
          );
        })}
      </div>
      {botones}
      <div className="flex items-center gap-3">
        {previa && !fallo && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={previa} alt={tr("formaAlt", { objeto: actual.titulo.toLocaleLowerCase() })} onError={() => setFallo(true)}
            className="h-20 w-20 shrink-0 rounded border border-borde bg-white object-contain" />
        )}
        <p className="text-xs text-tenue">
          <span className="block">{actual.texto}</span>
          {fallo ? tr("previaFallo") : tr("previaExplica")}
        </p>
      </div>
    </div>
  );
}

type Descrita3d = Omit<Estado3d, "paleta" | "formato" | "duracion" | "calidad" | "colores_logo" | "datos" | "salida" | "fondo_salida" | "lugar" | "modoFoto" | "foto_lugar" | "superficie" | "adornos" | "acabado" | "ambiente" | "escenario" | "puntos" | "capas" | "corte"> & { datos: { etiqueta: string; valor: number }[]; explicacion: string; origen: string };

/** Lo que armó la descripción, como ajustes del formulario. Sin cifras no toca las filas que ya hay (función pura). */
export function ajustesDescritos({ datos, personaje, dialogo, ...resto }: Descrita3d): Partial<Estado3d> & { explicacion: string } {
  return { ...resto, ...(resto.plantilla === "personaje" ? { personaje, ...(dialogo ? { dialogo, modoVoz: "escribir" as const } : {}) } : {}), ...(datos.length ? { datos: datos.map((d) => ({ etiqueta: d.etiqueta, valor: String(d.valor) })) } : {}), paleta: null };
}

/** «Descríbelo y lo armo»: el modelo local elige la plantilla y los ajustes; la persona los revisa abajo. */
function Describir({ conIa, aplicar }: { conIa: boolean; aplicar: (s: Partial<Estado3d> & { explicacion: string }) => void }) {
  const tr = useTranslations("escenas.escenas3d");
  const [texto, setTexto] = useState("");
  const [pensando, setPensando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [escribiendo, setEscribiendo] = useState(false);
  const ejemplos = [tr("describir.e0"), tr("describir.e1"), tr("describir.e2"), tr("describir.e3")];
  async function armar() {
    setError(null);
    setPensando(true);
    try {
      aplicar(ajustesDescritos(await postJson<Descrita3d>("/api/escenas-3d/describir", { texto })));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setPensando(false);
    }
  }
  return (
    <details className="space-y-2 rounded-lg border border-dashed border-borde p-3 max-sm:p-2">
      <summary className="cursor-pointer text-sm font-medium">{tr("describir.titulo")}</summary>
      <textarea className="campo min-h-20 w-full" maxLength={600} value={texto} onChange={(e) => setTexto(e.target.value)}
        placeholder={tr("describir.placeholder")} aria-label={tr("describir.etiqueta")} onFocus={() => setEscribiendo(true)} />
      {/* Los ejemplos aparecen al ir a escribir: antes compiten con las formas de arriba. */}
      <div className="flex flex-wrap gap-1" hidden={!escribiendo && !texto}>
        {ejemplos.map((x) => <button key={x} type="button" className="rounded-full border border-borde px-2 py-0.5 text-xs text-tenue hover:text-white" onClick={() => setTexto(x)}>{x}</button>)}
      </div>
      <Ideas3d para="escena" texto={texto} poner={setTexto} />
      <button type="button" className="boton" disabled={pensando || texto.trim().length < 3} onClick={() => void armar()}>{pensando ? tr("describir.pensando") : tr("describir.armar")}</button>
      {pensando && conIa && <p className="text-xs text-tenue" aria-live="polite">{tr("describir.leyendo")}</p>}
      {error && <Aviso tipo="error">{error}</Aviso>}
    </details>
  );
}

/** El personaje: cuál, qué dice y con qué voz (escuchándolas), o una grabación propia. */
function EditarPersonaje({ e, poner }: { e: Estado3d; poner: (x: Partial<Estado3d>) => void }) {
  const tr = useTranslations("escenas.escenas3d");
  const cat = useCatalogo3d();
  return (
    <div className="space-y-4">
      <div className="space-y-1">
        <p className="text-sm">{tr("personaje.quienHabla")}</p>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3 sm:gap-3">
          {cat.personajes.map((x) => (
            <button key={x.id} type="button" aria-pressed={e.personaje === x.id} onClick={() => poner({ personaje: x.id })}
              className={`flex items-center gap-3 overflow-hidden rounded-xl border p-2 text-left ${e.personaje === x.id ? "border-acento ring-2 ring-acento" : "border-borde hover:border-acento/60"}`}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={`/api/escenas-3d/previa/personaje-${x.id}`} alt="" className="h-14 w-12 shrink-0 rounded object-cover sm:h-20 sm:w-16" />
              <span>
                <span className="block text-sm font-medium">{x.titulo}</span>
                <span className="block text-xs text-tenue">{x.texto}</span>
              </span>
            </button>
          ))}
        </div>
      </div>
      <div className="space-y-1">
        <p className="text-sm">{tr("personaje.dondeEsta")}</p>
        <Opciones valor={e.escenario} opciones={cat.escenarios} cambiar={(v) => poner({ escenario: v })} columnas={2} />
        {e.escenario === "patio" && e.fondo_salida !== "color" && <p className="text-xs text-tenue">{tr("personaje.patioColor")}</p>}
      </div>
    </div>
  );
}

/** Qué dice el personaje y con qué voz (o una grabación propia), y los puntos del cartel. */
function EditarVoz({ e, poner, vozSubida, setVozSubida }: { e: Estado3d; poner: (x: Partial<Estado3d>) => void; vozSubida: File | null; setVozSubida: (f: File | null) => void }) {
  const tr = useTranslations("escenas.escenas3d");
  const { datos, recargar } = useSondeo<{ voces: OpcionVoz[] }>("/api/audio", 300_000);
  const grupos = useGruposDeVoces(datos?.voces);
  const elegida = datos?.voces.find((v) => v.id === e.voz);
  return (
    <div className="space-y-4 max-sm:space-y-2">
      <div className="space-y-2">
        <p className="text-sm">{tr("personaje.queDice")}</p>
        <div className="flex flex-wrap gap-2">
          {([["escribir", tr("personaje.escribir")], ["subir", tr("personaje.subir")]] as const).map(([id, t]) => (
            <button key={id} type="button" aria-pressed={e.modoVoz === id} onClick={() => poner({ modoVoz: id })}
              className={`rounded-full border px-3 py-1 text-xs ${e.modoVoz === id ? "border-acento bg-acento/10" : "border-borde hover:border-acento/60"}`}>{t}</button>
          ))}
        </div>
        {e.modoVoz === "escribir" ? (
          <>
            <label className="block space-y-1">
              <textarea className="campo min-h-16 w-full" rows={2} maxLength={MAX_DIALOGO} value={e.dialogo} onChange={(ev) => poner({ dialogo: ev.target.value })}
                placeholder={tr("personaje.dialogoEjemplo")} aria-label={tr("personaje.dialogoEtiqueta")} />
              <span className="block text-xs text-tenue">{tr("personaje.letras", { n: e.dialogo.length, max: MAX_DIALOGO, conSeg: e.dialogo.trim() ? "si" : "no", seg: segundosDe(e.dialogo) })}</span>
            </label>
            <Ideas3d para="dialogo" texto={e.dialogo} poner={(dialogo) => poner({ dialogo })} />
            <p className="text-sm">{tr("personaje.eligeVoz")}</p>
            <div className="flex flex-wrap items-center gap-2">
              <SelectorVoz etiqueta={tr("personaje.eligeVoz")} grupos={grupos} elegida={elegida} elegir={(voz) => poner({ voz })} alCrearMuestras={() => void recargar()} />
              <Link className="text-xs text-enlace underline" href="/audio">{tr("personaje.masVoces")}</Link>
            </div>
            {elegida?.tarjeta && <p className="text-xs text-tenue">{tr("personaje.vozTarjeta")}</p>}
          </>
        ) : (
          <div className="flex flex-wrap items-center gap-3">
            <label className="boton cursor-pointer">
              {vozSubida ? tr("personaje.cambiarGrabacion") : tr("personaje.subirGrabacion")}
              <input type="file" className="sr-only" accept=".mp3,.wav,.m4a,.ogg,.webm,audio/*" onChange={(ev) => setVozSubida(ev.target.files?.[0] ?? null)} />
            </label>
            {vozSubida && <span className="text-xs text-tenue">{vozSubida.name}</span>}
            <p className="w-full text-xs text-tenue">{tr("personaje.grabacionExplica")}</p>
          </div>
        )}
      </div>
      <div className="space-y-2">
        <p className="text-sm">{tr("personaje.puntos")}</p>
        {e.puntos.length > 0 && (
          <ol className="space-y-2">
            {e.puntos.map((t, i) => (
              <li key={i} className="flex items-center gap-2">
                <span className="w-4 text-xs text-tenue" aria-hidden>{i + 1}.</span>
                <input className="campo min-w-0 flex-1" maxLength={40} value={t} aria-label={tr("personaje.punto", { n: i + 1 })} placeholder={tr("personaje.puntoEjemplo")}
                  onChange={(ev) => poner({ puntos: e.puntos.map((x, j) => (j === i ? ev.target.value : x)) })} />
                <button type="button" className="boton text-xs" aria-label={tr("personaje.quitarPunto", { n: i + 1 })} onClick={() => poner({ puntos: e.puntos.filter((_, j) => j !== i) })}>{tr("quitar")}</button>
              </li>
            ))}
          </ol>
        )}
        {e.puntos.length < MAX_PUNTOS_3D && <button type="button" className="boton text-xs" onClick={() => poner({ puntos: [...e.puntos, ""] })}>{tr("personaje.agregarPunto")}</button>}
        <p className="text-xs text-tenue max-sm:hidden">
          {tr("personaje.puntosExplica")} {tr(e.modoVoz === "escribir" ? "personaje.puntosEscribir" : "personaje.puntosGrabar")}
        </p>
      </div>
    </div>
  );
}

/** «Por dentro»: las capas con su color, y si se ven separadas o dentro de un objeto cortado. */
function EditarCapas({ e, poner }: { e: Estado3d; poner: (x: Partial<Estado3d>) => void }) {
  const tr = useTranslations("escenas.escenas3d");
  const cat = useCatalogo3d();
  const cambiar = (i: number, x: Partial<Estado3d["capas"][number]>) => poner({ capas: e.capas.map((c, j) => (j === i ? { ...c, ...x } : c)) });
  return (
    <div className="space-y-3">
      <div className="space-y-2">
        <p className="text-sm">{tr("capas.titulo")}</p>
        <ol className="space-y-2">
          {e.capas.map((c, i) => (
            <li key={i} className="flex items-center gap-2">
              <input type="color" className="h-9 w-10 shrink-0 cursor-pointer rounded border border-borde bg-transparent" value={c.color} aria-label={tr("capas.color", { n: i + 1 })} onChange={(ev) => cambiar(i, { color: ev.target.value })} />
              <input className="campo min-w-0 flex-1" maxLength={24} value={c.nombre} aria-label={tr("capas.nombre", { n: i + 1 })} placeholder={tr(`capas.ejemplo.${(["e0", "e1", "e2", "e3", "e4"] as const)[i]!}`)} onChange={(ev) => cambiar(i, { nombre: ev.target.value })} />
              {e.capas.length > 2 && <button type="button" className="boton text-xs" aria-label={tr("capas.quitar", { n: i + 1 })} onClick={() => poner({ capas: e.capas.filter((_, j) => j !== i) })}>{tr("quitar")}</button>}
            </li>
          ))}
        </ol>
        {e.capas.length < MAX_CAPAS_3D && <button type="button" className="boton text-xs" onClick={() => poner({ capas: [...e.capas, { nombre: "", color: COLORES_CAPAS_3D[e.capas.length]! }] })}>{tr("capas.agregar")}</button>}
        <p className="text-xs text-tenue">{tr("capas.esquema")}</p>
      </div>
      <Opciones valor={e.corte} opciones={cat.cortes} cambiar={(v) => poner({ corte: v })} columnas={2} />
    </div>
  );
}

/** Formas por página: en la PC y en el teléfono. */
const GALERIA_3D = [7, 4] as const;

interface Ajustes3d {
  e: Estado3d;
  poner: (x: Partial<Estado3d>) => void;
  cat: ReturnType<typeof useCatalogo3d>;
}

interface Archivos3d {
  archivoSubido: File | null;
  fondoSubido: File | null;
  vozSubida: File | null;
}

type Cifra = { etiqueta: string; valor: number };
type Traducir = ReturnType<typeof useTranslations<"escenas.escenas3d">>;

function usaArchivo(campos: InfoPlantilla3d["campos"]) {
  return campos.includes("imagen") || campos.includes("logo") || campos.includes("pantalla");
}

function faltaContenido(tr: Traducir, info: InfoPlantilla3d, e: Estado3d, archivoSubido: File | null, cifras: Cifra[], filaMala: number) {
  if (info.obligatorios.includes("texto") && !e.texto.trim()) return tr("falta.texto");
  if (info.obligatorios.includes("imagen") && !archivoSubido) return tr("falta.foto");
  if (info.obligatorios.includes("logo") && !archivoSubido) return tr("falta.logo");
  if (info.obligatorios.includes("pantalla") && !archivoSubido) return tr("falta.pantalla");
  if (info.obligatorios.includes("datos")) {
    if (filaMala >= 0) return tr("falta.fila", { n: filaMala + 1 });
    if (!cifras.length) return tr("falta.numero");
    if (e.tipo_datos === "pastel" && cifras.length < 2) return tr("falta.anillo");
  }
  return null;
}

function faltaFondoCapasOVoz(tr: Traducir, info: InfoPlantilla3d, e: Estado3d, { fondoSubido, vozSubida }: Archivos3d) {
  if (e.fondo_salida === "foto" && e.modoFoto === "subir" && !fondoSubido) return tr("falta.fondoFoto");
  if (e.fondo_salida === "foto" && e.modoFoto === "lugar" && !e.foto_lugar) return tr("falta.fotoLugar");
  if (e.fondo_salida === "lugar" && !e.lugar) return tr("falta.lugar");
  if (info.obligatorios.includes("capas") && e.capas.filter((c) => c.nombre.trim()).length < 2) return tr("falta.capas");
  if (e.plantilla === "personaje" && e.modoVoz === "escribir" && !e.dialogo.trim()) return tr("falta.dialogo");
  if (e.plantilla === "personaje" && e.modoVoz === "subir" && !vozSubida) return tr("falta.grabacion");
  return null;
}

function prepararPedido(e: Estado3d, info: InfoPlantilla3d, cifras: Cifra[], { archivoSubido, fondoSubido, vozSubida }: Archivos3d, destino?: Destino3d) {
  const fd = new FormData();
  const { paleta: _p, modoVoz, modoFoto, ...pedido } = e;
  const conVozSubida = e.plantilla === "personaje" && modoVoz === "subir" && vozSubida;
  fd.set("pedido", JSON.stringify({
    ...pedido, plantilla: e.plantilla, texto: usaTexto(e, info.campos) ? e.texto : "", datos: info.campos.includes("datos") ? cifras : [],
    dialogo: e.plantilla === "personaje" && !conVozSubida ? e.dialogo : "",
    // Un personaje es un video con voz: sin «imagen».
    salida: e.plantilla === "personaje" ? "video" : e.salida,
    lugar: e.fondo_salida === "lugar" ? e.lugar : null,
    foto_lugar: e.fondo_salida === "foto" && modoFoto === "lugar" ? e.foto_lugar : null,
    puntos: e.plantilla === "personaje" ? e.puntos.map((x) => x.trim()).filter(Boolean) : [],
    capas: e.plantilla === "capas" ? e.capas.filter((c) => c.nombre.trim()) : [],
    superficie: info.campos.includes("superficie") ? e.superficie : "color",
    adornos: info.campos.includes("adornos") ? e.adornos : "ninguno",
  }));
  if (conVozSubida) fd.set("voz", vozSubida);
  if (archivoSubido && usaArchivo(info.campos)) fd.set("archivo", archivoSubido);
  if (fondoSubido && e.fondo_salida === "foto" && modoFoto === "subir") fd.set("fondo", fondoSubido);
  if (destino) {
    fd.set("proyecto", destino.proyecto);
    fd.set("escena", destino.escena);
  }
  return fd;
}

function useArchivoConVista() {
  const [archivo, setArchivo] = useState<File | null>(null);
  const [vista, setVista] = useState<string | null>(null);
  function elegirArchivo(f: File | null) {
    setArchivo(f);
    setVista((antes) => {
      if (antes) URL.revokeObjectURL(antes);
      return f ? URL.createObjectURL(f) : null;
    });
  }
  return { archivo, vista, elegirArchivo };
}

function Galeria({ e, poner, cat, entendido, setEntendido, conIa }: Ajustes3d & {
  entendido: string | null; setEntendido: (texto: string | null) => void; conIa: boolean;
}) {
  const tr = useTranslations("escenas.escenas3d");
  const { pagina, botones } = usePaginado(PLANTILLAS_3D, GALERIA_3D);
  return (
    <Paso n={1} titulo={tr("paso1")}>
      <div className="rejilla-miniaturas gap-3 max-sm:grid-cols-2! max-sm:gap-2 xl:grid-cols-7!">
        {pagina.map((id) => {
          const p = cat.plantilla(id);
          const sel = e.plantilla === id;
          return (
            <button key={id} type="button" aria-pressed={sel} onClick={() => { poner({ plantilla: id }); setEntendido(null); }}
              className={`overflow-hidden rounded-xl border text-left transition-colors ${sel ? "border-acento ring-2 ring-acento" : "border-borde hover:border-acento/60"}`}>
              <video className="aspect-video w-full bg-black object-cover" src={`/api/escenas-3d/previa/${id}`} autoPlay muted loop playsInline preload="metadata" aria-hidden />
              <span className="block p-2">
                <span className="block text-sm font-medium">{p.nombre}</span>
                <span className="block text-xs text-tenue max-sm:hidden lg:line-clamp-1" title={p.para}>{p.para}</span>
              </span>
            </button>
          );
        })}
      </div>
      {botones}
      <Describir conIa={conIa} aplicar={(s) => {
        const { explicacion, ...resto } = s;
        poner(resto);
        setEntendido(explicacion);
      }} />
      {entendido && <Aviso tipo="info">{entendido} {tr("revisaPasos")}</Aviso>}
    </Paso>
  );
}

function ArchivoEscena({ e, info, archivoSubido, vista, elegirArchivo }: {
  e: Estado3d; info: InfoPlantilla3d; archivoSubido: File | null; vista: string | null; elegirArchivo: (archivo: File | null) => void;
}) {
  const tr = useTranslations("escenas.escenas3d");
  const aceptaArchivo = e.plantilla === "logo" ? ".svg,.png" : e.plantilla === "pantalla" ? ".png,.jpg,.jpeg,.webp,.mp4,.webm,.mov" : ".png,.jpg,.jpeg,.webp";
  const subidoEsVideo = !!archivoSubido && /\.(mp4|webm|mov)$/i.test(archivoSubido.name);
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-3">
        {vista && subidoEsVideo && <video src={vista} aria-label={tr("tuVideo")} className="h-20 w-20 rounded border border-borde bg-white/5 object-contain" muted autoPlay loop playsInline />}
        {vista && !subidoEsVideo && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={vista} alt={tr("tuImagen")} className="h-20 w-20 rounded border border-borde bg-white/5 object-contain" />
        )}
        <label className="boton cursor-pointer">
          {archivoSubido ? tr("cambiar") : info.campos.includes("logo") ? tr("subirLogo") : info.campos.includes("pantalla") ? tr("subirCaptura") : e.plantilla === "producto" ? tr("subirProducto") : tr("subirFoto")}
          <input type="file" className="sr-only" accept={aceptaArchivo} onChange={(ev) => elegirArchivo(ev.target.files?.[0] ?? null)} />
        </label>
        {archivoSubido && !usaArchivo(info.obligatorios) && <button type="button" className="boton" onClick={() => elegirArchivo(null)}>{tr("quitar")}</button>}
      </div>
      <p className="text-xs text-tenue">
        {info.campos.includes("pantalla")
          ? tr("ayudaPantalla")
          : info.campos.includes("logo")
          ? tr("ayudaLogo")
          : tr("ayudaProducto")}
      </p>
    </div>
  );
}

function ContenidoEscena({ e, poner, cat, info }: Ajustes3d & { info: InfoPlantilla3d }) {
  const tr = useTranslations("escenas.escenas3d");
  return (
    <>
      {info.campos.includes("porcentaje") && (
        <label className="block space-y-1">
          <span className="text-sm">{tr.rich("quePorcentaje", { n: e.porcentaje, b: (c) => <strong>{c}</strong> })}</span>
          <input type="range" className="w-full" min={0} max={100} step={1} value={e.porcentaje} onChange={(ev) => poner({ porcentaje: Number(ev.target.value) })} />
          <span className="block text-xs text-tenue">{tr("caenBolitas", { n: e.porcentaje })}</span>
        </label>
      )}
      {info.campos.includes("aparato") && (<div className="space-y-1"><p className="text-sm">{tr("enQueAparato")}</p><Opciones valor={e.aparato} opciones={cat.aparatos} cambiar={(v) => poner({ aparato: v })} /></div>)}
      {info.campos.includes("objeto") && <ElegirObjeto e={e} poner={poner} />}
      {usaTexto(e, info.campos) && (
        <label className="block space-y-1">
          <span className="text-sm">{info.etiquetaTexto ?? tr("texto")}</span>
          <input className="campo w-full" maxLength={80} value={e.texto} onChange={(ev) => poner({ texto: ev.target.value })} placeholder={info.ejemploTexto ? tr("ejemploTexto", { texto: info.ejemploTexto }) : ""} />
          <span className="block text-xs text-tenue">{tr("cortoMejor")}</span>
        </label>
      )}
      {info.campos.includes("personaje") && <EditarPersonaje e={e} poner={poner} />}
      {info.campos.includes("capas") && <EditarCapas e={e} poner={poner} />}
    </>
  );
}

function TipoDeGrafico({ e, poner, cat }: Ajustes3d) {
  const tr = useTranslations("escenas.escenas3d");
  return (
    <>
      <div className="space-y-1"><p className="text-sm">{tr("datos.tipo")}</p><Opciones valor={e.tipo_datos} opciones={cat.tiposDatos} cambiar={(v) => poner({ tipo_datos: v })} /></div>
      {e.tipo_datos === "pilas" && (<div className="space-y-1"><p className="text-sm">{tr("datos.pilasDe")}</p><Opciones valor={e.pila} opciones={cat.pilas} cambiar={(v) => poner({ pila: v })} columnas={2} /></div>)}
      <div className="space-y-1">
        <p className="text-sm">{tr("datos.unidad")}</p>
        <div className="flex flex-wrap items-center gap-2">
          {UNIDADES.map((u) => (
            <button key={u.id || "nada"} type="button" aria-pressed={e.unidad === u.id} onClick={() => poner({ unidad: u.id })}
              className={`rounded-full border px-3 py-1 text-xs ${e.unidad === u.id ? "border-acento bg-acento/10" : "border-borde hover:border-acento/60"}`}>{u.id === "" ? tr("datos.ninguna") : u.titulo}</button>
          ))}
          <input className="campo w-32 text-xs" maxLength={12} value={UNIDADES.some((u) => u.id === e.unidad) ? "" : e.unidad} onChange={(ev) => poner({ unidad: ev.target.value })} placeholder={tr("datos.otra")} aria-label={tr("datos.otraEtiqueta")} />
        </div>
      </div>
    </>
  );
}

function EditarDatos({ e, poner, filaMala }: Ajustes3d & { filaMala: number }) {
  const tr = useTranslations("escenas.escenas3d");
  return (
    <div className="space-y-3">
      <div className="space-y-2">
        <p className="text-sm">{e.tipo_datos === "numero" ? tr("datos.tuNumero") : tr("datos.tusDatos")}</p>
        <ul className="space-y-2">
          {(e.tipo_datos === "numero" ? e.datos.slice(0, 1) : e.datos).map((d, i) => (
            <li key={i} className="flex items-center gap-2">
              <span className="w-5 shrink-0 text-right text-xs text-tenue" aria-hidden>{i + 1}.</span>
              <input className="campo min-w-0 flex-1" maxLength={18} value={d.etiqueta} aria-label={tr("datos.nombre", { n: i + 1 })}
                placeholder={e.tipo_datos === "numero" ? tr("datos.ejemploNumero") : i < 3 ? tr(`datos.ejemploMes.m${i as 0 | 1 | 2}`) : tr("datos.nombreCorto")}
                onChange={(ev) => poner({ datos: e.datos.map((x, j) => (j === i ? { ...x, etiqueta: ev.target.value } : x)) })} />
              <input className={`campo w-24! shrink-0 sm:w-28! ${filaMala === i ? "border-red-400" : ""}`} inputMode="decimal" maxLength={16} value={d.valor} aria-label={tr("datos.numero", { n: i + 1 })}
                placeholder={e.tipo_datos === "numero" ? "87" : ["120", "340", "510"][i] ?? "0"}
                onChange={(ev) => poner({ datos: e.datos.map((x, j) => (j === i ? { ...x, valor: ev.target.value } : x)) })} />
              {e.tipo_datos !== "numero" && e.datos.length > 1 && (
                <button type="button" className="boton shrink-0 px-2 text-xs" aria-label={tr("datos.quitarFila", { n: i + 1 })} onClick={() => poner({ datos: e.datos.filter((_, j) => j !== i) })}>✕</button>
              )}
            </li>
          ))}
        </ul>
        {e.tipo_datos !== "numero" && e.datos.length < MAX_DATOS_3D && (
          <button type="button" className="boton text-xs" onClick={() => poner({ datos: [...e.datos, { etiqueta: "", valor: "" }] })}>{tr("datos.agregarFila")}</button>
        )}
        <p className="text-xs text-tenue">{e.tipo_datos === "pastel" ? tr("datos.pastelAyuda") : tr("datos.filasAyuda", { max: MAX_DATOS_3D })}</p>
      </div>
    </div>
  );
}

function PedestalEscena({ e, poner, cat, info }: Ajustes3d & { info: InfoPlantilla3d }) {
  const tr = useTranslations("escenas.escenas3d");
  return (
    <>
      {info.campos.includes("superficie") && (
        <div className="space-y-1">
          <p className="text-sm">{tr("pedestal")}</p>
          <Muestras valor={e.superficie} opciones={cat.superficies.map((x) => ({ id: x.id, titulo: x.titulo, texto: x.texto, miniatura: x.ph ? miniaturaCuadrada(x.ph) : null, color: e.colores.principal }))} cambiar={(v) => poner({ superficie: v })} />
        </div>
      )}
      {info.campos.includes("adornos") && (
        <div className="space-y-1">
          <p className="text-sm">{tr("lados")}</p>
          <Muestras valor={e.adornos} opciones={cat.adornos.map((x) => ({ id: x.id, titulo: x.titulo, texto: x.texto, miniatura: x.modelos[0] ? miniaturaCuadrada(x.modelos[0].ph) : null }))} cambiar={(v) => poner({ adornos: v })} ancho="lg:grid-cols-5" />
          <p className="text-xs text-tenue">{tr("adornosCredito")}</p>
        </div>
      )}
    </>
  );
}

function EstiloEscena({ e, poner, cat, info, archivoSubido }: Ajustes3d & { info: InfoPlantilla3d; archivoSubido: File | null }) {
  const tr = useTranslations("escenas.escenas3d");
  return (
    <>
      {CON_AMBIENTE_3D.includes(info.id) && (
        <div className="space-y-1">
          <p className="text-sm">{tr("ambiente")}</p>
          <Opciones valor={e.ambiente} opciones={cat.ambientes} cambiar={(v) => poner({ ambiente: v })} />
        </div>
      )}
      {info.campos.includes("movimiento") && (<div className="space-y-1"><p className="text-sm">{tr("comoSeMueve")}</p><Opciones valor={e.movimiento} opciones={cat.movimientos} cambiar={(v) => poner({ movimiento: v })} /></div>)}
      {info.campos.includes("estilo_fondo") && (<div className="space-y-1"><p className="text-sm">{tr("queFlota")}</p><Opciones valor={e.estilo_fondo} opciones={cat.fondos} cambiar={(v) => poner({ estilo_fondo: v })} columnas={2} /></div>)}
      {info.campos.includes("estilo") && (<div className="space-y-1"><p className="text-sm">{tr("deQueMaterial")}</p><Opciones valor={e.estilo} opciones={cat.estilos} cambiar={(v) => poner({ estilo: v })} /></div>)}
      {info.campos.includes("colores_logo") && archivoSubido?.name.toLowerCase().endsWith(".svg") && (
        <div className="space-y-1"><p className="text-sm">{tr("coloresLogo")}</p><Opciones valor={e.colores_logo} opciones={cat.coloresLogo} cambiar={(v) => poner({ colores_logo: v })} columnas={2} /></div>
      )}
    </>
  );
}

function ColoresEscena({ e, poner, cat, info, propios, setPropios }: Ajustes3d & {
  info: InfoPlantilla3d; propios: boolean; setPropios: React.Dispatch<React.SetStateAction<boolean>>;
}) {
  const tr = useTranslations("escenas.escenas3d");
  return (
    <div className="space-y-2">
      <p className="text-sm">{tr("colores")}</p>
      <div className="flex flex-wrap gap-2">
        {cat.paletas.map((p) => (
          <button key={p.id} type="button" aria-pressed={e.paleta === p.id} onClick={() => { poner({ paleta: p.id, colores: { ...p.colores } }); setPropios(false); }}
            className={`flex items-center gap-2 rounded-full border px-2 py-1 text-xs ${e.paleta === p.id ? "border-acento bg-acento/10" : "border-borde hover:border-acento/60"}`}>
            <Puntos c={p.colores} /> {p.nombre}
          </button>
        ))}
        <button type="button" aria-pressed={propios} onClick={() => setPropios((x) => !x)} className={`rounded-full border px-3 py-1 text-xs ${propios || !e.paleta ? "border-acento bg-acento/10" : "border-borde"}`}>
          {e.paleta ? tr("elegirMisColores") : tr("misColores")}
        </button>
      </div>
      {(propios || !e.paleta) && (
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {([["fondo", tr("fondo")], ["principal", info.colores.principal], ...(info.colores.acento ? [["acento", info.colores.acento]] : [])] as [keyof Colores3d, string][]).map(([k, etiqueta]) => (
            <label key={k} className="flex items-center gap-2 text-sm">
              <input type="color" className="h-9 w-12 cursor-pointer rounded border border-borde bg-transparent" value={e.colores[k] ?? "#000000"}
                onChange={(ev) => poner({ paleta: null, colores: { ...e.colores, [k]: ev.target.value } })} />
              {etiqueta}
            </label>
          ))}
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={!!e.colores.fondo2} onChange={(ev) => poner({ paleta: null, colores: { ...e.colores, fondo2: ev.target.checked ? "#000000" : null } })} />
            {tr("degradado")}
            {e.colores.fondo2 && <input type="color" aria-label={tr("degradadoColor")} className="h-7 w-10 cursor-pointer rounded border border-borde bg-transparent" value={e.colores.fondo2} onChange={(ev) => poner({ colores: { ...e.colores, fondo2: ev.target.value } })} />}
          </label>
        </div>
      )}
    </div>
  );
}

function FondoEscena({ e, poner, cat, fondoSubido, vistaFondo, elegirFondo }: Ajustes3d & {
  fondoSubido: File | null; vistaFondo: string | null; elegirFondo: (archivo: File | null) => void;
}) {
  const tr = useTranslations("escenas.escenas3d");
  return (
    <div className="space-y-2">
      <p className="text-sm">{tr("queDetras")}</p>
      <Opciones valor={e.fondo_salida} opciones={cat.fondosSalida} cambiar={(v) => poner({ fondo_salida: v })} columnas={2} />
      {e.fondo_salida === "lugar" && <ElegirLugar enFila valor={e.lugar} cambiar={(id) => poner({ lugar: id })} />}
      {e.fondo_salida === "foto" && (
        <div className="flex flex-wrap gap-1" role="group" aria-label={tr("deDondeFoto")}>
          {([["subir", tr("fotoTuya")], ["lugar", tr("fotoLugar")]] as const).map(([id, titulo]) => (
            <button key={id} type="button" aria-pressed={e.modoFoto === id} onClick={() => poner({ modoFoto: id })}
              className={`rounded-full border px-3 py-1 text-xs ${e.modoFoto === id ? "border-acento bg-acento/10" : "border-borde hover:border-acento/60"}`}>
              {titulo}
            </button>
          ))}
        </div>
      )}
      {e.fondo_salida === "foto" && e.modoFoto === "lugar" && <ElegirFoto enFila valor={e.foto_lugar} cambiar={(id) => poner({ foto_lugar: id })} vertical={e.formato === "9:16"} />}
      {e.fondo_salida === "foto" && e.modoFoto === "subir" && (
        <div className="flex flex-wrap items-center gap-3">
          {vistaFondo && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={vistaFondo} alt={tr("tuFotoFondo")} className="h-20 w-20 rounded border border-borde object-cover" />
          )}
          <label className="boton cursor-pointer">
            {fondoSubido ? tr("cambiarFondo") : tr("subirFondo")}
            <input type="file" className="sr-only" accept=".png,.jpg,.jpeg,.webp" onChange={(ev) => elegirFondo(ev.target.files?.[0] ?? null)} />
          </label>
          <p className="w-full text-xs text-tenue">{tr("fondoAyuda")}</p>
        </div>
      )}
      {e.fondo_salida === "transparente" && <p className="text-xs text-tenue">{tr("transparenteAyuda")}</p>}
    </div>
  );
}

function SalidaEscena({ e, poner, cat, destino }: Ajustes3d & { destino?: Destino3d }) {
  const tr = useTranslations("escenas.escenas3d");
  return (
    <>
      {!destino && e.plantilla !== "personaje" && (
        <div className="space-y-1"><p className="text-sm">{tr("videoOImagen")}</p><Opciones valor={e.salida} opciones={cat.salidas} cambiar={(v) => poner({ salida: v })} columnas={2} /></div>
      )}
      {!destino && <Opciones valor={e.formato} opciones={cat.formatos} cambiar={(v) => poner({ formato: v })} />}
      {destino && <p className="text-xs text-tenue">{tr("mismaForma")}</p>}
      {e.plantilla === "personaje" && <p className="text-xs text-tenue">{tr("duraVoz", { conSeg: e.modoVoz === "escribir" && e.dialogo.trim() ? "si" : "no", seg: segundosDe(e.dialogo) })}</p>}
      {e.salida === "video" && e.plantilla !== "personaje" && (
        <label className="block space-y-1">
          <span className="text-sm">{tr.rich("duracion", { n: e.duracion, b: (c) => <strong>{c}</strong> })}</span>
          <input type="range" className="w-full max-w-sm" min={DURACION_3D.min} max={DURACION_3D.max} step={1} value={e.duracion} onChange={(ev) => poner({ duracion: Number(ev.target.value) })} />
        </label>
      )}
      <div className="space-y-1">
        <p className="text-sm">{tr("aspecto")}</p>
        <Muestras valor={e.acabado} cambiar={(v) => poner({ acabado: v })} opciones={cat.acabados.map((a) => ({ ...a, miniatura: `/api/escenas-3d/previa/aspecto-${a.id}` }))} />
      </div>
    </>
  );
}

function CalidadEscena({ e, poner, cat, info }: Ajustes3d & { info: InfoPlantilla3d }) {
  const tr = useTranslations("escenas.escenas3d");
  const ambiente = CON_AMBIENTE_3D.includes(info.id) ? e.ambiente : "ninguno";
  return (
    <Opciones conTexto valor={e.calidad} cambiar={(v) => poner({ calidad: v })} opciones={cat.calidades.map((c) => ({
      ...c,
      texto: `${c.texto} ${tr("unosMin", { n: e.plantilla === "personaje" ? minutosEstimados(c.id, segundosDe(e.dialogo) + 1, true, "video", ambiente) : minutosEstimados(c.id, e.duracion, true, e.salida, ambiente) })}`,
    }))} />
  );
}

function AccionCrear({ e, destino, falta, enviando, guarde, crear, error }: {
  e: Estado3d; destino?: Destino3d; falta: string | null; enviando: boolean;
  guarde: ReturnType<typeof useGuardeAntes>; crear: () => Promise<void>; error: string | null;
}) {
  const tr = useTranslations("escenas.escenas3d");
  return (
    <div className="space-y-2">
      <AvisoTarjeta g={guarde}>{tr("avisoTarjeta")}</AvisoTarjeta>
      <SelectorModelo tarea="escenas" />
      <button type="button" className="boton boton-primario" disabled={!!falta || enviando || !guarde.guardado}
        aria-describedby={falta || !guarde.guardado ? guarde.idFalta : undefined} onClick={() => void crear()}>
        {enviando ? tr("enviando") : destino ? tr("crearYPoner", { n: destino.numero }) : e.salida === "imagen" ? tr("crearImagen") : tr("crearEscena")}
      </button>
      <LineaFalta id={guarde.idFalta} faltan={faltanConGuardar(guarde, falta ? [falta] : [])} />
      {error && <Aviso tipo="error">{error}</Aviso>}
    </div>
  );
}

/** El asistente completo: plantilla → ajustes → formato y calidad → crear. */
export function CrearEscena3d({ destino, alCrear, plantilla }: { destino?: Destino3d; alCrear?: () => void; plantilla?: Plantilla3d }) {
  const tr = useTranslations("escenas.escenas3d");
  const cat = useCatalogo3d();
  const [e, setE] = useState<Estado3d>(() => inicial(destino, plantilla ?? null));
  // El nombre y el color de «Tu negocio» vienen puestos; no se pisa lo que ya se escribió.
  const { perfil } = usePerfil();
  const [aplicadoPerfil, setAplicadoPerfil] = useState(false);
  if (perfil && !aplicadoPerfil) {
    setAplicadoPerfil(true);
    const v = valoresPara(perfil, "escenas-3d");
    setE((x) => ({ ...x, texto: x.texto || (v.texto === "Mi negocio" ? "" : v.texto), ...(perfil.colores ? { paleta: null, colores: { ...x.colores, principal: v.color } } : {}) }));
  }
  const { archivo: archivoSubido, vista, elegirArchivo } = useArchivoConVista();
  const { archivo: fondoSubido, vista: vistaFondo, elegirArchivo: elegirFondo } = useArchivoConVista();
  const [vozSubida, setVozSubida] = useState<File | null>(null);
  const [propios, setPropios] = useState(false);
  const [entendido, setEntendido] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [listo, setListo] = useState(false);
  const guarde = useGuardeAntes();
  const { datos } = useEscenas3d(30_000);
  const info = e.plantilla ? cat.plantilla(e.plantilla) : null;
  const poner = (x: Partial<Estado3d>) => setE((v) => ({ ...v, ...x }));

  /** Las filas con número (las vacías no cuentan). */
  const cifras = useMemo(() => e.datos.flatMap((d) => {
    const v = numeroEscrito(d.valor);
    return v === null ? [] : [{ etiqueta: d.etiqueta.trim().slice(0, 18), valor: v }];
  }), [e.datos]);
  const filaMala = e.datos.findIndex((d) => d.valor.trim() && numeroEscrito(d.valor) === null);

  const archivos = { archivoSubido, fondoSubido, vozSubida };
  const falta = info
    ? faltaContenido(tr, info, e, archivoSubido, cifras, filaMala) ?? faltaFondoCapasOVoz(tr, info, e, archivos)
    : tr("falta.empieza");

  async function crear() {
    if (!info) return;
    setError(null);
    setEnviando(true);
    try {
      const fd = prepararPedido(e, info, cifras, archivos, destino);
      await pedir("/api/escenas-3d", { method: "POST", body: fd });
      setListo(true);
      alCrear?.();
    } catch (x) {
      setError((x as Error).message);
    } finally {
      setEnviando(false);
    }
  }

  if (listo) {
    return (
      <div className="space-y-2">
        <Aviso tipo="ok">
          {tr("listo.camino", { min: minutosEstimados(e.calidad, e.plantilla === "personaje" ? segundosDe(e.dialogo) + 1 : e.duracion, true, e.plantilla === "personaje" ? "video" : e.salida) })}{" "}
          {destino ? tr("listo.conDestino", { n: destino.numero }) : tr("listo.sinDestino")}
        </Aviso>
        <button type="button" className="boton" onClick={() => { setListo(false); setE(inicial(destino)); elegirArchivo(null); elegirFondo(null); setVozSubida(null); setEntendido(null); }}>{tr("hacerOtra")}</button>
      </div>
    );
  }

  const ajustes = { e, poner, cat };
  const hay = (...campos: InfoPlantilla3d["campos"]) => !!info && campos.some((c) => info.campos.includes(c));
  const paso = (id: "contenido" | "objeto" | "grafico" | "voz" | "pedestal" | "estilo" | "colores" | "fondo" | "salida" | "calidad", contenido: React.ReactNode, aviso = false) => ({ id, titulo: tr(`pasos.${id}`), contenido, aviso });
  /** Los pasos que tiene esta plantilla, en orden. */
  function pasos() {
    const conContenido = !!info && (usaArchivo(info.campos) || usaTexto(e, info.campos) || hay("porcentaje", "aparato", "objeto", "personaje", "capas", "datos"));
    const conEstilo = !!info && (CON_AMBIENTE_3D.includes(info.id) || hay("movimiento", "estilo_fondo", "estilo", "colores_logo"));
    return [
      { id: "forma", titulo: tr("pasos.forma"), contenido: <Galeria {...ajustes} entendido={entendido} setEntendido={setEntendido} conIa={!!datos?.describirConIa} /> },
      info && conContenido && paso("contenido", <>
        {usaArchivo(info.campos) && <ArchivoEscena e={e} info={info} archivoSubido={archivoSubido} vista={vista} elegirArchivo={elegirArchivo} />}
        <ContenidoEscena {...ajustes} info={info} />
        {info.campos.includes("datos") && <EditarDatos {...ajustes} filaMala={filaMala} />}
      </>, !!falta),
      hay("capas") && e.corte === "objeto" && paso("objeto", <ElegirObjeto e={e} poner={poner} />),
      hay("datos") && paso("grafico", <TipoDeGrafico {...ajustes} />),
      hay("personaje") && paso("voz", <EditarVoz e={e} poner={poner} vozSubida={vozSubida} setVozSubida={setVozSubida} />),
      info && conEstilo && paso("estilo", <EstiloEscena {...ajustes} info={info} archivoSubido={archivoSubido} />),
      info && hay("superficie", "adornos") && paso("pedestal", <PedestalEscena {...ajustes} info={info} />),
      info && paso("colores", <ColoresEscena {...ajustes} info={info} propios={propios} setPropios={setPropios} />),
      info && paso("fondo", <FondoEscena {...ajustes} fondoSubido={fondoSubido} vistaFondo={vistaFondo} elegirFondo={elegirFondo} />),
      info && paso("salida", <SalidaEscena {...ajustes} destino={destino} />),
      info && paso("calidad", <>
        <CalidadEscena {...ajustes} info={info} />
        <AccionCrear e={e} destino={destino} falta={falta} enviando={enviando} guarde={guarde} crear={crear} error={error} />
      </>),
    ];
  }

  return (
    <div className="space-y-3">
      <GrupoVentanas grupo={`crear3d${destino?.escena ?? ""}`} etiqueta={tr("pasos.etiqueta")} porDefecto={plantilla ? "contenido" : "forma"} arriba pasoAPaso items={pasos()} />
    </div>
  );
}

// ---------------------------------------------------------------- lista

interface ProyectoV { id: string; nombre: string; versionActual: number }
interface EscenaV { id: string; indice: number; texto: string }

/** Poner una escena 3D hecha en una escena de un video: elegir el video y la escena. */
function UsarEnVideo({ corrida }: { corrida: string }) {
  const tr = useTranslations("escenas.escenas3d");
  const [abierto, setAbierto] = useState(false);
  const [proyectos, setProyectos] = useState<ProyectoV[] | null>(null);
  const [proyecto, setProyecto] = useState("");
  const [escenas, setEscenas] = useState<EscenaV[] | null>(null);
  const [escena, setEscena] = useState("");
  const [estado, setEstado] = useState<"" | "enviando" | "listo">("");
  const [error, setError] = useState<string | null>(null);
  async function abrir() {
    setAbierto(true);
    try {
      const r = await pedir<{ proyectos: ProyectoV[] }>("/api/proyectos");
      setProyectos(r.proyectos.filter((x) => x.versionActual > 0));
    } catch (e) {
      setError((e as Error).message);
    }
  }
  async function elegirProyecto(id: string) {
    setProyecto(id);
    setEscena("");
    setEscenas(null);
    if (!id) return;
    try {
      setEscenas((await pedir<{ escenas: EscenaV[] }>(`/api/proyectos/${id}`)).escenas);
    } catch (e) {
      setError((e as Error).message);
    }
  }
  async function poner() {
    setError(null);
    setEstado("enviando");
    try {
      await postJson("/api/escenas-3d/usar", { corrida, proyecto, escena });
      setEstado("listo");
    } catch (e) {
      setError((e as Error).message);
      setEstado("");
    }
  }
  if (!abierto) return <button type="button" className="boton text-xs" onClick={() => void abrir()}>{tr("usarEnVideo")}</button>;
  if (estado === "listo") return <Aviso tipo="ok">{tr("yaEnEscena")} <a className="underline" href={ruta(`/proyectos/${proyecto}`)}>{tr("abrirVideo")}</a></Aviso>;
  return (
    <div className="w-full space-y-2 rounded border border-white/10 p-2 text-xs">
      <label className="block space-y-1">
        <span>{tr("enQueVideo")}</span>
        <select className="campo w-full" value={proyecto} onChange={(e) => void elegirProyecto(e.target.value)}>
          <option value="">{tr("eligeVideo")}</option>
          {proyectos?.map((x) => <option key={x.id} value={x.id}>{x.nombre}</option>)}
        </select>
      </label>
      {proyectos?.length === 0 && <p className="text-tenue">{tr("sinVideos")}</p>}
      {escenas && (
        <label className="block space-y-1">
          <span>{tr("enQueEscena")}</span>
          <select className="campo w-full" value={escena} onChange={(e) => setEscena(e.target.value)}>
            <option value="">{tr("eligeEscena")}</option>
            {escenas.map((x) => <option key={x.id} value={x.id}>{`${x.indice + 1}. ${x.texto.slice(0, 70)}${x.texto.length > 70 ? "…" : ""}`}</option>)}
          </select>
        </label>
      )}
      {error && <Aviso tipo="error">{error}</Aviso>}
      <div className="flex gap-2">
        <button type="button" className="boton boton-primario" disabled={!escena || estado === "enviando"} onClick={() => void poner()}>{estado === "enviando" ? tr("poniendo") : tr("ponerAqui")}</button>
        <button type="button" className="boton" onClick={() => setAbierto(false)}>{tr("cancelar")}</button>
      </div>
      <p className="text-tenue">{tr("deshacer")}</p>
    </div>
  );
}

export function EnCurso({ trabajos, corridas, recargar }: { trabajos: TrabajoV[]; corridas: CorridaV[]; recargar: () => void }) {
  const tr = useTranslations("escenas.escenas3d");
  const tituloDe = useTituloEscena3d();
  const etapaSimple = useEtapaSimple();
  if (!trabajos.length) return null;
  return (
    <ul className="space-y-2" aria-live="polite">
      {trabajos.map((t) => {
        const c = corridas.find((x) => x.id === t.corrida);
        return (
          <li key={t.id} className="tarjeta space-y-1 p-3 text-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-medium">{c ? tituloDe(c) : tr("escena3d")}</span>
              <button type="button" className="boton text-xs" onClick={async () => { if (confirm(tr("confirmarCancelar"))) { await postJson(`/api/trabajos/${t.id}`, { accion: "cancelar" }).catch(() => {}); recargar(); } }}>{tr("cancelar")}</button>
            </div>
            <p className="text-xs text-tenue">{t.estado === "pendiente" ? tr("enEspera") : etapaSimple(t.etapa, t.estado) || tr("empezando")}</p>
            <Barra valor={t.progreso} />
          </li>
        );
      })}
    </ul>
  );
}

/** Lo que quedó de una escena: la imagen, el video, por qué no salió o que está a medias. */
function MuestraEscena({ c }: { c: CorridaV }) {
  const tr = useTranslations("escenas.escenas3d");
  const tituloDe = useTituloEscena3d();
  const fr = useFraseServidor();
  if (c.estado === "fallida") return <Aviso tipo="error">{tr("noSalio", { error: c.error ? fr(c.error, true) : tr("errorDesconocido") })}</Aviso>;
  if (c.estado === "hecha" && c.imagen) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img className={`max-h-44 w-full rounded object-contain ${c.pedido.fondo_salida === "transparente" ? "fondo-cuadros" : "bg-black"}`} src={archivo(c.imagen)} alt={tituloDe(c)} />;
  }
  if (c.estado === "hecha" && c.video) {
    return c.transparente
      ? <video className="fondo-cuadros max-h-44 w-full rounded" src={archivo(c.transparente)} controls loop playsInline preload="none" />
      : <video className="max-h-44 w-full rounded bg-black" src={archivo(c.video)} poster={c.portada ? archivo(c.portada) : undefined} controls loop playsInline preload="none" />;
  }
  return <p className="text-xs text-tenue">{tr("aMedias")}</p>;
}

function EscenaGuardada({ c, borrando, borrar }: { c: CorridaV; borrando: boolean; borrar: () => void }) {
  const tr = useTranslations("escenas.escenas3d");
  const cat = useCatalogo3d();
  const tituloDe = useTituloEscena3d();
  const formato = useFormatter();
  return (
    <li id={`escena-${c.id}`} className="tarjeta space-y-2 p-3 text-sm">
      <MuestraEscena c={c} />
      <p className="font-medium">{tituloDe(c)}</p>
      <p className="text-xs text-tenue">{cat.formatos.find((f) => f.id === c.pedido.formato)?.titulo} · {c.imagen ? tr("imagen") : tr("segundos", { n: c.pedido.duracion })}{c.pedido.fondo_salida === "transparente" ? ` · ${tr("sinFondo")}` : ""} · {formato.dateTime(new Date(c.creada), { dateStyle: "medium", timeStyle: "short" })}</p>
      <div className="flex flex-wrap gap-2">
        {c.estado === "hecha" && (c.video || c.imagen) && <UsarEnVideo corrida={c.id} />}
        {c.estado === "hecha" && c.imagen && <a className="boton text-xs" href={archivo(c.imagen, true)}>{tr("descargarImagen")}</a>}
        {c.estado === "hecha" && c.video && <a className="boton text-xs" href={archivo(c.video, true)}>{c.transparente ? tr("descargarConFondo") : tr("descargar")}</a>}
        {c.estado === "hecha" && c.transparente && <a className="boton text-xs" href={archivo(c.transparente, true)}>{tr("descargarSinFondo")}</a>}
        <button type="button" className="boton text-xs" disabled={borrando} onClick={borrar}>{tr("borrar")}</button>
        {c.estado === "hecha" && <SoloAvanzado><EditarEnBlender corrida={c.id} compacto /></SoloAvanzado>}
      </div>
    </li>
  );
}

function TusEscenas({ corridas, ocupadas, recargar }: { corridas: CorridaV[]; ocupadas: Set<string>; recargar: () => void }) {
  const tr = useTranslations("escenas.escenas3d");
  const fr = useFraseServidor();
  const [falloBorrado, setFalloBorrado] = useState<string>();
  const [borrando, setBorrando] = useState(false);
  const listas = corridas.filter((c) => !ocupadas.has(c.id));
  const { visibles = [], barra, vacio } = useDeNegocio(listas);
  const { pagina, botones } = usePaginado(visibles, [3, 1], "", (c) => `escena-${c.id}`, "geeper:por-ventana:escenas-3d");
  useIrAlAncla(visibles.length > 0);
  if (!listas.length) return <p className="text-sm text-tenue">{tr("ninguna")}</p>;
  async function borrar(id: string) {
    if (!confirm(tr("confirmarBorrar"))) return;
    setFalloBorrado(undefined);
    setBorrando(true);
    try {
      await pedir(`/api/escenas-3d/${id}`, { method: "DELETE" });
      recargar();
    } catch (e) {
      setFalloBorrado(e instanceof Error ? fr(e.message, true) : tr("errorDesconocido"));
    } finally {
      setBorrando(false);
    }
  }
  return (
    <div className="space-y-3">
    {barra}
    {falloBorrado && <Aviso tipo="error">{falloBorrado}</Aviso>}
    {vacio}
    <ul className="rejilla-tarjetas gap-3">
      {pagina.map((c) => (
        <EscenaGuardada key={c.id} c={c} borrando={borrando} borrar={() => void borrar(c.id)} />
      ))}
    </ul>
    {botones}
    </div>
  );
}

/** Generadores 3D con IA en la nube: de pago, bloqueados (decisión del dueño, 2026-11-25). */
function DePago() {
  const tr = useTranslations("escenas.escenas3d.dePago");
  const servicios: [string, string][] = [["Meshy", tr("meshy")], ["Tripo", tr("tripo")], ["Hyper3D Rodin", tr("rodin")], ["World Labs", tr("worldLabs")]];
  return (
    <details className="tarjeta p-3 text-sm">
      <summary className="cursor-pointer text-tenue">{tr("titulo")}</summary>
      <div className="mt-2 space-y-2">
        <p className="text-tenue">
          {tr("explica")}
        </p>
        <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {servicios.map(([n, q]) => (
            <li key={n} className="rounded border border-borde p-2 opacity-70">
              <span className="font-medium">{n}</span> <span className="text-xs text-amber-200">· {tr("dePago")}</span>
              <span className="block text-xs text-tenue">{tr("crea", { que: q })}</span>
            </li>
          ))}
        </ul>
      </div>
    </details>
  );
}

/** `forma`: la forma que viene elegida al llegar (p. ej. «objeto» desde la portada), si existe. */
export function PaginaEscenas3d({ forma }: { forma?: string } = {}) {
  const tr = useTranslations("escenas.escenas3d");
  const plantilla = forma && forma in INFO_PLANTILLAS ? (forma as Plantilla3d) : undefined;
  const { datos, error, recargar } = useEscenas3d(4000);
  const ocupadas = useMemo(() => new Set((datos?.trabajos ?? []).map((t) => t.corrida).filter(Boolean) as string[]), [datos]);
  return (
    <section className="space-y-3">
      <header className="space-y-1">
        <h1 className="titulo-pagina">{tr("titulo")}</h1>
        <p className="text-sm text-tenue max-lg:hidden lg:max-w-none!">{tr("intro")}</p>
        <EnlaceWorkflows categoria="3D" />
      </header>
      {error && <Aviso tipo="error">{error}</Aviso>}
      {!datos && <p className="text-tenue">{tr("cargando")}</p>}
      {datos && !datos.blender.listo && <PrepararBlender datos={datos} recargar={() => void recargar()} />}
      {datos && (
        <Secciones grupo="escenas3d" etiqueta={tr("titulo")} porDefecto={datos.blender.listo ? "crear" : "tuyas"} items={[
          datos.blender.listo && { id: "crear", titulo: tr("secciones.crear"), contenido: (
            <div className="tarjeta p-4 max-sm:p-2">
              <CrearEscena3d plantilla={plantilla} alCrear={() => void recargar()} />
            </div>
          ) },
          { id: "tuyas", titulo: tr("tusEscenas"), aviso: datos.trabajos.length > 0, contenido: (
            <>
              {datos.trabajos.length > 0 && (
                <div className="space-y-2">
                  <h2 className="font-medium">{tr("haciendose")}</h2>
                  <EnCurso trabajos={datos.trabajos} corridas={datos.corridas} recargar={() => void recargar()} />
                </div>
              )}
              <VerEnBiblioteca categoria="3d" />
              <TusEscenas corridas={datos.corridas} ocupadas={ocupadas} recargar={() => void recargar()} />
            </>
          ) },
          { id: "mas", titulo: tr("secciones.mas"), contenido: <>{datos.blender.listo && <ModeloLigero />}<SoloAvanzado><DePago /></SoloAvanzado></> },
        ]} />
      )}
    </section>
  );
}
