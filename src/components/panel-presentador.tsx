"use client";
import { SelectorModelo } from "@/components/selector-modelo";
import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { useTextoEspera } from "@/i18n/paneles";
import type { AvatarV } from "./avatares";
import { Aviso, AvisoTarjeta, Barra, LineaFalta, faltanConGuardar, pedir, postJson, useGuardeAntes, useSondeo } from "./comun";
import type { MotorVoz } from "./elegir-voz";
import { useMotorVivo } from "./motor";
import { enlaceAvatares } from "@/lib/asistente-avatar";
import type { Formato, Marco } from "@/lib/esquema";
import { metricas } from "@/lib/formatos";
import { cajaMarco } from "@/lib/marco";
import { resolverMarco, type Zona } from "@/lib/marco-auto";
import { minutosHablar } from "@/lib/tiempo-hablar";
import { ruta } from "@/lib/web";

interface PlanV { modo: string; escenas: { id: string; numero: number }[]; segundos: number; resolucion: string; notas: string[]; avisos: string[] }
interface Datos {
  wan2gp: { listo: boolean; falta: string | null; instalando: boolean };
  avatares: AvatarV[];
  formato: Formato;
  plataformas: NonNullable<Parameters<typeof metricas>[1]>["plataformas"];
  zonas: Zona[];
  vozVideo: { motor: string; voz: string; idioma: string };
  maxSegundos: number;
  calidades: { id: string; nombre: string; categoria: string; minutos: number }[];
  estado: { burbuja: boolean; escenas: string[]; viejoBurbuja: boolean; avatar: string | null };
  /** Dónde está ahora la burbuja ya generada (null si no hay). */
  marcoActual: Marco | null;
  plan: PlanV | null;
  error: string | null;
  trabajos: { id: string; estado: string; etapa: string; progreso: number }[];
}

type Modo = "burbuja" | "pantalla";
type Esquina = "auto" | "abajo-derecha" | "abajo-izquierda" | "arriba-derecha" | "arriba-izquierda";

const ESQUINAS: { id: Esquina; icono: string }[] = [
  { id: "auto", icono: "✦" },
  { id: "arriba-izquierda", icono: "↖" },
  { id: "arriba-derecha", icono: "↗" },
  { id: "abajo-izquierda", icono: "↙" },
  { id: "abajo-derecha", icono: "↘" },
];
/** Cómo habla: al modelo va el texto en inglés (el nombre sale de «presentador.actitud.<id>»). */
const ACTITUDES = [
  { id: "natural", prompt: "" },
  { id: "alegre", prompt: "cheerful and energetic, smiling often" },
  { id: "seria", prompt: "serious and professional, composed expression" },
  { id: "tranquila", prompt: "calm and warm, gentle expressions" },
  { id: "expresiva", prompt: "very enthusiastic and expressive, lively head movements" },
] as const;

/** ¿Habla el video con esta voz? (MPT antepone «kokoro:»). */
const mismaVoz = (video: { motor: string; voz: string }, v: { motor: string; voz: string }) =>
  v.motor !== "kokoro" ? video.motor === v.motor && video.voz === v.voz : video.motor !== "voxcpm" && video.motor !== "wan2gp" && video.voz.split(":").pop() === v.voz;

