"use client";
/**
 * «Personalizar el setup» de «Nuevo»: parte del preset elegido y deja elegir el modelo de cada paso (guion,
 * imágenes, video y la segunda pasada sobre las tomas 3D), la fluidez, la cámara (cámara, lente, focal,
 * apertura, movimiento, luz, look), el desenfoque de movimiento y el acabado (grano, viñeta). La lógica
 * está en setup-video.ts; aquí sólo se elige. Con «Todo en 3D» sólo cuentan los modelos y la segunda pasada.
 */
import { useMessages, useTranslations } from "next-intl";
import { useFrase } from "@/i18n/textos";
import { NOMBRES } from "@/lib/prompt-camara";
import { conSegundaPasada, GRANOS, MODELOS_VIDEO, mismoSetup, pasosSetup, SEGUNDAS_PASADAS, type ModeloVideo, type SegundaPasada, type SetupVideo } from "@/lib/setup-video";
import { SelectorModelo } from "./selector-modelo";

type CampoCamara = keyof SetupVideo["camara"];

/** Lo que se muestra de la cámara, en el orden de un rodaje. Los nombres están en «camara.campos». */
const CAMPOS: CampoCamara[] = ["camara", "lente", "focal", "apertura", "movimiento", "plano", "luz", "look"];

/** La clave de un valor en los mensajes: next-intl usa el punto para separar niveles (f/1.4 → f1_4). */
const claveValor = (id: string) => id.replace("f/", "f").replace(".", "_");

