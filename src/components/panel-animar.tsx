"use client";
import { EnlaceWorkflows } from "@/components/enlace-workflows";
import { useEffect, useMemo, useState } from "react";
import { useMessages, useTranslations } from "next-intl";
import { Aviso, AvisoTarjeta, LineaFalta, faltanConGuardar, numero as cifra, useGuardeAntes, useSondeo } from "./comun";
import { NOMBRES, type Camara } from "@/lib/prompt-camara";
import { ruta } from "@/lib/web";

interface ModeloV { id: string; categoria: string; minutos: number; cabe: boolean; ramMinGb: number | null; nombre: string; nota: string; descripcion: string; simple: boolean; maxSegundos: number; necesitaImagen: boolean; licencia: string; estado: string | null }
interface TrabajoV { id: string; estado: string; etapa: string; progreso: number; escena: string | null }
interface PlanV { numero: number; duracionEscena: number; modelo: string; promptBase: string; origenPrompt: "pedido" | "imagen" | "texto"; prompt: string; segundos: number; notas: string[]; avisos: string[]; largo: number; velocidad: number | null }
interface Datos {
  wan2gp: { listo: boolean; falta: string | null; instalando: boolean };
  modeloPorDefecto: string;
  modelos: ModeloV[];
  plan: PlanV | null;
  error: string | null;
  trabajos: TrabajoV[];
}

export interface OpcionesAnimar {
  modelo?: string;
  prompt?: string;
  segundos?: number;
  semilla?: number;
  sinImagen?: boolean;
  camara?: Camara;
  mejorar?: boolean;
}

const MOVS: { id: keyof typeof NOMBRES.movimiento; icono: string }[] = [
  { id: "fijo", icono: "■" },
  { id: "acercar", icono: "⊕" },
  { id: "alejar", icono: "⊖" },
  { id: "paneo-izq", icono: "←" },
  { id: "paneo-der", icono: "→" },
  { id: "orbita", icono: "⟳" },
  { id: "mano", icono: "≈" },
];

/** El nombre de un valor de la cámara en el idioma de la interfaz («camara.<grupo>»); si no hay, el de la lista. */
function useNombreCamara() {
  const nombres = (useMessages() as { camara?: Record<string, Record<string, string> | string> }).camara ?? {};
  return <K extends string>(grupo: string, base: Record<K, string>): Record<K, string> => {
    const g = nombres[grupo];
    return Object.fromEntries((Object.entries(base) as [K, string][]).map(([id, texto]) => [id, (typeof g === "object" && g[id.replace("f/", "f").replace(".", "_")]) || texto])) as Record<K, string>;
  };
}

/** Cada cuánto se consulta /plano: abierto, 3 s; cerrado y animando, 10 s; cerrado y quieto, nunca. */
export const intervaloAnimar = (abierto: boolean, animando: boolean) => (abierto ? 3000 : animando ? 10_000 : Infinity);

/**
 * «Animar esta escena»: convierte la imagen de la escena en un video corto con Wan2GP (en la GPU de este
 * equipo). Lo simple a la vista (movimiento, duración, rápido o calidad); lo demás en «Más opciones».
 */
export function PanelAnimar({ proyectoId, escena, numero, ocupado, animar }: {
  proyectoId: string; escena: string; numero: number; ocupado: boolean;
  animar: (escena: string, opciones: OpcionesAnimar) => Promise<void>;
}) {
  const t = useTranslations("paneles.animar");
  const [abierto, setAbierto] = useState(false);
  // Abierto: cada 3 s. Cerrado: sólo mientras esta escena se anima (para mostrar el avance en el título);
  // si no, una consulta al abrir la página y nada más (la animación sólo se lanza desde aquí).
  const { datos, recargar } = useSondeo<Datos>(`/api/proyectos/${proyectoId}/plano?escena=${encodeURIComponent(escena)}`,
    (d) => intervaloAnimar(abierto, d?.trabajos.some((x) => x.escena === escena) ?? false));
  const trabajo = datos?.trabajos.find((x) => x.escena === escena) ?? null;
  const animarYVer = async (e: string, o: OpcionesAnimar) => {
    await animar(e, o);
    await recargar();
  };
  return (
    <details className="text-sm" open={abierto} onToggle={(ev) => {
      const abre = (ev.target as HTMLDetailsElement).open;
      setAbierto(abre);
      if (abre) void recargar(); // al abrir, datos frescos y vuelve el ritmo de 3 s
    }}>
      <summary className="cursor-pointer text-tenue">
        {t("resumen")} <span className="text-xs">{t("resumenAyuda", { estado: trabajo ? ` · ${trabajo.estado === "pendiente" ? t("enEsperaCorto") : trabajo.etapa || t("animandoCorto")}` : "" })}</span>
      </summary>
      {abierto && <Contenido proyectoId={proyectoId} escena={escena} numero={numero} ocupado={ocupado} animar={animarYVer} trabajo={trabajo} base={datos} />}
    </details>
  );
}