/** Vista previa a escala de dónde queda el avatar (la misma cuenta que el compilador). */
function Vista({ formato, plataformas, zonas, modo, marco, retrato }: { formato: Formato; plataformas: Datos["plataformas"]; zonas: Zona[]; modo: Modo; marco: Marco; retrato?: string }) {
  const t = useTranslations("paneles.presentador");
  const base = metricas(formato, { plataformas });
  const ancho = formato === "9:16" ? 108 : formato === "1:1" ? 150 : 192;
  const k = ancho / base.W;
  const r = resolverMarco(marco, base, zonas);
  const c = cajaMarco(r, base);
  // Con la burbuja abajo, los subtítulos se corren a su lado (como en el video).
  const m = modo === "burbuja" && r.esquina.startsWith("abajo") ? metricas(formato, { plataformas, burbuja: c }) : base;
  const px = (n: number) => `${Math.round(n * k)}px`;
  return (
    <div className="relative shrink-0 overflow-hidden rounded border border-borde bg-gradient-to-b from-slate-600 to-slate-800" style={{ width: px(m.W), height: px(m.H) }} aria-label={t("vistaPrevia")} role="img">
      {modo === "pantalla" && retrato && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={retrato} alt="" className={`absolute inset-0 h-full w-full ${formato === "16:9" ? "object-contain" : "object-cover"}`} />
      )}
      <div className="absolute rounded bg-white/70" style={{ left: px(m.subs.x + m.subs.w * 0.15), top: px(m.subs.y + m.subs.h * 0.35), width: px(m.subs.w * 0.7), height: px(m.subs.h * 0.3) }} title={t("subtitulos")} />
      {modo === "burbuja" && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={retrato} alt="" className="absolute border-2 border-white object-cover object-top" style={{ left: px(c.x), top: px(c.y), width: px(c.w), height: px(c.h), borderRadius: marco.forma === "circulo" ? "50%" : "18%" }} />
      )}
    </div>
  );
}

const TAMANOS = [
  { id: 0.26, clave: "chica" },
  { id: 0.34, clave: "mediana" },
  { id: 0.45, clave: "grande" },
] as const;

interface Props {
  proyectoId: string; escenas: { id: string; numero: number; texto: string }[]; ocupado: boolean; alCambiar: () => void;
  /** Cambia la voz del video (y ofrece decirla de nuevo), como en la sección de voz. */
  usarVoz: (motor: MotorVoz, voz: string, nombre: string) => Promise<void>;
}

function useConsultaPresentador(proyectoId: string, abierto: boolean, opciones: Record<string, unknown> | null, alCambiar: Props["alCambiar"]) {
  const [pedidas, setPedidas] = useState(opciones);
  useEffect(() => {
    const espera = setTimeout(() => setPedidas(opciones), 400);
    return () => clearTimeout(espera);
  }, [opciones]);
  const url = `/api/proyectos/${proyectoId}/presentador${pedidas ? `?opciones=${encodeURIComponent(JSON.stringify(pedidas))}` : ""}`;
  // Como «Animar» y «Rehacer la toma»: cerrado sólo pide mientras hay un presentador en curso.
  const enCurso = (t: { estado: string }) => t.estado === "pendiente" || t.estado === "corriendo";
  const { datos: d, recargar } = useSondeo<Datos>(url, (x) =>
    abierto ? 4000 : x?.trabajos.some((t) => t.estado === "pendiente" || t.estado === "corriendo") ? 10_000 : Infinity);
  // El streamer va por la API del avatar (actuar.ts): su avance se sigue aparte. Cerrado y sin streamer en
  // curso no pregunta; el aviso de trabajos nuevos del proyecto lo despierta (WEB-13).
  const { datos: av, recargar: recargarAv } = useSondeo<{ trabajos: { id: string; tipo: string; estado: string; etapa: string; progreso: number }[] }>(
    `/api/proyectos/${proyectoId}/avatar`,
    (x) => (abierto ? 5000 : x?.trabajos.some((t) => t.tipo === "avatar.streamer" && enCurso(t)) ? 10_000 : Infinity),
    [`trabajos:${proyectoId}`],
  );
  const trabajo = d?.trabajos[0] ?? av?.trabajos.find((t) => t.tipo === "avatar.streamer") ?? null;

  // Al terminar un trabajo, el editor recarga el proyecto (versión nueva).
  const habia = useRef<string | null>(null);
  useEffect(() => {
    if (trabajo) habia.current = trabajo.id;
    else if (habia.current) {
      habia.current = null;
      alCambiar();
    }
  }, [trabajo, alCambiar]);
  return { d, trabajo, recargar, recargarAv };
}