export function PanelSetup({ setup, preset, nombrePreset, conAvatar, todo3d = false, alCambiar, voz }: {
  setup: SetupVideo;
  preset: SetupVideo;
  nombrePreset: string;
  conAvatar: boolean;
  /** «Todo en 3D»: las escenas las arma Blender; del setup sólo cuenta la segunda pasada. */
  todo3d?: boolean;
  alCambiar: (s: SetupVideo) => void;
  /** El selector de la voz del video (lo maneja «Nuevo»). */
  voz?: React.ReactNode;
}) {
  const t = useTranslations("panelSetup");
  const tc = useTranslations("camara");
  const frase = useFrase();
  const nombres = (useMessages() as { camara?: Record<string, Record<string, string> | string> }).camara ?? {};
  /** El nombre de un valor de la cámara, el grano o la segunda pasada en el idioma de la interfaz. */
  const nombreDe = (grupo: string, id: string, base: string) => {
    const g = nombres[grupo];
    return (typeof g === "object" && g[claveValor(id)]) || base;
  };
  const nombreModelo = (id: ModeloVideo) => (id === "zoom" ? tc("modeloZoom") : MODELOS_VIDEO[id].nombre);
  const personalizado = !mismoSetup(setup, preset);
  const pasada = conAvatar ? "no" : conSegundaPasada(setup, todo3d);
  // Con la segunda pasada, la toma 3D también termina en un modelo de video: la cámara y el realismo cuentan.
  const anima = !todo3d && (MODELOS_VIDEO[setup.modelo].plano !== null || pasada !== "no");
  const video = !conAvatar; // con avatar, las escenas las hace InfiniteTalk: sólo cuenta el acabado
  const puedePasada = video && (todo3d || MODELOS_VIDEO[setup.modelo].plano === null);
  const cambiar = (c: Partial<SetupVideo>) => alCambiar({ ...setup, ...c });
  const cambiarCamara = (campo: CampoCamara, v: string) =>
    cambiar({ camara: { ...setup.camara, [campo]: v === "" ? undefined : campo === "focal" ? Number(v) : v } });

  function seleccionAvatar() {
    return (
      <div className="space-y-2">
        <p className="etiqueta">{t("paso1")}</p>
        <SelectorModelo tarea="guion" etiqueta={t("guion")} />
        <SelectorModelo tarea="imagen-video" etiqueta={t("imagenes")} />
        {conAvatar || !voz ? <p className="text-xs opacity-70">{conAvatar ? t("vozAvatar") : t("vozEstilo")}</p> : voz}
      </div>
    );
  }

  function opcionesVideo() {
    return (
      <fieldset className="space-y-2" disabled={!video} hidden={todo3d}>
        <legend className="etiqueta">{t("paso2")}</legend>
        <select className="campo" value={setup.modelo} onChange={(e) => cambiar({ modelo: e.target.value as ModeloVideo })} aria-label={t("modeloVideo")}>
          {Object.entries(MODELOS_VIDEO).map(([id, m]) => (
            <option key={id} value={id}>{nombreModelo(id as ModeloVideo)}{m.minutos ? ` · ${t("porEscena", { medido: m.medido ? "si" : "no", n: m.minutos })}` : ""}</option>
          ))}
        </select>
        <label className={`flex items-center gap-2 ${MODELOS_VIDEO[setup.modelo].fps === 16 ? "" : "opacity-50"}`}>
          <input type="checkbox" checked={setup.fluidez} disabled={MODELOS_VIDEO[setup.modelo].fps !== 16} onChange={(e) => cambiar({ fluidez: e.target.checked })} />
          {t("fluido")} {MODELOS_VIDEO[setup.modelo].fps !== 16 && <span className="text-xs text-tenue">{t("soloI2v")}</span>}
        </label>
      </fieldset>
    );
  }

  function segundaPasada() {
    return (
      <fieldset className="space-y-2" disabled={!puedePasada}>
        <legend className="etiqueta">{t("paso3")}</legend>
        <select className="campo" value={puedePasada ? (setup.segundaPasada ?? "no") : "no"} onChange={(e) => cambiar({ segundaPasada: e.target.value as SegundaPasada })} aria-label={t("segundaPasada")}>
          {Object.entries(SEGUNDAS_PASADAS).map(([id, x]) => (
            <option key={id} value={id}>{nombreDe("segundaPasada", id, x.nombre)}{x.minutos ? ` · ${t("masPorEscena", { n: x.minutos })}` : ""}</option>
          ))}
        </select>
        <p className="text-xs text-tenue">
          {!video ? t("noAplica") : !puedePasada ? t("solo3d") : todo3d ? t("pasada3d") : t("pasadaFoto")}
        </p>
      </fieldset>
    );
  }

  function opcionesCamara() {
    return (
      <fieldset className="space-y-2" disabled={!video || !anima} hidden={todo3d}>
        <legend className="etiqueta">{t("camara")} {(!anima || !video) && <span className="font-normal text-tenue">{t("soloVideo")}</span>}</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {CAMPOS.map((campo) => (
            <label key={campo} className="block">
              <span className="text-xs text-tenue">{tc(`campos.${campo}`)}</span>
              <select className="campo" value={setup.camara[campo] === undefined ? "" : String(setup.camara[campo])} onChange={(e) => cambiarCamara(campo, e.target.value)}>
                <option value="">{t("decideModelo")}</option>
                {Object.entries(NOMBRES[campo] as Record<string, string>).map(([id, texto]) => <option key={id} value={id}>{nombreDe(campo, id, texto)}</option>)}
              </select>
            </label>
          ))}
        </div>
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={setup.desenfoqueMovimiento} onChange={(e) => cambiar({ desenfoqueMovimiento: e.target.checked })} />
          {t("desenfoque")}
        </label>
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={setup.realista} onChange={(e) => cambiar({ realista: e.target.checked })} />
          {t("filmado")}
        </label>
      </fieldset>
    );
  }

  return (
    <details className="tarjeta p-3" open={personalizado || undefined}>
      <summary className="cursor-pointer text-sm">
        {todo3d ? t("resumen3d") : t("resumen")}
        <span className="ml-2 text-xs text-tenue">{personalizado ? t("personalizado", { nombre: nombrePreset }) : t("igual", { nombre: nombrePreset })}</span>
      </summary>
      <div className="mt-3 space-y-4 text-sm">
        {conAvatar && <p className="text-xs text-tenue">{t("conAvatar")}</p>}

        {seleccionAvatar()}

        {todo3d && <p className="text-xs text-tenue">{t("paso2_3d")}</p>}
        {opcionesVideo()}

        {segundaPasada()}

        {opcionesCamara()}

        <fieldset className="space-y-2" hidden={todo3d}>
          <legend className="etiqueta">{t("acabado")}</legend>
          <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={t("grano")}>
            {Object.entries(GRANOS).map(([id, g]) => (
              <button key={id} type="button" role="radio" aria-checked={setup.grano === id} onClick={() => cambiar({ grano: id as SetupVideo["grano"] })}
                className={`boton ${setup.grano === id ? "boton-primario" : ""}`}>{nombreDe("grano", id, g.nombre)}</button>
            ))}
          </div>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={setup.vineta} onChange={(e) => cambiar({ vineta: e.target.checked })} />
            {t("vineta")}
          </label>
        </fieldset>

        <div className="flex flex-wrap items-center gap-2 border-t border-borde pt-2 text-xs">
          <span className="text-tenue">{t("quedaAsi")}</span>
          {(todo3d ? [{ paso: "Segunda pasada (fotos)", workflow: nombreDe("segundaPasada", pasada, SEGUNDAS_PASADAS[pasada].nombre) }] : pasosSetup(conAvatar ? { ...setup, modelo: "zoom", segundaPasada: "no", desenfoqueMovimiento: false } : setup))
            .filter((x) => !conAvatar || x.paso === "Acabado")
            .map((x) => <span key={x.paso} className="rounded bg-white/5 px-1.5 py-0.5"><span className="text-tenue">{frase(x.paso)}:</span> {frase(x.workflow)}</span>)}
          {personalizado && <button type="button" className="boton ml-auto" onClick={() => alCambiar(preset)}>{t("volverA", { nombre: nombrePreset })}</button>}
        </div>
      </div>
    </details>
  );
}
