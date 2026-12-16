"use client";
import { EnlaceWorkflows } from "@/components/enlace-workflows";
import { SelectorModelo } from "@/components/selector-modelo";
import { valoresPara } from "@/lib/presets";
import { usePerfil } from "./use-perfil";
import { SoloAvanzado } from "./solo-avanzado";
import { useEffect, useMemo, useState } from "react";
import { Aviso, AvisoTarjeta, Barra, LineaFalta, archivo, faltanConGuardar, pedir, postJson, useGuardeAntes, useSondeo } from "./comun";
import { EditarEnBlender } from "./editar-en-blender";
import { ElegirFoto } from "./elegir-foto";
import { ElegirLugar } from "./elegir-lugar";
import { ADORNOS_3D, miniaturaCuadrada, SUPERFICIES_3D, type Adornos3d, type Superficie3d } from "@/lib/polyhaven-catalogo";
import { Escuchar } from "./elegir-voz";
import {
  ACABADOS_3D, AMBIENTES_3D, APARATOS_3D, PILAS_3D, CALIDADES_3D, CON_AMBIENTE_3D, COLORES_CAPAS_3D, COLORES_LOGO, CORTES_3D, MAX_CAPAS_3D, DURACION_3D, ESCENARIOS_3D, ESTILOS_3D, FONDOS_3D, FONDOS_SALIDA_3D, FORMATOS_3D, INFO_PLANTILLAS, MAX_DATOS_3D, MAX_DIALOGO, MAX_PUNTOS_3D, MOVIMIENTOS_3D, OBJETOS_3D, PALETAS_3D,
  PERSONAJES_3D, PLANTILLAS_3D, SALIDAS_3D, TIPOS_DATOS_3D, minutosEstimados,
  type Acabado3d, type Ambiente3d, type Calidad3d, type Colores3d, type Corte3d, type Escenario3d, type FondoSalida3d, type Formato3d, type Objeto3d, type Personaje3d, type Plantilla3d, type Salida3d, type TipoDatos3d,
} from "@/lib/escenas3d-catalogo";
import { ruta } from "@/lib/web";
import { useIrAlAncla } from "./ir-al-ancla";
import { VerEnBiblioteca } from "./ver-en-biblioteca";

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

function Opciones<T extends string>({ valor, opciones, cambiar, columnas = 3 }: { valor: T; opciones: readonly { id: T; titulo: string; texto?: string }[]; cambiar: (v: T) => void; columnas?: 2 | 3 }) {
  return (
    <div className={`grid grid-cols-1 gap-2 ${columnas === 2 ? "sm:grid-cols-2" : "sm:grid-cols-3"}`}>
      {opciones.map((o) => (
        <button key={o.id} type="button" aria-pressed={valor === o.id} onClick={() => cambiar(o.id)}
          className={`rounded-lg border p-2 text-left ${valor === o.id ? "border-acento bg-acento/10" : "border-borde hover:border-acento/60"}`}>
          <span className="block text-sm font-medium">{o.titulo}</span>
          {o.texto && <span className="block text-xs text-tenue">{o.texto}</span>}
        </button>
      ))}
    </div>
  );
}