function useAjustes(proyectoId: string, abierto: boolean, alCambiar: Props["alCambiar"]) {
  const [avatar, setAvatar] = useState<string | null>(null);
  const modo: Modo = "burbuja";
  const [ventana, setVentana] = useState<"burbuja" | "streamer">("burbuja");
  const [sEncuadre, setSEncuadre] = useState<"medio" | "completo">("medio");
  const [sLado, setSLado] = useState<"derecha" | "izquierda">("derecha");
  const [sTamano, setSTamano] = useState(0.4);
  const [esquina, setEsquina] = useState<Esquina>("auto");
  const [forma, setForma] = useState<"circulo" | "redondeado">("circulo");
  const [tamano, setTamano] = useState(0.34);
  const [actitud, setActitud] = useState("");
  const [otraActitud, setOtraActitud] = useState("");
  const [calidad, setCalidad] = useState("normal");
  // El avatar elegido; sin elegir, el que ya está en el video o el primero de la biblioteca.
  const [base, setBase] = useState<Datos | null>(null);
  const elegido = avatar ?? (base?.estado.avatar && base.avatares.some((a) => a.id === base.estado.avatar) ? base.estado.avatar : base?.avatares[0]?.id ?? null);

  const opciones = useMemo(() => {
    if (!elegido) return null;
    const o: Record<string, unknown> = { avatar: elegido, modo, marco: { esquina, forma, tamano } };
    const prompt = otraActitud.trim() || actitud;
    if (prompt) o.prompt = prompt;
    if (calidad !== "normal") o.calidad = calidad;
    return o;
  }, [elegido, modo, esquina, forma, tamano, actitud, otraActitud, calidad]);
  const consulta = useConsultaPresentador(proyectoId, abierto, opciones, alCambiar);
  const { d } = consulta;
  if (d && base !== d && !base) {
    setBase(d);
    // Los controles arrancan donde está la burbuja que ya tiene el video.
    const ma = d.marcoActual;
    if (ma) {
      setEsquina(ma.esquina as Esquina);
      if (ma.forma === "circulo" || ma.forma === "redondeado") setForma(ma.forma);
      setTamano(ma.tamano);
    }
  }

  return {
    ...consulta, opciones, elegido, setAvatar, modo, ventana, setVentana,
    sEncuadre, setSEncuadre, sLado, setSLado, sTamano, setSTamano,
    esquina, setEsquina, forma, setForma, tamano, setTamano,
    actitud, setActitud, otraActitud, setOtraActitud, calidad, setCalidad,
  };
}

type Ajustes = ReturnType<typeof useAjustes>;

function ubicacion(ajustes: Ajustes) {
  const { d, ventana, elegido, actitud, otraActitud, calidad, esquina, forma, tamano } = ajustes;
  // Con la burbuja ya generada (mismo avatar y misma forma de hablar), cambiar esquina, tamaño o forma no
  // necesita la tarjeta gráfica: se mueve al instante (PATCH, presentador-ubicar.ts).
  const ma = d?.marcoActual ?? null;
  const puedeMover = Boolean(d && ventana === "burbuja" && d.estado.burbuja && ma && (ma.forma === "circulo" || ma.forma === "redondeado") && elegido === d.estado.avatar && !actitud && !otraActitud.trim() && calidad === "normal");
  const cambioUbicacion = Boolean(puedeMover && ma && (ma.esquina !== esquina || ma.forma !== forma || Math.abs(ma.tamano - tamano) > 1e-6));
  return { puedeMover, cambioUbicacion };
}