function Contenido({ proyectoId, escena, numero, ocupado, animar, trabajo, base }: {
  proyectoId: string; escena: string; numero: number; ocupado: boolean; trabajo: TrabajoV | null; base: Datos | null;
  animar: (escena: string, opciones: OpcionesAnimar) => Promise<void>;
}) {
  const t = useTranslations("paneles.animar");
  const tc = useTranslations("comun");
  const nombreCamara = useNombreCamara();
  const [modelo, setModelo] = useState<string | null>(null);
  const [mov, setMov] = useState<Camara["movimiento"]>();
  const [segundos, setSegundos] = useState<number | null>(null);
  const [prompt, setPrompt] = useState("");
  const [lente, setLente] = useState<Camara["lente"]>();
  const [plano, setPlano] = useState<Camara["plano"]>();
  const [luz, setLuz] = useState<Camara["luz"]>();
  const [look, setLook] = useState<Camara["look"]>();
  const [focal, setFocal] = useState<Camara["focal"]>();
  const [apertura, setApertura] = useState<Camara["apertura"]>();
  const [camara, setCamara] = useState<Camara["camara"]>();
  const [sinImagen, setSinImagen] = useState(false);
  const [semilla, setSemilla] = useState("");
  const [mejorar, setMejorar] = useState(true);
  const guarde = useGuardeAntes();

  const opciones: OpcionesAnimar = useMemo(() => {
    const cam: Camara = { movimiento: mov, lente, focal, apertura, camara, plano, luz, look };
    const o: OpcionesAnimar = {};
    if (modelo) o.modelo = modelo;
    if (prompt.trim()) o.prompt = prompt.trim();
    if (segundos) o.segundos = segundos;
    if (sinImagen) o.sinImagen = true;
    if (mejorar) o.mejorar = true;
    if (semilla.trim() && /^\d+$/.test(semilla.trim())) o.semilla = Number(semilla.trim());
    if (Object.values(cam).some((v) => v !== undefined)) o.camara = Object.fromEntries(Object.entries(cam).filter(([, v]) => v !== undefined)) as Camara;
    return o;
  }, [modelo, mov, segundos, prompt, lente, focal, apertura, camara, plano, luz, look, sinImagen, semilla, mejorar]);

  // El plan se vuelve a pedir con las opciones elegidas (descripción final, avisos, duración real), sin
  // hacerlo en cada tecla.
  const [pedidas, setPedidas] = useState(opciones);
  useEffect(() => {
    const espera = setTimeout(() => setPedidas(opciones), 400);
    return () => clearTimeout(espera);
  }, [opciones]);
  const { datos: conOpciones } = useSondeo<Datos>(`/api/proyectos/${proyectoId}/plano?escena=${encodeURIComponent(escena)}&opciones=${encodeURIComponent(JSON.stringify(pedidas))}`, 15_000);
  const d = conOpciones ?? base;
  if (!d) return <p className="mt-2 text-xs text-tenue">{tc("cargando")}</p>;

  if (!d.wan2gp.listo) {
    return (
      <div className="mt-3 space-y-2">
        <Aviso tipo="info">
          {d.wan2gp.instalando
            ? t("instalando")
            : t("hayQueInstalar")}
        </Aviso>
        <a className="boton boton-primario inline-block" href={ruta("/sistema#wan2gp")}>{t("irSistema")}</a>
      </div>
    );
  }

  const elegido = d.modelos.find((m) => m.id === (modelo ?? d.modeloPorDefecto))!;
  const plan = d.plan;
  const max = elegido.maxSegundos;
  const valorSeg = segundos ?? Math.min(plan?.largo ?? max, max);

  if (trabajo) {
    const pct = Math.round(trabajo.progreso * 100);
    return (
      <div className="mt-3 space-y-2" aria-live="polite">
        <p>{trabajo.estado === "pendiente" ? t("enEspera") : (trabajo.etapa || t("animando"))}</p>
        <div className="h-2 w-72 max-w-full overflow-hidden rounded bg-white/10" role="progressbar" aria-label={t("animandoEscena", { numero })} aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}>
          <div className="h-full w-full origin-left bg-sky-400 transition-transform duration-300 ease-out motion-reduce:transition-none" style={{ transform: `scaleX(${pct / 100})` }} />
        </div>
        <p className="text-xs text-tenue">{t("puedesSeguir")}</p>
      </div>
    );
  }

  async function lanzar() {
    // Las opciones de este momento, no las de la última consulta (puede faltar la espera de 400 ms).
    await animar(escena, opciones);
  }
  const faltan = faltanConGuardar(guarde);

  const simples = d.modelos.filter((m) => m.simple);

  const modoAnimacion = function () {
    return (
      <fieldset>
        <legend className="etiqueta mb-1">{t("rapidoODetalle")}</legend>
        <div className="grid gap-2 sm:grid-cols-2" role="radiogroup">
          {simples.map((m) => {
            const activo = elegido.id === m.id;
            return (
              <button key={m.id} type="button" role="radio" aria-checked={activo} onClick={() => setModelo(m.id)}
                className={`rounded border p-2 text-left ${activo ? "border-sky-400 bg-sky-400/10" : "border-white/10 hover:border-white/30"}`}>
                <span className="font-medium">{m.nombre}</span>
                <span className="block text-xs text-tenue">{m.descripcion}{m.estado === "sin-pesos" ? t("primeraVez") : ""}</span>
              </button>
            );
          })}
        </div>
      </fieldset>
    );
  };

  const opcionesAvanzadas = function () {
    return (
      <details>
        <summary className="cursor-pointer text-tenue">{t("masOpciones")}</summary>
        <div className="mt-3 space-y-3">
          <label className="etiqueta block">{t("quePasa")}
            <textarea className="campo mt-1" rows={2} maxLength={1500} value={prompt} placeholder={plan?.promptBase ?? ""} onChange={(ev) => setPrompt(ev.target.value)} />
            <span className="text-xs text-tenue">
              {plan?.origenPrompt === "imagen" && !prompt ? t("vacioImagen") : ""}
              {plan?.origenPrompt === "texto" && !prompt ? t("vacioTexto") : ""}
              {mejorar ? t("enEspanol") : t("enIngles")}
            </span>
          </label>
          <label className="flex items-start gap-2">
            <input type="checkbox" className="mt-1" checked={mejorar} onChange={(ev) => setMejorar(ev.target.checked)} />
            <span>{t("mejorar")} <span className="text-tenue">{t("recomendado")}</span>
              <span className="block text-xs text-tenue">{t("mejorarAyuda")}</span>
            </span>
          </label>
          <div className="grid gap-2 sm:grid-cols-2">
            <Selector etiqueta={t("campo.plano")} valor={plano} opciones={nombreCamara("plano", NOMBRES.plano)} cambiar={setPlano} />
            <Selector etiqueta={t("campo.luz")} valor={luz} opciones={nombreCamara("luz", NOMBRES.luz)} cambiar={setLuz} />
            <Selector etiqueta={t("campo.look")} valor={look} opciones={nombreCamara("look", NOMBRES.look)} cambiar={setLook} />
            <Selector etiqueta={t("campo.lente")} valor={lente} opciones={nombreCamara("lente", NOMBRES.lente)} cambiar={setLente} />
            <Selector etiqueta={t("campo.focal")} valor={focal === undefined ? undefined : String(focal)} opciones={nombreCamara("focal", NOMBRES.focal as Record<string, string>)} cambiar={(v) => setFocal(v === undefined ? undefined : (Number(v) as Camara["focal"]))} />
            <Selector etiqueta={t("campo.apertura")} valor={apertura} opciones={nombreCamara("apertura", NOMBRES.apertura)} cambiar={setApertura} />
            <Selector etiqueta={t("campo.camara")} valor={camara} opciones={nombreCamara("camara", NOMBRES.camara)} cambiar={setCamara} />
          </div>
          <fieldset>
            <legend className="etiqueta mb-1">{t("motor")}</legend>
            <div className="space-y-1">
              {/* Ya vienen por categoría y, dentro de cada una, del más rápido al más lento. */}
              {d.modelos.map((m, i) => (
                <div key={m.id}>
                  {d.modelos[i - 1]?.categoria !== m.categoria && <p className="mt-2 text-xs font-medium text-tenue">{m.categoria}</p>}
                  <label className={`flex items-start gap-2 ${m.cabe ? "" : "opacity-60"}`}>
                    <input type="radio" name={`modelo-${escena}`} className="mt-1" disabled={!m.cabe} checked={elegido.id === m.id} onChange={() => setModelo(m.id)} />
                    <span>
                      {m.nombre} <span className="text-xs text-tenue">{t("minutosToma", { minutos: m.minutos, nota: m.nota, licencia: m.licencia, estado: m.estado ? ` · ${t.has(`pesos.${m.estado}` as never) ? t(`pesos.${m.estado}` as never) : m.estado}` : "" })}</span>
                      {!m.cabe && <span className="block text-xs text-amber-300">{t("necesitaMemoria", { gb: m.ramMinGb ?? "" })}</span>}
                    </span>
                  </label>
                </div>
              ))}
            </div>
          </fieldset>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={!sinImagen} disabled={elegido.necesitaImagen} onChange={(ev) => setSinImagen(!ev.target.checked)} />
            {t("partirImagen")} <span className="text-xs text-tenue">{t("partirImagenAyuda")}</span>
          </label>
          <label className="etiqueta block">{t("semilla")} <span className="text-tenue">{t("semillaAyuda")}</span>
            <input className="campo mt-1 w-40" inputMode="numeric" value={semilla} onChange={(ev) => setSemilla(ev.target.value.replace(/\D/g, "").slice(0, 10))} />
          </label>
          {plan && <p className="text-xs text-tenue">{t("seraPedido", { base: mejorar ? t("parteDeEsto") : t("sePedira"), prompt: plan.prompt })}</p>}
        </div>
      </details>
    );
  };

  const botonAnimar = function () {
    return (
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" className="boton boton-primario" disabled={ocupado || !plan || faltan.length > 0} aria-describedby={faltan.length ? guarde.idFalta : undefined}
          onClick={() => void lanzar()}>{t("animar", { numero })}</button>
        <span className="text-xs text-tenue">{t("versionNueva")}</span>
      </div>
    );
  };

  return (
    <div className="mt-3 space-y-4">
      <fieldset>
        <legend className="etiqueta mb-1">{t("comoSeMueve")}</legend>
        <div className="flex flex-wrap gap-1.5" role="radiogroup">
          <button type="button" role="radio" aria-checked={!mov} className="opcion py-1" onClick={() => setMov(undefined)}>{t("decidaIa")}</button>
          {MOVS.map((m) => (
            <button key={m.id} type="button" role="radio" aria-checked={mov === m.id} className="opcion py-1" onClick={() => setMov(m.id)}>
              <span aria-hidden="true" className="mr-1">{m.icono}</span>{nombreCamara("movimiento", NOMBRES.movimiento)[m.id]}
            </button>
          ))}
        </div>
      </fieldset>

      <label className="etiqueta block">
        {t("duracion", { s: cifra(valorSeg, 1) })}{plan ? <span className="text-tenue">{t("duracionAyuda", { largo: cifra(plan.largo, 1), max })}</span> : null}
        <input type="range" className="mt-1 block w-72 max-w-full" min={1} max={max} step={0.5} value={valorSeg} onChange={(ev) => setSegundos(Number(ev.target.value))} />
      </label>

      {modoAnimacion()}

      {opcionesAvanzadas()}

      {d.error && <Aviso tipo="error">{d.error}</Aviso>}
      {plan?.notas.map((a) => <p key={a} className="text-xs text-tenue">{a}</p>)}
      {plan?.avisos.map((a) => <Aviso key={a} tipo="alerta">{a}</Aviso>)}
      <AvisoTarjeta g={guarde}>{t("tarda", { numero })}</AvisoTarjeta>
      {botonAnimar()}
      <LineaFalta id={guarde.idFalta} faltan={faltan} />
      <EnlaceWorkflows categoria="Video" proyecto={proyectoId} escena={escena} />
    </div>
  );
}

function Selector<K extends string>({ etiqueta, valor, opciones, cambiar }: {
  etiqueta: string; valor: K | undefined; opciones: Record<K, string>; cambiar: (v: K | undefined) => void;
}) {
  const tn = useTranslations("paneles.animar");
  return (
    <label className="etiqueta">{etiqueta}
      <select className="campo mt-1 py-1" value={valor ?? ""} onChange={(ev) => cambiar((ev.target.value || undefined) as K | undefined)}>
        <option value="">{tn("sinIndicar")}</option>
        {(Object.entries(opciones) as [K, string][]).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
      </select>
    </label>
  );
}