/** Como `Opciones`, con una muestra cuadrada arriba (una miniatura de Poly Haven o el color). */
function Muestras<T extends string>({ valor, opciones, cambiar, ancho = "lg:grid-cols-8" }: { valor: T; opciones: readonly { id: T; titulo: string; texto: string; miniatura: string | null; color?: string }[]; cambiar: (v: T) => void; ancho?: "lg:grid-cols-8" | "lg:grid-cols-5" }) {
  return (
    <div className={`grid grid-cols-2 gap-2 sm:grid-cols-4 ${ancho}`}>
      {opciones.map((o) => (
        <button key={o.id} type="button" aria-pressed={valor === o.id} onClick={() => cambiar(o.id)} title={o.texto}
          className={`overflow-hidden rounded-lg border text-left ${valor === o.id ? "border-acento bg-acento/10 ring-2 ring-acento" : "border-borde hover:border-acento/60"}`}>
          {o.miniatura ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={o.miniatura} alt="" loading="lazy" className="aspect-[2/1] w-full bg-black/30 object-cover lg:aspect-[4/3]" />
          ) : (
            <span className={`block aspect-[2/1] w-full lg:aspect-[4/3] ${o.color ? "" : "bg-white/5"}`} style={o.color ? { background: o.color } : undefined} aria-hidden />
          )}
          <span className="block px-2 pt-1 text-sm font-medium">{o.titulo}</span>
          <span className="block px-2 pb-1.5 text-xs text-tenue">{o.texto}</span>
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
    <fieldset className="space-y-3">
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
    return <Aviso tipo="alerta">En este equipo el programa de 3D no se instala solo: avísale a quien instaló Geeper.</Aviso>;
  }
  return (
    <div className="tarjeta space-y-3 p-4">
      <p className="font-medium">Para hacer escenas 3D, Geeper necesita un programa de 3D</p>
      {!corto && (
        <p className="text-sm text-tenue">
          Es un programa gratuito de 3D que usan estudios de todo el mundo. Geeper lo usa por detrás: tú no tienes que abrirlo ni
          aprender a usarlo. Se baja una sola vez (unos {i.mb ?? 400} MB) de la página oficial y se comprueba que sea el archivo original.
        </p>
      )}
      <button type="button" className="boton boton-primario" disabled={trabajando} onClick={() => void instalar()}>
        {trabajando ? "Instalando…" : "Instalarlo con un clic"}
      </button>
      {trabajando && (
        <div className="space-y-1" aria-live="polite">
          <Barra valor={i.progreso} />
          <p className="text-xs text-tenue">{i.detalle}</p>
        </div>
      )}
      {i.fase === "error" && <Aviso tipo="error">No se pudo instalar: {i.detalle} Revisa la conexión y vuelve a intentar.</Aviso>}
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

const UNIDADES = [{ id: "", titulo: "Ninguna" }, { id: "%", titulo: "%" }, { id: "$", titulo: "$" }, { id: "kg", titulo: "kg" }] as const;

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
  voz: "ef_dora",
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
      <p className="text-sm">¿Qué objeto?</p>
      <div className="rejilla-miniaturas gap-2">
        {OBJETOS_3D.map((o) => {
          const sel = e.objeto === o.id;
          return (
            <button key={o.id} type="button" aria-pressed={sel} onClick={() => poner({ objeto: o.id })}
              className={`overflow-hidden rounded-lg border text-left transition-colors ${sel ? "border-acento ring-2 ring-acento" : "border-borde hover:border-acento/60"}`}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={`/api/escenas-3d/previa/objeto-${o.id}`} alt="" className="aspect-square w-full bg-black/20 object-cover" loading="lazy" />
              <span className="block p-2">
                <span className="block text-sm font-medium">{o.titulo}</span>
                <span className="block text-xs text-tenue lg:hidden">{o.texto}</span>
              </span>
            </button>
          );
        })}
      </div>
      <p className="hidden text-xs text-tenue lg:block">{OBJETOS_3D.find((o) => o.id === e.objeto)!.texto}</p>
      <div className="flex items-center gap-3">
        {previa && !fallo && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={previa} alt={`Forma de ${OBJETOS_3D.find((o) => o.id === e.objeto)!.titulo.toLowerCase()} con tus colores`} onError={() => setFallo(true)}
            className="h-28 w-28 rounded border border-borde bg-white object-contain" />
        )}
        <p className="text-xs text-tenue">
          {fallo ? "No pude mostrar la vista previa ahora, pero puedes crearla igual." : "Así queda la forma con tus colores. En el video tendrá luz, brillo y movimiento."}
        </p>
      </div>
    </div>
  );
}

/** «Descríbelo y lo armo»: el modelo local elige la plantilla y los ajustes; la persona los revisa abajo. */
function Describir({ conIa, aplicar }: { conIa: boolean; aplicar: (s: Partial<Estado3d> & { explicacion: string }) => void }) {
  const [texto, setTexto] = useState("");
  const [pensando, setPensando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [escribiendo, setEscribiendo] = useState(false);
  const ejemplos = ["Un título dorado que diga «Gran apertura»", "Un gráfico de barras: enero 120, febrero 340, marzo 510", "Mi logo girando en metal sobre fondo negro", "Una caja de regalo rosa que revele «¡Sorteo!»"];
  async function armar() {
    setError(null);
    setPensando(true);
    try {
      const s = await postJson<Omit<Estado3d, "paleta" | "formato" | "duracion" | "calidad" | "colores_logo" | "datos" | "salida" | "fondo_salida" | "lugar" | "modoFoto" | "foto_lugar" | "superficie" | "adornos" | "acabado" | "ambiente" | "escenario" | "puntos" | "capas" | "corte"> & { datos: { etiqueta: string; valor: number }[]; explicacion: string; origen: string }>("/api/escenas-3d/describir", { texto });
      const datos = s.datos.length ? s.datos.map((d) => ({ etiqueta: d.etiqueta, valor: String(d.valor) })) : undefined;
      aplicar({ ...s, datos, paleta: null });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setPensando(false);
    }
  }
  return (
    <div className="space-y-2 rounded-lg border border-dashed border-borde p-3">
      <p className="text-sm font-medium">O descríbelo con tus palabras y yo la armo</p>
      <textarea className="campo min-h-20 w-full" maxLength={600} value={texto} onChange={(e) => setTexto(e.target.value)}
        placeholder="Ej.: un título en 3D rojo que diga «Promo 2x1» y que caiga rebotando" aria-label="Describe la escena 3D" onFocus={() => setEscribiendo(true)} />
      {/* Los ejemplos aparecen al ir a escribir: antes compiten con las formas de arriba. */}
      <div className="flex flex-wrap gap-1" hidden={!escribiendo && !texto}>
        {ejemplos.map((x) => <button key={x} type="button" className="rounded-full border border-borde px-2 py-0.5 text-xs text-tenue hover:text-white" onClick={() => setTexto(x)}>{x}</button>)}
      </div>
      <button type="button" className="boton" disabled={pensando || texto.trim().length < 3} onClick={() => void armar()}>{pensando ? "Pensando…" : "Armar con esta descripción"}</button>
      {pensando && conIa && <p className="text-xs text-tenue" aria-live="polite">El asistente de tu PC está leyendo lo que escribiste (puede tardar hasta un minuto).</p>}
      {error && <Aviso tipo="error">{error}</Aviso>}
    </div>
  );
}

interface VozKokoro { voz: string; nombre: string; detalle: string }

/** El personaje: cuál, qué dice y con qué voz (escuchándolas), o una grabación propia. */
function EditarPersonaje({ e, poner, vozSubida, setVozSubida }: { e: Estado3d; poner: (x: Partial<Estado3d>) => void; vozSubida: File | null; setVozSubida: (f: File | null) => void }) {
  const { datos } = useSondeo<{ kokoro: VozKokoro[] }>("/api/voces?idioma=es", 300_000);
  return (
    <div className="space-y-4">
      <div className="space-y-1">
        <p className="text-sm">¿Quién habla?</p>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          {PERSONAJES_3D.map((x) => (
            <button key={x.id} type="button" aria-pressed={e.personaje === x.id} onClick={() => poner({ personaje: x.id })}
              className={`flex items-center gap-3 overflow-hidden rounded-xl border p-2 text-left ${e.personaje === x.id ? "border-acento ring-2 ring-acento" : "border-borde hover:border-acento/60"}`}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={`/api/escenas-3d/previa/personaje-${x.id}`} alt="" className="h-20 w-16 shrink-0 rounded object-cover" />
              <span>
                <span className="block text-sm font-medium">{x.titulo}</span>
                <span className="block text-xs text-tenue">{x.texto}</span>
              </span>
            </button>
          ))}
        </div>
      </div>
      <div className="space-y-1">
        <p className="text-sm">¿Dónde está?</p>
        <Opciones valor={e.escenario} opciones={ESCENARIOS_3D} cambiar={(v) => poner({ escenario: v })} columnas={2} />
        {e.escenario === "patio" && e.fondo_salida !== "color" && <p className="text-xs text-tenue">El patio sale sólo con el fondo «Color».</p>}
      </div>
      <div className="space-y-2">
        <p className="text-sm">¿Qué dice?</p>
        <div className="flex flex-wrap gap-2">
          {([["escribir", "Lo escribo y elijo una voz"], ["subir", "Subo mi grabación"]] as const).map(([id, t]) => (
            <button key={id} type="button" aria-pressed={e.modoVoz === id} onClick={() => poner({ modoVoz: id })}
              className={`rounded-full border px-3 py-1 text-xs ${e.modoVoz === id ? "border-acento bg-acento/10" : "border-borde hover:border-acento/60"}`}>{t}</button>
          ))}
        </div>
        {e.modoVoz === "escribir" ? (
          <>
            <label className="block space-y-1">
              <textarea className="campo min-h-24 w-full" maxLength={MAX_DIALOGO} value={e.dialogo} onChange={(ev) => poner({ dialogo: ev.target.value })}
                placeholder="Ej.: ¡Hola! Hoy te cuento tres trucos para ahorrar en el súper." aria-label="Lo que dice el personaje" />
              <span className="block text-xs text-tenue">{e.dialogo.length} de {MAX_DIALOGO} letras{e.dialogo.trim() ? ` · unos ${segundosDe(e.dialogo)} segundos` : ""}. Escribe como hablas, con comas y puntos.</span>
            </label>
            <p className="text-sm">Elige la voz escuchándola</p>
            <ul className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              {(datos?.kokoro ?? []).map((k) => (
                <li key={k.voz} className={`space-y-2 rounded-lg border p-2 ${e.voz === k.voz ? "border-acento bg-acento/10" : "border-borde"}`}>
                  <button type="button" className="block w-full text-left" aria-pressed={e.voz === k.voz} onClick={() => poner({ voz: k.voz })}>
                    <span className="block text-sm font-medium">{k.nombre}{e.voz === k.voz ? " ✓" : ""}</span>
                    <span className="block text-xs text-tenue">{k.detalle}</span>
                  </button>
                  <Escuchar kokoro={k.voz} />
                </li>
              ))}
            </ul>
          </>
        ) : (
          <div className="flex flex-wrap items-center gap-3">
            <label className="boton cursor-pointer">
              {vozSubida ? "Cambiar la grabación" : "Subir mi grabación"}
              <input type="file" className="sr-only" accept=".mp3,.wav,.m4a,.ogg,.webm,audio/*" onChange={(ev) => setVozSubida(ev.target.files?.[0] ?? null)} />
            </label>
            {vozSubida && <span className="text-xs text-tenue">{vozSubida.name}</span>}
            <p className="w-full text-xs text-tenue">Una grabación de hasta un minuto, con tu voz o la de alguien que te dio permiso. Se oye mejor sin música ni ruido de fondo.</p>
          </div>
        )}
      </div>
      <div className="space-y-2">
        <p className="text-sm">¿Explica por puntos? (opcional)</p>
        {e.puntos.length > 0 && (
          <ol className="space-y-2">
            {e.puntos.map((t, i) => (
              <li key={i} className="flex items-center gap-2">
                <span className="w-4 text-xs text-tenue" aria-hidden>{i + 1}.</span>
                <input className="campo min-w-0 flex-1" maxLength={40} value={t} aria-label={`Punto ${i + 1}`} placeholder="Ej.: Haz una lista"
                  onChange={(ev) => poner({ puntos: e.puntos.map((x, j) => (j === i ? ev.target.value : x)) })} />
                <button type="button" className="boton text-xs" aria-label={`Quitar el punto ${i + 1}`} onClick={() => poner({ puntos: e.puntos.filter((_, j) => j !== i) })}>Quitar</button>
              </li>
            ))}
          </ol>
        )}
        {e.puntos.length < MAX_PUNTOS_3D && <button type="button" className="boton text-xs" onClick={() => poner({ puntos: [...e.puntos, ""] })}>Agregar un punto</button>}
        <p className="text-xs text-tenue">
          Salen en un cartel y se resalta el que está diciendo. {e.modoVoz === "escribir" ? "Arriba, escribe una frase para cada punto, en el mismo orden." : "En tu grabación, haz una pausa corta antes de cada punto."}
        </p>
      </div>
    </div>
  );
}

/** «Por dentro»: las capas con su color, y si se ven separadas o dentro de un objeto cortado. */
function EditarCapas({ e, poner }: { e: Estado3d; poner: (x: Partial<Estado3d>) => void }) {
  const cambiar = (i: number, x: Partial<Estado3d["capas"][number]>) => poner({ capas: e.capas.map((c, j) => (j === i ? { ...c, ...x } : c)) });
  return (
    <div className="space-y-3">
      <div className="space-y-2">
        <p className="text-sm">Las capas, de arriba hacia abajo</p>
        <ol className="space-y-2">
          {e.capas.map((c, i) => (
            <li key={i} className="flex items-center gap-2">
              <input type="color" className="h-9 w-10 shrink-0 cursor-pointer rounded border border-borde bg-transparent" value={c.color} aria-label={`Color de la capa ${i + 1}`} onChange={(ev) => cambiar(i, { color: ev.target.value })} />
              <input className="campo min-w-0 flex-1" maxLength={24} value={c.nombre} aria-label={`Nombre de la capa ${i + 1}`} placeholder={["Ej.: Pan", "Ej.: Queso", "Ej.: Carne", "Ej.: Lechuga", "Ej.: Pan de abajo"][i]} onChange={(ev) => cambiar(i, { nombre: ev.target.value })} />
              {e.capas.length > 2 && <button type="button" className="boton text-xs" aria-label={`Quitar la capa ${i + 1}`} onClick={() => poner({ capas: e.capas.filter((_, j) => j !== i) })}>Quitar</button>}
            </li>
          ))}
        </ol>
        {e.capas.length < MAX_CAPAS_3D && <button type="button" className="boton text-xs" onClick={() => poner({ capas: [...e.capas, { nombre: "", color: COLORES_CAPAS_3D[e.capas.length]! }] })}>Agregar una capa</button>}
        <p className="text-xs text-tenue">Es un esquema para explicar, no una imagen del producto real.</p>
      </div>
      <Opciones valor={e.corte} opciones={CORTES_3D} cambiar={(v) => poner({ corte: v })} columnas={2} />
      {e.corte === "objeto" && <ElegirObjeto e={e} poner={poner} />}
    </div>
  );
}

/** El asistente completo: plantilla → ajustes → formato y calidad → crear. */
/** Formas que se ven al llegar; el resto, con «Ver más formas». */
const GALERIA_3D = 6;

export function CrearEscena3d({ destino, alCrear, plantilla }: { destino?: Destino3d; alCrear?: () => void; plantilla?: Plantilla3d }) {
  const [e, setE] = useState<Estado3d>(() => inicial(destino, plantilla ?? null));
  const [todas, setTodas] = useState(false);
  // El nombre y el color de «Tu negocio» vienen puestos; no se pisa lo que ya se escribió.
  const { perfil } = usePerfil();
  const [aplicadoPerfil, setAplicadoPerfil] = useState(false);
  if (perfil && !aplicadoPerfil) {
    setAplicadoPerfil(true);
    const v = valoresPara(perfil, "escenas-3d");
    setE((x) => ({ ...x, texto: x.texto || (v.texto === "Mi negocio" ? "" : v.texto), ...(perfil.colores ? { paleta: null, colores: { ...x.colores, principal: v.color } } : {}) }));
  }
  const [archivoSubido, setArchivo] = useState<File | null>(null);
  const [vista, setVista] = useState<string | null>(null);
  const [fondoSubido, setFondo] = useState<File | null>(null);
  const [vozSubida, setVozSubida] = useState<File | null>(null);
  const [vistaFondo, setVistaFondo] = useState<string | null>(null);
  const [propios, setPropios] = useState(false);
  const [entendido, setEntendido] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [listo, setListo] = useState(false);
  const guarde = useGuardeAntes();
  const { datos } = useEscenas3d(30_000);
  const info = e.plantilla ? INFO_PLANTILLAS[e.plantilla] : null;
  const ambiente = info && CON_AMBIENTE_3D.includes(info.id) ? e.ambiente : "ninguno";
  const poner = (x: Partial<Estado3d>) => setE((v) => ({ ...v, ...x }));

  function elegirArchivo(f: File | null) {
    setArchivo(f);
    setVista((antes) => {
      if (antes) URL.revokeObjectURL(antes);
      return f ? URL.createObjectURL(f) : null;
    });
  }

  function elegirFondo(f: File | null) {
    setFondo(f);
    setVistaFondo((antes) => {
      if (antes) URL.revokeObjectURL(antes);
      return f ? URL.createObjectURL(f) : null;
    });
  }

  /** Las filas con número (las vacías no cuentan). */
  const cifras = useMemo(() => e.datos.flatMap((d) => {
    const v = numeroEscrito(d.valor);
    return v === null ? [] : [{ etiqueta: d.etiqueta.trim().slice(0, 18), valor: v }];
  }), [e.datos]);
  const filaMala = e.datos.findIndex((d) => d.valor.trim() && numeroEscrito(d.valor) === null);

  const falta = useMemo(() => {
    if (!info) return "Elige cómo empieza.";
    if (info.obligatorios.includes("texto") && !e.texto.trim()) return "Escribe el texto.";
    if (info.obligatorios.includes("imagen") && !archivoSubido) return "Sube la foto de tu producto.";
    if (info.obligatorios.includes("logo") && !archivoSubido) return "Sube tu logo.";
    if (info.obligatorios.includes("pantalla") && !archivoSubido) return "Sube la captura o el video que se verá en la pantalla.";
    if (info.obligatorios.includes("datos")) {
      if (filaMala >= 0) return `En la fila ${filaMala + 1}, el número no se entiende (escribe sólo cifras, como 1200 o 3.5).`;
      if (!cifras.length) return "Escribe al menos un número.";
      if (e.tipo_datos === "pastel" && cifras.length < 2) return "Para el anillo hacen falta al menos dos partes.";
    }
    if (e.fondo_salida === "foto" && e.modoFoto === "subir" && !fondoSubido) return "Sube la foto de fondo (o elige otro fondo).";
    if (e.fondo_salida === "foto" && e.modoFoto === "lugar" && !e.foto_lugar) return "Elige la foto del lugar (o elige otro fondo).";
    if (e.fondo_salida === "lugar" && !e.lugar) return "Elige el lugar (o elige otro fondo).";
    if (info.obligatorios.includes("capas") && e.capas.filter((c) => c.nombre.trim()).length < 2) return "Escribe al menos dos capas.";
    if (e.plantilla === "personaje" && e.modoVoz === "escribir" && !e.dialogo.trim()) return "Escribe lo que dice el personaje.";
    if (e.plantilla === "personaje" && e.modoVoz === "subir" && !vozSubida) return "Sube tu grabación.";
    return null;
  }, [info, e.texto, e.tipo_datos, e.fondo_salida, e.lugar, e.modoFoto, e.foto_lugar, e.plantilla, e.modoVoz, e.dialogo, archivoSubido, fondoSubido, vozSubida, e.capas, cifras, filaMala]);

  async function crear() {
    if (!e.plantilla) return;
    setError(null);
    setEnviando(true);
    try {
      const fd = new FormData();
      const { paleta: _p, modoVoz, modoFoto, ...pedido } = e;
      const conVozSubida = e.plantilla === "personaje" && modoVoz === "subir" && vozSubida;
      fd.set("pedido", JSON.stringify({
        ...pedido, plantilla: e.plantilla, texto: usaTexto(e, info!.campos) ? e.texto : "", datos: info!.campos.includes("datos") ? cifras : [],
        dialogo: e.plantilla === "personaje" && !conVozSubida ? e.dialogo : "",
        // Un personaje es un video con voz: sin «imagen».
        salida: e.plantilla === "personaje" ? "video" : e.salida,
        lugar: e.fondo_salida === "lugar" ? e.lugar : null,
        foto_lugar: e.fondo_salida === "foto" && modoFoto === "lugar" ? e.foto_lugar : null,
        puntos: e.plantilla === "personaje" ? e.puntos.map((x) => x.trim()).filter(Boolean) : [],
        capas: e.plantilla === "capas" ? e.capas.filter((c) => c.nombre.trim()) : [],
        superficie: info!.campos.includes("superficie") ? e.superficie : "color",
        adornos: info!.campos.includes("adornos") ? e.adornos : "ninguno",
      }));
      if (conVozSubida) fd.set("voz", vozSubida);
      if (archivoSubido && (info!.campos.includes("imagen") || info!.campos.includes("logo") || info!.campos.includes("pantalla"))) fd.set("archivo", archivoSubido);
      if (fondoSubido && e.fondo_salida === "foto" && modoFoto === "subir") fd.set("fondo", fondoSubido);
      if (destino) {
        fd.set("proyecto", destino.proyecto);
        fd.set("escena", destino.escena);
      }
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
          ¡En camino! Tarda unos {minutosEstimados(e.calidad, e.plantilla === "personaje" ? segundosDe(e.dialogo) + 1 : e.duracion, true, e.plantilla === "personaje" ? "video" : e.salida)} min.{" "}
          {destino ? `Cuando termine, la escena ${destino.numero} cambia sola (si no te gusta, vuelve atrás en el historial).` : "Puedes seguir usando Geeper: la vas a ver abajo, en «Tus escenas 3D»."}
        </Aviso>
        <button type="button" className="boton" onClick={() => { setListo(false); setE(inicial(destino)); elegirArchivo(null); elegirFondo(null); setVozSubida(null); setEntendido(null); }}>Hacer otra</button>
      </div>
    );
  }

  const aceptaArchivo = e.plantilla === "logo" ? ".svg,.png" : e.plantilla === "pantalla" ? ".png,.jpg,.jpeg,.webp,.mp4,.webm,.mov" : ".png,.jpg,.jpeg,.webp";
  const subidoEsVideo = !!archivoSubido && /\.(mp4|webm|mov)$/i.test(archivoSubido.name);
  return (
    <div className="space-y-6">
      <Paso n={1} titulo="¿Cómo empieza?">
        <div className="rejilla-tarjetas gap-3">
          {PLANTILLAS_3D.filter((id, i) => todas || i < GALERIA_3D || e.plantilla === id).map((id) => {
            const p = INFO_PLANTILLAS[id];
            const sel = e.plantilla === id;
            return (
              <button key={id} type="button" aria-pressed={sel} onClick={() => { poner({ plantilla: id }); setEntendido(null); }}
                className={`overflow-hidden rounded-xl border text-left transition-colors ${sel ? "border-acento ring-2 ring-acento" : "border-borde hover:border-acento/60"}`}>
                <video className="aspect-video w-full bg-black object-cover" src={`/api/escenas-3d/previa/${id}`} autoPlay muted loop playsInline preload="metadata" aria-hidden />
                <span className="block p-2">
                  <span className="block text-sm font-medium">{p.nombre}</span>
                  <span className="block text-xs text-tenue">{p.para}</span>
                </span>
              </button>
            );
          })}
        </div>
        {!todas && PLANTILLAS_3D.length > GALERIA_3D && (
          <button type="button" className="boton" onClick={() => setTodas(true)}>Ver más formas ({PLANTILLAS_3D.length - GALERIA_3D})</button>
        )}
        <Describir conIa={!!datos?.describirConIa} aplicar={(s) => {
          const { explicacion, ...resto } = s;
          poner(resto);
          setEntendido(explicacion);
        }} />
        {entendido && <Aviso tipo="info">{entendido} Revisa los pasos de abajo y cambia lo que quieras.</Aviso>}
      </Paso>

      {info && (
        <Paso n={2} titulo="Ajústala">
          {(info.campos.includes("imagen") || info.campos.includes("logo") || info.campos.includes("pantalla")) && (
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-3">
                {vista && subidoEsVideo && <video src={vista} aria-label="Tu video" className="h-20 w-20 rounded border border-borde bg-white/5 object-contain" muted autoPlay loop playsInline />}
                {vista && !subidoEsVideo && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={vista} alt="Tu imagen" className="h-20 w-20 rounded border border-borde bg-white/5 object-contain" />
                )}
                <label className="boton cursor-pointer">
                  {archivoSubido ? "Cambiar" : info.campos.includes("logo") ? "Subir tu logo" : info.campos.includes("pantalla") ? "Subir tu captura o video" : e.plantilla === "producto" ? "Subir la foto de tu producto" : "Subir una foto (opcional)"}
                  <input type="file" className="sr-only" accept={aceptaArchivo} onChange={(ev) => elegirArchivo(ev.target.files?.[0] ?? null)} />
                </label>
                {archivoSubido && !info.obligatorios.includes("imagen") && !info.obligatorios.includes("logo") && !info.obligatorios.includes("pantalla") && <button type="button" className="boton" onClick={() => elegirArchivo(null)}>Quitar</button>}
              </div>
              <p className="text-xs text-tenue">
                {info.campos.includes("pantalla")
                  ? "Una captura o la grabación de tu app o página (por ejemplo, la de «Desde una página web»). El video se repite y va sin sonido."
                  : info.campos.includes("logo")
                  ? "Con un logo SVG queda en 3D de verdad, con relieve y sus colores. Un PNG queda como una lámina."
                  : "Mejor una foto del producto solo, con fondo transparente (PNG) o liso."}
              </p>
            </div>
          )}
          {info.campos.includes("porcentaje") && (
            <label className="block space-y-1">
              <span className="text-sm">¿Qué porcentaje? <strong>{e.porcentaje}%</strong></span>
              <input type="range" className="w-full" min={0} max={100} step={1} value={e.porcentaje} onChange={(ev) => poner({ porcentaje: Number(ev.target.value) })} />
              <span className="block text-xs text-tenue">Caen exactamente {e.porcentaje} bolitas.</span>
            </label>
          )}
          {info.campos.includes("aparato") && (<div className="space-y-1"><p className="text-sm">¿En qué aparato?</p><Opciones valor={e.aparato} opciones={APARATOS_3D} cambiar={(v) => poner({ aparato: v })} /></div>)}
          {info.campos.includes("objeto") && <ElegirObjeto e={e} poner={poner} />}
          {usaTexto(e, info.campos) && (
            <label className="block space-y-1">
              <span className="text-sm">{info.etiquetaTexto ?? "Texto"}</span>
              <input className="campo w-full" maxLength={80} value={e.texto} onChange={(ev) => poner({ texto: ev.target.value })} placeholder={info.ejemploTexto ? `Ej.: ${info.ejemploTexto}` : ""} />
              <span className="block text-xs text-tenue">Corto se lee mejor: hasta unas 6 palabras.</span>
            </label>
          )}
          {info.campos.includes("personaje") && <EditarPersonaje e={e} poner={poner} vozSubida={vozSubida} setVozSubida={setVozSubida} />}
          {info.campos.includes("capas") && <EditarCapas e={e} poner={poner} />}
          {info.campos.includes("datos") && (
            <div className="space-y-3">
              <div className="space-y-1"><p className="text-sm">¿Qué tipo de gráfico?</p><Opciones valor={e.tipo_datos} opciones={TIPOS_DATOS_3D} cambiar={(v) => poner({ tipo_datos: v })} /></div>
              {e.tipo_datos === "pilas" && (<div className="space-y-1"><p className="text-sm">¿Pilas de qué?</p><Opciones valor={e.pila} opciones={PILAS_3D} cambiar={(v) => poner({ pila: v })} columnas={2} /></div>)}
              <div className="space-y-2">
                <p className="text-sm">{e.tipo_datos === "numero" ? "Tu número (y qué es)" : "Tus datos"}</p>
                <ul className="space-y-2">
                  {(e.tipo_datos === "numero" ? e.datos.slice(0, 1) : e.datos).map((d, i) => (
                    <li key={i} className="flex items-center gap-2">
                      <span className="w-5 shrink-0 text-right text-xs text-tenue" aria-hidden>{i + 1}.</span>
                      <input className="campo min-w-0 flex-1" maxLength={18} value={d.etiqueta} aria-label={`Nombre ${i + 1}`}
                        placeholder={e.tipo_datos === "numero" ? "Ej.: clientes felices" : ["Ej.: Enero", "Ej.: Febrero", "Ej.: Marzo"][i] ?? "Nombre"}
                        onChange={(ev) => poner({ datos: e.datos.map((x, j) => (j === i ? { ...x, etiqueta: ev.target.value } : x)) })} />
                      <input className={`campo w-24! shrink-0 sm:w-28! ${filaMala === i ? "border-red-400" : ""}`} inputMode="decimal" maxLength={16} value={d.valor} aria-label={`Número ${i + 1}`}
                        placeholder={e.tipo_datos === "numero" ? "87" : ["120", "340", "510"][i] ?? "0"}
                        onChange={(ev) => poner({ datos: e.datos.map((x, j) => (j === i ? { ...x, valor: ev.target.value } : x)) })} />
                      {e.tipo_datos !== "numero" && e.datos.length > 1 && (
                        <button type="button" className="boton shrink-0 px-2 text-xs" aria-label={`Quitar la fila ${i + 1}`} onClick={() => poner({ datos: e.datos.filter((_, j) => j !== i) })}>✕</button>
                      )}
                    </li>
                  ))}
                </ul>
                {e.tipo_datos !== "numero" && e.datos.length < MAX_DATOS_3D && (
                  <button type="button" className="boton text-xs" onClick={() => poner({ datos: [...e.datos, { etiqueta: "", valor: "" }] })}>+ Agregar otra fila</button>
                )}
                <p className="text-xs text-tenue">{e.tipo_datos === "pastel" ? "Escribe cuánto es cada parte: Geeper saca los porcentajes." : `Hasta ${MAX_DATOS_3D} filas. Escribe sólo el número (1200, 3.5).`}</p>
              </div>
              <div className="space-y-1">
                <p className="text-sm">¿En qué se miden?</p>
                <div className="flex flex-wrap items-center gap-2">
                  {UNIDADES.map((u) => (
                    <button key={u.id || "nada"} type="button" aria-pressed={e.unidad === u.id} onClick={() => poner({ unidad: u.id })}
                      className={`rounded-full border px-3 py-1 text-xs ${e.unidad === u.id ? "border-acento bg-acento/10" : "border-borde hover:border-acento/60"}`}>{u.titulo}</button>
                  ))}
                  <input className="campo w-32 text-xs" maxLength={12} value={UNIDADES.some((u) => u.id === e.unidad) ? "" : e.unidad} onChange={(ev) => poner({ unidad: ev.target.value })} placeholder="Otra (ej.: litros)" aria-label="Otra unidad" />
                </div>
              </div>
            </div>
          )}
          {CON_AMBIENTE_3D.includes(info.id) && (
            <div className="space-y-1">
              <p className="text-sm">Ambiente</p>
              <Opciones valor={e.ambiente} opciones={AMBIENTES_3D} cambiar={(v) => poner({ ambiente: v })} />
            </div>
          )}
          {info.campos.includes("movimiento") && (<div className="space-y-1"><p className="text-sm">¿Cómo se mueve?</p><Opciones valor={e.movimiento} opciones={MOVIMIENTOS_3D} cambiar={(v) => poner({ movimiento: v })} /></div>)}
          {info.campos.includes("estilo_fondo") && (<div className="space-y-1"><p className="text-sm">¿Qué flota?</p><Opciones valor={e.estilo_fondo} opciones={FONDOS_3D} cambiar={(v) => poner({ estilo_fondo: v })} columnas={2} /></div>)}
          {info.campos.includes("estilo") && (<div className="space-y-1"><p className="text-sm">¿De qué material?</p><Opciones valor={e.estilo} opciones={ESTILOS_3D} cambiar={(v) => poner({ estilo: v })} /></div>)}
          {info.campos.includes("superficie") && (
            <div className="space-y-1">
              <p className="text-sm">¿De qué es el pedestal?</p>
              <Muestras valor={e.superficie} opciones={SUPERFICIES_3D.map((x) => ({ id: x.id, titulo: x.titulo, texto: x.texto, miniatura: x.ph ? miniaturaCuadrada(x.ph) : null, color: e.colores.principal }))} cambiar={(v) => poner({ superficie: v })} />
            </div>
          )}
          {info.campos.includes("adornos") && (
            <div className="space-y-1">
              <p className="text-sm">¿Qué va a los lados?</p>
              <Muestras valor={e.adornos} opciones={ADORNOS_3D.map((x) => ({ id: x.id, titulo: x.titulo, texto: x.texto, miniatura: x.modelos[0] ? miniaturaCuadrada(x.modelos[0].ph) : null }))} cambiar={(v) => poner({ adornos: v })} ancho="lg:grid-cols-5" />
              <p className="text-xs text-tenue">Objetos 3D de verdad, de Poly Haven (polyhaven.com), libres para cualquier uso. Se bajan una vez.</p>
            </div>
          )}
          {info.campos.includes("colores_logo") && archivoSubido?.name.toLowerCase().endsWith(".svg") && (
            <div className="space-y-1"><p className="text-sm">Colores del logo</p><Opciones valor={e.colores_logo} opciones={COLORES_LOGO} cambiar={(v) => poner({ colores_logo: v })} columnas={2} /></div>
          )}
          <div className="space-y-2">
            <p className="text-sm">Colores</p>
            <div className="flex flex-wrap gap-2">
              {PALETAS_3D.map((p) => (
                <button key={p.id} type="button" aria-pressed={e.paleta === p.id} onClick={() => { poner({ paleta: p.id, colores: { ...p.colores } }); setPropios(false); }}
                  className={`flex items-center gap-2 rounded-full border px-2 py-1 text-xs ${e.paleta === p.id ? "border-acento bg-acento/10" : "border-borde hover:border-acento/60"}`}>
                  <Puntos c={p.colores} /> {p.nombre}
                </button>
              ))}
              <button type="button" aria-pressed={propios} onClick={() => setPropios((x) => !x)} className={`rounded-full border px-3 py-1 text-xs ${propios || !e.paleta ? "border-acento bg-acento/10" : "border-borde"}`}>
                {e.paleta ? "Elegir mis colores" : "Mis colores"}
              </button>
            </div>
            {(propios || !e.paleta) && (
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {([["fondo", "Fondo"], ["principal", info.colores.principal], ...(info.colores.acento ? [["acento", info.colores.acento]] : [])] as [keyof Colores3d, string][]).map(([k, etiqueta]) => (
                  <label key={k} className="flex items-center gap-2 text-sm">
                    <input type="color" className="h-9 w-12 cursor-pointer rounded border border-borde bg-transparent" value={e.colores[k] ?? "#000000"}
                      onChange={(ev) => poner({ paleta: null, colores: { ...e.colores, [k]: ev.target.value } })} />
                    {etiqueta}
                  </label>
                ))}
                <label className="flex items-center gap-2 text-sm">
                  <input type="checkbox" checked={!!e.colores.fondo2} onChange={(ev) => poner({ paleta: null, colores: { ...e.colores, fondo2: ev.target.checked ? "#000000" : null } })} />
                  Fondo en degradado
                  {e.colores.fondo2 && <input type="color" aria-label="Color de abajo del degradado" className="h-7 w-10 cursor-pointer rounded border border-borde bg-transparent" value={e.colores.fondo2} onChange={(ev) => poner({ colores: { ...e.colores, fondo2: ev.target.value } })} />}
                </label>
              </div>
            )}
          </div>
          <div className="space-y-2">
            <p className="text-sm">¿Qué va detrás?</p>
            <Opciones valor={e.fondo_salida} opciones={FONDOS_SALIDA_3D} cambiar={(v) => poner({ fondo_salida: v })} columnas={2} />
            {e.fondo_salida === "lugar" && <ElegirLugar valor={e.lugar} cambiar={(id) => poner({ lugar: id })} />}
            {e.fondo_salida === "foto" && (
              <div className="flex flex-wrap gap-1" role="group" aria-label="De dónde sale la foto">
                {([["subir", "Una foto tuya"], ["lugar", "Una foto de un lugar real"]] as const).map(([id, titulo]) => (
                  <button key={id} type="button" aria-pressed={e.modoFoto === id} onClick={() => poner({ modoFoto: id })}
                    className={`rounded-full border px-3 py-1 text-xs ${e.modoFoto === id ? "border-acento bg-acento/10" : "border-borde hover:border-acento/60"}`}>
                    {titulo}
                  </button>
                ))}
              </div>
            )}
            {e.fondo_salida === "foto" && e.modoFoto === "lugar" && <ElegirFoto valor={e.foto_lugar} cambiar={(id) => poner({ foto_lugar: id })} vertical={e.formato === "9:16"} />}
            {e.fondo_salida === "foto" && e.modoFoto === "subir" && (
              <div className="flex flex-wrap items-center gap-3">
                {vistaFondo && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={vistaFondo} alt="Tu foto de fondo" className="h-20 w-20 rounded border border-borde object-cover" />
                )}
                <label className="boton cursor-pointer">
                  {fondoSubido ? "Cambiar la foto de fondo" : "Subir la foto de fondo"}
                  <input type="file" className="sr-only" accept=".png,.jpg,.jpeg,.webp" onChange={(ev) => elegirFondo(ev.target.files?.[0] ?? null)} />
                </label>
                <p className="w-full text-xs text-tenue">Se recorta para llenar el cuadro. Sirve para portadas: tu foto con el título en 3D delante.</p>
              </div>
            )}
            {e.fondo_salida === "transparente" && <p className="text-xs text-tenue">Te da además un archivo sin fondo para ponerlo encima de otro video o imagen. El color de fondo sólo se usa en la vista previa.</p>}
          </div>
        </Paso>
      )}

      {info && (
        <Paso n={3} titulo={e.salida === "imagen" ? "Tamaño y calidad" : "Tamaño, duración y calidad"}>
          {!destino && e.plantilla !== "personaje" && (
            <div className="space-y-1"><p className="text-sm">¿Video o imagen?</p><Opciones valor={e.salida} opciones={SALIDAS_3D} cambiar={(v) => poner({ salida: v })} columnas={2} /></div>
          )}
          {!destino && <Opciones valor={e.formato} opciones={FORMATOS_3D} cambiar={(v) => poner({ formato: v })} />}
          {destino && <p className="text-xs text-tenue">Se hace con la misma forma que tu video.</p>}
          {e.plantilla === "personaje" && <p className="text-xs text-tenue">Dura lo que dura la voz{e.modoVoz === "escribir" && e.dialogo.trim() ? ` (unos ${segundosDe(e.dialogo)} segundos)` : ""}.</p>}
          {e.salida === "video" && e.plantilla !== "personaje" && (
            <label className="block space-y-1">
              <span className="text-sm">Duración: <strong>{e.duracion} segundos</strong></span>
              <input type="range" className="w-full max-w-sm" min={DURACION_3D.min} max={DURACION_3D.max} step={1} value={e.duracion} onChange={(ev) => poner({ duracion: Number(ev.target.value) })} />
            </label>
          )}
          <div className="space-y-1">
            <p className="text-sm">Aspecto</p>
            <Muestras valor={e.acabado} ancho="lg:grid-cols-5" cambiar={(v) => poner({ acabado: v })} opciones={ACABADOS_3D.map((a) => ({ ...a, miniatura: `/api/escenas-3d/previa/aspecto-${a.id}` }))} />
          </div>
          <Opciones valor={e.calidad} cambiar={(v) => poner({ calidad: v })} opciones={CALIDADES_3D.map((c) => ({
            ...c,
            texto: `${c.texto} Unos ${e.plantilla === "personaje" ? minutosEstimados(c.id, segundosDe(e.dialogo) + 1, true, "video", ambiente) : minutosEstimados(c.id, e.duracion, true, e.salida, ambiente)} min.`,
          }))} />
        </Paso>
      )}

      {info && (
        <div className="space-y-2">
          <AvisoTarjeta g={guarde}>Hacer la escena usa la tarjeta de video. Si está ocupada, espera su turno sola.</AvisoTarjeta>
          <SelectorModelo tarea="escenas" />
          <button type="button" className="boton boton-primario" disabled={!!falta || enviando || !guarde.guardado}
            aria-describedby={falta || !guarde.guardado ? guarde.idFalta : undefined} onClick={() => void crear()}>
            {enviando ? "Enviando…" : destino ? `Crear y poner en la escena ${destino.numero}` : e.salida === "imagen" ? "Crear mi imagen 3D" : "Crear mi escena 3D"}
          </button>
          <LineaFalta id={guarde.idFalta} faltan={faltanConGuardar(guarde, falta ? [falta] : [])} />
          {error && <Aviso tipo="error">{error}</Aviso>}
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- lista

interface ProyectoV { id: string; nombre: string; versionActual: number }
interface EscenaV { id: string; indice: number; texto: string }

/** Poner una escena 3D hecha en una escena de un video: elegir el video y la escena. */
function UsarEnVideo({ corrida }: { corrida: string }) {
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
  if (!abierto) return <button type="button" className="boton text-xs" onClick={() => void abrir()}>Usar en un video</button>;
  if (estado === "listo") return <Aviso tipo="ok">Listo: ya está en la escena. <a className="underline" href={ruta(`/proyectos/${proyecto}`)}>Abrir el video</a></Aviso>;
  return (
    <div className="w-full space-y-2 rounded border border-white/10 p-2 text-xs">
      <label className="block space-y-1">
        <span>1. ¿En qué video?</span>
        <select className="campo w-full" value={proyecto} onChange={(e) => void elegirProyecto(e.target.value)}>
          <option value="">Elige un video…</option>
          {proyectos?.map((x) => <option key={x.id} value={x.id}>{x.nombre}</option>)}
        </select>
      </label>
      {proyectos?.length === 0 && <p className="text-tenue">Todavía no tienes videos: crea uno primero.</p>}
      {escenas && (
        <label className="block space-y-1">
          <span>2. ¿En qué escena? (reemplaza su imagen o video)</span>
          <select className="campo w-full" value={escena} onChange={(e) => setEscena(e.target.value)}>
            <option value="">Elige una escena…</option>
            {escenas.map((x) => <option key={x.id} value={x.id}>{`${x.indice + 1}. ${x.texto.slice(0, 70)}${x.texto.length > 70 ? "…" : ""}`}</option>)}
          </select>
        </label>
      )}
      {error && <Aviso tipo="error">{error}</Aviso>}
      <div className="flex gap-2">
        <button type="button" className="boton boton-primario" disabled={!escena || estado === "enviando"} onClick={() => void poner()}>{estado === "enviando" ? "Poniendo…" : "Poner aquí"}</button>
        <button type="button" className="boton" onClick={() => setAbierto(false)}>Cancelar</button>
      </div>
      <p className="text-tenue">Puedes deshacerlo desde el historial del video.</p>
    </div>
  );
}

export function EnCurso({ trabajos, corridas, recargar }: { trabajos: TrabajoV[]; corridas: CorridaV[]; recargar: () => void }) {
  if (!trabajos.length) return null;
  return (
    <ul className="space-y-2" aria-live="polite">
      {trabajos.map((t) => {
        const c = corridas.find((x) => x.id === t.corrida);
        return (
          <li key={t.id} className="tarjeta space-y-1 p-3 text-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-medium">{c?.titulo ?? "Escena 3D"}</span>
              <button type="button" className="boton text-xs" onClick={async () => { if (confirm("¿Cancelar esta escena 3D?")) { await postJson(`/api/trabajos/${t.id}`, { accion: "cancelar" }).catch(() => {}); recargar(); } }}>Cancelar</button>
            </div>
            <p className="text-xs text-tenue">{t.estado === "pendiente" ? "En espera: la tarjeta de video está ocupada con otra cosa." : t.etapa || "Empezando…"}</p>
            <Barra valor={t.progreso} />
          </li>
        );
      })}
    </ul>
  );
}

function TusEscenas({ corridas, ocupadas, recargar }: { corridas: CorridaV[]; ocupadas: Set<string>; recargar: () => void }) {
  const visibles = corridas.filter((c) => !ocupadas.has(c.id));
  useIrAlAncla(visibles.length > 0);
  if (!visibles.length) return <p className="text-sm text-tenue">Todavía no hiciste ninguna. Los videos de arriba son un ejemplo de cada forma: cuando crees la tuya, aparece aquí.</p>;
  async function borrar(id: string) {
    if (!confirm("¿Borrar esta escena 3D? Los videos donde ya la usaste la conservan.")) return;
    await pedir(`/api/escenas-3d/${id}`, { method: "DELETE" }).catch((e: Error) => alert(e.message));
    recargar();
  }
  return (
    <ul className="rejilla-tarjetas gap-3">
      {visibles.map((c) => (
        <li key={c.id} id={`escena-${c.id}`} className="tarjeta space-y-2 p-3 text-sm">
          {c.estado === "hecha" && c.imagen ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img className={`max-h-80 w-full rounded object-contain ${c.pedido.fondo_salida === "transparente" ? "fondo-cuadros" : "bg-black"}`} src={archivo(c.imagen)} alt={c.titulo} />
          ) : c.estado === "hecha" && c.video ? (
            c.transparente ? (
              <video className="fondo-cuadros max-h-80 w-full rounded" src={archivo(c.transparente)} controls loop playsInline preload="none" />
            ) : (
              <video className="max-h-80 w-full rounded bg-black" src={archivo(c.video)} poster={c.portada ? archivo(c.portada) : undefined} controls loop playsInline preload="none" />
            )
          ) : c.estado === "fallida" ? (
            <Aviso tipo="error">No salió: {c.error ?? "error desconocido"}</Aviso>
          ) : (
            <p className="text-xs text-tenue">Se quedó a medias (¿se apagó la PC?). Bórrala y créala de nuevo.</p>
          )}
          <p className="font-medium">{c.titulo}</p>
          <p className="text-xs text-tenue">{FORMATOS_3D.find((f) => f.id === c.pedido.formato)?.titulo} · {c.imagen ? "imagen" : `${c.pedido.duracion} s`}{c.pedido.fondo_salida === "transparente" ? " · sin fondo" : ""} · {new Date(c.creada).toLocaleString("es", { dateStyle: "medium", timeStyle: "short" })}</p>
          <div className="flex flex-wrap gap-2">
            {c.estado === "hecha" && (c.video || c.imagen) && <UsarEnVideo corrida={c.id} />}
            {c.estado === "hecha" && c.imagen && <a className="boton text-xs" href={archivo(c.imagen, true)}>Descargar imagen</a>}
            {c.estado === "hecha" && c.video && <a className="boton text-xs" href={archivo(c.video, true)}>{c.transparente ? "Descargar con fondo" : "Descargar"}</a>}
            {c.estado === "hecha" && c.transparente && <a className="boton text-xs" href={archivo(c.transparente, true)}>Descargar sin fondo</a>}
            <button type="button" className="boton text-xs" onClick={() => void borrar(c.id)}>Borrar</button>
            {c.estado === "hecha" && <SoloAvanzado><EditarEnBlender corrida={c.id} compacto /></SoloAvanzado>}
          </div>
        </li>
      ))}
    </ul>
  );
}

/** Generadores 3D con IA en la nube: de pago, bloqueados (decisión del dueño, 2026-11-25). */
function DePago() {
  const servicios = [
    ["Meshy", "un objeto 3D desde una frase o una foto"],
    ["Tripo", "un objeto 3D desde una foto"],
    ["Hyper3D Rodin", "objetos 3D muy detallados"],
    ["World Labs", "un lugar completo en 3D desde una imagen"],
  ];
  return (
    <details className="tarjeta p-3 text-sm">
      <summary className="cursor-pointer text-tenue">🔒 Objetos 3D creados con IA en la nube (de pago, bloqueado)</summary>
      <div className="mt-2 space-y-2">
        <p className="text-tenue">
          Estos servicios crean objetos 3D con inteligencia artificial en internet. Cada uno cobra por uso con su propia cuenta, así que están
          bloqueados: Geeper hace todo gratis en tu PC. Si algún día quieres usar uno, hace falta tu clave de ese servicio y saber cuánto cuesta.
        </p>
        <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {servicios.map(([n, q]) => (
            <li key={n} className="rounded border border-borde p-2 opacity-70">
              <span className="font-medium">{n}</span> <span className="text-xs text-amber-200">· de pago</span>
              <span className="block text-xs text-tenue">Crea {q}.</span>
            </li>
          ))}
        </ul>
      </div>
    </details>
  );
}

/** `forma`: la forma que viene elegida al llegar (p. ej. «objeto» desde la portada), si existe. */
export function PaginaEscenas3d({ forma }: { forma?: string } = {}) {
  const plantilla = forma && forma in INFO_PLANTILLAS ? (forma as Plantilla3d) : undefined;
  const { datos, error, recargar } = useEscenas3d(4000);
  const ocupadas = useMemo(() => new Set((datos?.trabajos ?? []).map((t) => t.corrida).filter(Boolean) as string[]), [datos]);
  return (
    <section className="space-y-6">
      <header className="space-y-1">
        <h1 className="titulo-pagina">Escenas 3D</h1>
        <p className="text-sm text-tenue">Videos e imágenes en 3D: un título, un gráfico con tus números, tu logo, tu producto o una caja sorpresa. Sirven para tus videos, portadas, publicaciones o para poner encima de otro video. Eliges, cambias el texto y los colores, y Geeper lo hace solo.</p>
        <EnlaceWorkflows categoria="3D" />
      </header>
      {error && <Aviso tipo="error">{error}</Aviso>}
      {!datos && <p className="text-tenue">Cargando…</p>}
      {datos && !datos.blender.listo && <PrepararBlender datos={datos} recargar={() => void recargar()} />}
      {datos?.blender.listo && (
        <div className="tarjeta p-4">
          <CrearEscena3d plantilla={plantilla} alCrear={() => void recargar()} />
        </div>
      )}
      {datos && datos.trabajos.length > 0 && (
        <div className="space-y-2">
          <h2 className="font-medium">Haciéndose ahora</h2>
          <EnCurso trabajos={datos.trabajos} corridas={datos.corridas} recargar={() => void recargar()} />
        </div>
      )}
      {datos && (
        <div className="space-y-2">
          <div className="flex flex-wrap items-baseline justify-between gap-2"><h2 className="font-medium">Tus escenas 3D</h2><VerEnBiblioteca categoria="3d" /></div>
          <TusEscenas corridas={datos.corridas} ocupadas={ocupadas} recargar={() => void recargar()} />
        </div>
      )}
      <SoloAvanzado><DePago /></SoloAvanzado>
    </section>
  );
}