function useAcciones(proyectoId: string, ajustes: Ajustes) {
  const { trabajo, recargar, recargarAv, esquina, forma, tamano, opciones, elegido,
    ventana, otraActitud, actitud, sEncuadre, sLado, sTamano } = ajustes;
  const t = useTranslations("paneles.presentador");
  const [streamerOk, setStreamerOk] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [movido, setMovido] = useState<string | null>(null);

  async function cancelar() {
    if (!trabajo || !confirm(t("confirmarCancelar"))) return;
    try {
      await postJson(`/api/trabajos/${trabajo.id}`, { accion: "cancelar" });
      await Promise.all([recargar(), recargarAv()]);
    } catch (e) {
      setError((e as Error).message);
    }
  }

  async function mover() {
    setError(null);
    setMovido(null);
    setEnviando(true);
    try {
      const r = await pedir<{ version: number }>(`/api/proyectos/${proyectoId}/presentador`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ marco: { esquina, forma, tamano } }) });
      setMovido(t("movido", { version: r.version }));
      await recargar();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setEnviando(false);
    }
  }

  async function generar() {
    if (!opciones || !elegido) return;
    setError(null);
    setStreamerOk(null);
    setEnviando(true);
    try {
      if (ventana === "streamer") {
        const prompt = otraActitud.trim() || actitud;
        await postJson(`/api/proyectos/${proyectoId}/avatar`, { accion: "streamer", pedido: { avatar: elegido, encuadre: sEncuadre, lado: sLado, tamano: sTamano, ...(prompt ? { actitud: prompt } : {}) } });
        setStreamerOk(t("streamerOk"));
        await recargarAv();
      } else {
        await postJson(`/api/proyectos/${proyectoId}/presentador`, { opciones });
        await recargar();
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setEnviando(false);
    }
  }

  return { cancelar, mover, generar, movido, streamerOk, enviando, error };
}

function Acciones({ ajustes, acciones, ocupado, d, guarde }: {
  ajustes: Ajustes; acciones: ReturnType<typeof useAcciones>; ocupado: boolean; d: Datos; guarde: ReturnType<typeof useGuardeAntes>;
}) {
  const { trabajo, ventana } = ajustes;
  const { cancelar, mover, generar, movido, enviando, error } = acciones;
  const { puedeMover, cambioUbicacion } = ubicacion(ajustes);
  const t = useTranslations("paneles.presentador");
  const tc = useTranslations("comun");
  const textoEspera = useTextoEspera();
  const motorVivo = useMotorVivo();
  const faltaGuardar = faltanConGuardar(guarde);
  const describe = faltaGuardar.length ? guarde.idFalta : undefined;
  return (
    <>
      {!trabajo && <AvisoTarjeta g={guarde}>{puedeMover ? t("soloOtraVez") : null}</AvisoTarjeta>}
      {error && <Aviso tipo="error">{error}</Aviso>}
      {trabajo ? (
        <div className="space-y-1">
          <p>{trabajo.estado === "pendiente" ? textoEspera(motorVivo) : trabajo.etapa || t("generando")}</p>
          <Barra valor={trabajo.progreso} etiqueta={t("avance")} />
          <p className="text-xs text-tenue">{t("puedesSeguir")}</p>
          <button type="button" className="boton" onClick={() => void cancelar()}>{tc("cancelar")}</button>
        </div>
      ) : puedeMover ? (
        <div className="space-y-2">
          {movido && <Aviso tipo="ok">{movido}</Aviso>}
          <div className="flex flex-wrap gap-2">
            <SelectorModelo tarea="presentador" />
            <button className="boton boton-primario" disabled={ocupado || enviando || !cambioUbicacion} onClick={() => void mover()}>
              {cambioUbicacion ? t("aplicar") : t("yaEsta")}
            </button>
            <button className="boton" disabled={ocupado || enviando || !d.plan || faltaGuardar.length > 0} aria-describedby={describe} onClick={() => void generar()}>{t("generarOtra")}</button>
          </div>
          <LineaFalta id={guarde.idFalta} faltan={faltaGuardar} />
          <p className="text-xs text-tenue">{t("moverAyuda")}</p>
        </div>
      ) : (
        <div className="space-y-1">
          <SelectorModelo tarea="presentador" />
          <button className="boton boton-primario" disabled={ocupado || enviando || (ventana === "burbuja" && !d.plan) || faltaGuardar.length > 0}
            aria-describedby={describe} onClick={() => void generar()}>
            {ventana === "streamer" ? t("ponerRecortado") : d.estado.burbuja ? t("generarOtra") : t("poner")}
          </button>
          <LineaFalta id={guarde.idFalta} faltan={faltaGuardar} />
        </div>
      )}
    </>
  );
}

function Opciones({ ajustes, d, proyectoId, ocupado, usarVoz }: Pick<Props, "proyectoId" | "ocupado" | "usarVoz"> & { ajustes: Ajustes; d: Datos }) {
  const { elegido, setAvatar, modo, ventana, setVentana,
    sEncuadre, setSEncuadre, sLado, setSLado, sTamano, setSTamano,
    esquina, setEsquina, forma, setForma, tamano, setTamano,
    actitud, setActitud, otraActitud, setOtraActitud, calidad, setCalidad } = ajustes;
  const t = useTranslations("paneles.presentador");
  const esquinaAuto = resolverMarco({ esquina, forma, tamano } satisfies Marco, metricas(d.formato, { plataformas: d.plataformas }), d.zonas).esquina;
  return (
    <>
      {(() => {
        const sel = d.avatares.find((a) => a.id === elegido);
        if (!sel) return null;
        if (!sel.voz) return <Aviso tipo="info">{t.rich("sinVoz", { nombre: sel.nombre, a: (c) => <a className="underline" href={enlaceAvatares(proyectoId)}>{c}</a> })}</Aviso>;
        if (mismaVoz(d.vozVideo, sel.voz)) return null;
        const v = sel.voz;
        return (
          <Aviso tipo="alerta">
            <p>{t("otraVoz", { nombre: sel.nombre, voz: v.nombre })}</p>
            <button type="button" className="boton mt-2" disabled={ocupado} onClick={() => void usarVoz(v.motor, v.voz, v.nombre)}>{t("usarVoz", { nombre: sel.nombre })}</button>
          </Aviso>
        );
      })()}
      {d.estado.viejoBurbuja && <Aviso tipo="alerta">{t("viejo")}</Aviso>}
      <fieldset className="space-y-2">
        <legend className="font-medium">{t("paso1")}</legend>
        <div className="flex flex-wrap gap-3">
          {d.avatares.map((a) => (
            <button key={a.id} type="button" aria-pressed={elegido === a.id} onClick={() => setAvatar(a.id)}
              className="opcion-tarjeta w-24 overflow-hidden rounded-lg">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={a.retrato} alt="" className="aspect-[832/1216] w-full object-cover" />
              <span className="block truncate px-1 py-0.5 text-xs">{a.nombre}</span>
            </button>
          ))}
          <a href={enlaceAvatares(proyectoId)} className="flex w-24 items-center justify-center rounded-lg border border-dashed border-borde text-center text-xs text-tenue hover:text-white">{t("otroAvatar")}</a>
        </div>
      </fieldset>

      <fieldset className="space-y-2">
        <legend className="font-medium">{t("paso2")}</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          <button type="button" aria-pressed={ventana === "burbuja"} onClick={() => setVentana("burbuja")} className="opcion-tarjeta p-3">
            <span className="block font-medium">{t("burbuja")}</span>
            <span className="block text-xs text-tenue">{t("burbujaTexto")}</span>
          </button>
          <button type="button" aria-pressed={ventana === "streamer"} onClick={() => setVentana("streamer")} className="opcion-tarjeta p-3">
            <span className="block font-medium">{t("streamer")}</span>
            <span className="block text-xs text-tenue">{t("streamerTexto")}</span>
          </button>
        </div>
        <p className="text-xs text-tenue">{t("enEscenas")}</p>
        {ventana === "burbuja" ? (
        <div className="flex flex-wrap items-start gap-4">
        <Vista formato={d.formato} plataformas={d.plataformas} zonas={d.zonas} modo={modo} marco={{ esquina, forma, tamano } satisfies Marco} retrato={d.avatares.find((a) => a.id === elegido)?.retrato} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap gap-3">
            <label className="space-y-1"><span className="block text-xs text-tenue">{t("esquinaCampo")}</span>
              <select className="campo w-auto" value={esquina} onChange={(ev) => setEsquina(ev.target.value as Esquina)}>
                {ESQUINAS.map((x) => <option key={x.id} value={x.id}>{x.icono} {t(`esquina.${x.id}`)}</option>)}
              </select>
              {esquina === "auto" && (
                <span className="block text-xs text-tenue">
                  {t("queda", { donde: t(`esquina.${esquinaAuto}`).toLowerCase() })}
                </span>
              )}
            </label>
            <label className="space-y-1"><span className="block text-xs text-tenue">{t("forma")}</span>
              <select className="campo w-auto" value={forma} onChange={(ev) => setForma(ev.target.value as "circulo" | "redondeado")}>
                <option value="circulo">{t("circulo")}</option>
                <option value="redondeado">{t("redondeado")}</option>
              </select>
            </label>
            <label className="space-y-1"><span className="block text-xs text-tenue">{t("tamanoCampo")}</span>
              <select className="campo w-auto" value={String(tamano)} onChange={(ev) => setTamano(Number(ev.target.value))}>
                {TAMANOS.map((x) => <option key={x.id} value={String(x.id)}>{t(`tamano.${x.clave}`)}</option>)}
              </select>
            </label>
          </div>
        </div>
        </div>
        ) : (
          <div className="flex flex-wrap gap-3">
            <label className="space-y-1"><span className="block text-xs text-tenue">{t("cuantoSeLe")}</span>
              <select className="campo w-auto" value={sEncuadre} onChange={(ev) => setSEncuadre(ev.target.value as "medio" | "completo")}>
                <option value="medio">{t("medio")}</option>
                <option value="completo">{t("completo")}</option>
              </select>
            </label>
            <label className="space-y-1"><span className="block text-xs text-tenue">{t("lado")}</span>
              <select className="campo w-auto" value={sLado} onChange={(ev) => setSLado(ev.target.value as "derecha" | "izquierda")}>
                <option value="izquierda">{t("ladoIzq")}</option>
                <option value="derecha">{t("ladoDer")}</option>
              </select>
            </label>
            <label className="space-y-1"><span className="block text-xs text-tenue">{t("tamanoCampo")}</span>
              <input type="range" className="block" min={0.25} max={0.6} step={0.05} value={sTamano} onChange={(ev) => setSTamano(Number(ev.target.value))} />
            </label>
          </div>
        )}
      </fieldset>

      <fieldset className="space-y-2">
        <legend className="font-medium">{t("paso3")}</legend>
        <div className="flex flex-wrap gap-2">
          {ACTITUDES.map((x) => (
            <button key={x.id} type="button" aria-pressed={!otraActitud && actitud === x.prompt} onClick={() => { setActitud(x.prompt); setOtraActitud(""); }}
              className="opcion">{t(`actitud.${x.id}`)}</button>
          ))}
        </div>
      </fieldset>

      <details>
        <summary className="cursor-pointer text-tenue">{t("masOpciones")}</summary>
        <div className="mt-2 grid gap-3 sm:grid-cols-2">
          {ventana === "burbuja" && d.calidades.length > 1 && (
            <label className="space-y-1"><span className="block text-xs text-tenue">{t("motorCampo")}</span>
              <select className="campo w-full" value={calidad} onChange={(ev) => setCalidad(ev.target.value)}>
                {[...new Set(d.calidades.map((c) => c.categoria))].map((cat) => (
                  <optgroup key={cat} label={cat}>
                    {d.calidades.filter((c) => c.categoria === cat).map((c) => <option key={c.id} value={c.id}>{t("tiempo", { nombre: c.nombre, x: (c.minutos / 3).toFixed(1).replace(".0", "") })}</option>)}
                  </optgroup>
                ))}
              </select>
            </label>
          )}
          <label className="space-y-1"><span className="block text-xs text-tenue">{t("otraForma")}</span>
            <input className="campo" maxLength={300} value={otraActitud} onChange={(ev) => setOtraActitud(ev.target.value)} placeholder="nods often, friendly smile" />
          </label>
        </div>
      </details>
    </>
  );
}

/**
 * «Presentador»: un avatar de la biblioteca comenta el video en una ventana encima, todo el video: en una
 * burbuja o recortado sin fondo, como un streamer (actuar.ts). Que el avatar salga en las escenas, en lugar
 * de las imágenes, es «Tu avatar en el video» (pedido del dueño, 2026-11-22). Actitud en «Más opciones».
 */
export function PanelPresentador({ proyectoId, ocupado, alCambiar, usarVoz }: Props) {
  const t = useTranslations("paneles.presentador");
  const tc = useTranslations("comun");
  const [abierto, setAbierto] = useState(false);
  const guarde = useGuardeAntes();
  const ajustes = useAjustes(proyectoId, abierto, alCambiar);
  const { d, trabajo, recargar, recargarAv, ventana } = ajustes;
  const acciones = useAcciones(proyectoId, ajustes);
  const { streamerOk } = acciones;
  const resumen = trabajo ? ` · ${trabajo.estado === "pendiente" ? t("enEsperaCorto") : trabajo.etapa || t("generandoCorto")}` : d?.estado.viejoBurbuja ? t("hayQueActualizar") : d?.estado.burbuja ? t("enElVideo") : "";
  return (
    <section className="tarjeta p-4">
      <details open={abierto} onToggle={(ev) => {
        const abre = (ev.target as HTMLDetailsElement).open;
        setAbierto(abre);
        if (abre) void recargar(); // al abrir, datos frescos y vuelve el ritmo de 4 s
        if (abre) void recargarAv();
      }}>
        <summary className="cursor-pointer font-medium">
          {t("titulo")} <span className="text-xs font-normal text-tenue">{t("tituloAyuda", { resumen })}</span>
        </summary>
        {abierto && !d && <p className="mt-2 text-xs text-tenue">{tc("cargando")}</p>}
        {abierto && d && (
          <div className="mt-3 space-y-4 text-sm">
            {!d.wan2gp.listo ? (
              <div className="space-y-2">
                <Aviso tipo="info">{t("faltaWan")}</Aviso>
                <a className="boton boton-primario inline-block" href={ruta("/sistema#wan2gp")}>{t("irSistema")}</a>
              </div>
            ) : d.avatares.length === 0 ? (
              <div className="space-y-2">
                <p>{t("primeroAvatar")}</p>
                <a className="boton boton-primario inline-block" href={enlaceAvatares(proyectoId)}>{t("crearAvatar")}</a>
              </div>
            ) : (
              <>
                <Opciones ajustes={ajustes} d={d} proyectoId={proyectoId} ocupado={ocupado} usarVoz={usarVoz} />
                {d.error && <Aviso tipo="alerta">{d.error}</Aviso>}
                {ventana === "streamer" && <p className="text-xs text-tenue">{t("streamerTarda")}</p>}
                {streamerOk && <Aviso tipo="ok">{streamerOk}</Aviso>}
                {ventana === "burbuja" && d.plan && (
                  <div className="space-y-1 text-xs text-tenue">
                    <p>{t("vaAHablar", { segundos: Math.round(d.plan.segundos), minutos: minutosHablar(d.plan.segundos) })}</p>
                    {d.plan.notas.map((n) => <p key={n}>{n}</p>)}
                    {d.plan.avisos.map((n) => <p key={n} className="text-amber-300">{n}</p>)}
                  </div>
                )}
                <Acciones ajustes={ajustes} acciones={acciones} ocupado={ocupado} d={d} guarde={guarde} />
              </>
            )}
          </div>
        )}
      </details>
    </section>
  );
}
