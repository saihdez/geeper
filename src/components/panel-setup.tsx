"use client";
/**
 * «Personalizar el setup» de «Nuevo»: parte del preset elegido y deja elegir el modelo de cada paso (guion,
 * imágenes, video y la segunda pasada sobre las tomas 3D), la fluidez, la cámara (cámara, lente, focal,
 * apertura, movimiento, luz, look), el desenfoque de movimiento y el acabado (grano, viñeta). La lógica
 * está en setup-video.ts; aquí sólo se elige. Con «Todo en 3D» sólo cuentan los modelos y la segunda pasada.
 */
import { NOMBRES } from "@/lib/prompt-camara";
import { conSegundaPasada, GRANOS, MODELOS_VIDEO, mismoSetup, pasosSetup, SEGUNDAS_PASADAS, type ModeloVideo, type SegundaPasada, type SetupVideo } from "@/lib/setup-video";
import { SelectorModelo } from "./selector-modelo";

type CampoCamara = keyof SetupVideo["camara"];

/** Lo que se muestra de la cámara, en el orden de un rodaje. */
const CAMPOS: { campo: CampoCamara; nombre: string }[] = [
  { campo: "camara", nombre: "Cámara" },
  { campo: "lente", nombre: "Lente" },
  { campo: "focal", nombre: "Focal" },
  { campo: "apertura", nombre: "Apertura" },
  { campo: "movimiento", nombre: "Movimiento" },
  { campo: "plano", nombre: "Plano" },
  { campo: "luz", nombre: "Luz" },
  { campo: "look", nombre: "Color" },
];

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
  const personalizado = !mismoSetup(setup, preset);
  const pasada = conAvatar ? "no" : conSegundaPasada(setup, todo3d);
  // Con la segunda pasada, la toma 3D también termina en un modelo de video: la cámara y el realismo cuentan.
  const anima = !todo3d && (MODELOS_VIDEO[setup.modelo].plano !== null || pasada !== "no");
  const video = !conAvatar; // con avatar, las escenas las hace InfiniteTalk: sólo cuenta el acabado
  const puedePasada = video && (todo3d || MODELOS_VIDEO[setup.modelo].plano === null);
  const cambiar = (c: Partial<SetupVideo>) => alCambiar({ ...setup, ...c });
  const cambiarCamara = (campo: CampoCamara, v: string) =>
    cambiar({ camara: { ...setup.camara, [campo]: v === "" ? undefined : campo === "focal" ? Number(v) : v } });

  return (
    <details className="tarjeta p-3" open={personalizado || undefined}>
      <summary className="cursor-pointer text-sm">
        {todo3d ? "Personalizar el setup (modelos y segunda pasada)" : "Personalizar el setup (modelos de cada paso, cámara, acabado)"}
        <span className="ml-2 text-xs text-tenue">{personalizado ? `«${nombrePreset}», personalizado` : `igual que «${nombrePreset}»`}</span>
      </summary>
      <div className="mt-3 space-y-4 text-sm">
        {conAvatar && <p className="text-xs text-tenue">Con tu avatar de protagonista, cada escena la hace InfiniteTalk: aquí sólo cuenta el acabado (grano y viñeta).</p>}

        <div className="space-y-2">
          <p className="etiqueta">Paso 1 · Guion, imágenes y voz</p>
          <SelectorModelo tarea="guion" etiqueta="Guion:" />
          <SelectorModelo tarea="imagen-video" etiqueta="Imágenes" />
          {conAvatar || !voz ? <p className="text-xs opacity-70">Voz: {conAvatar ? "la de tu avatar" : "la del estilo del canal"}</p> : voz}
        </div>

        {todo3d && <p className="text-xs text-tenue">Paso 2 · Cada escena se arma en 3D: un personaje que habla, gráficos, títulos y fotos con cámara 3D.</p>}
        <fieldset className="space-y-2" disabled={!video} hidden={todo3d}>
          <legend className="etiqueta">Paso 2 · Video: qué modelo anima cada escena</legend>
          <select className="campo" value={setup.modelo} onChange={(e) => cambiar({ modelo: e.target.value as ModeloVideo })} aria-label="Modelo de video">
            {Object.entries(MODELOS_VIDEO).map(([id, m]) => (
              <option key={id} value={id}>{m.nombre}{m.minutos ? ` · ${m.medido ? "" : "~"}${m.minutos} min por escena` : ""}</option>
            ))}
          </select>
          <label className={`flex items-center gap-2 ${MODELOS_VIDEO[setup.modelo].fps === 16 ? "" : "opacity-50"}`}>
            <input type="checkbox" checked={setup.fluidez} disabled={MODELOS_VIDEO[setup.modelo].fps !== 16} onChange={(e) => cambiar({ fluidez: e.target.checked })} />
            Más fluido: RIFE a 32 cuadros por segundo {MODELOS_VIDEO[setup.modelo].fps !== 16 && <span className="text-xs text-tenue">(sólo el I2V 14B, que sale a 16)</span>}
          </label>
        </fieldset>

        <fieldset className="space-y-2" disabled={!puedePasada}>
          <legend className="etiqueta">Paso 3 · Segunda pasada: que otro modelo rehaga la toma 3D para que se vea real</legend>
          <select className="campo" value={puedePasada ? (setup.segundaPasada ?? "no") : "no"} onChange={(e) => cambiar({ segundaPasada: e.target.value as SegundaPasada })} aria-label="Segunda pasada">
            {Object.entries(SEGUNDAS_PASADAS).map(([id, x]) => (
              <option key={id} value={id}>{x.nombre}{x.minutos ? ` · ~${x.minutos} min más por escena` : ""}</option>
            ))}
          </select>
          <p className="text-xs text-tenue">
            {!video ? "Con tu avatar no aplica."
              : !puedePasada ? "Sólo con la cámara 3D: los otros modelos de video ya dan video real desde el principio."
              : todo3d ? "El 3D dirige la cámara y el modelo de video le pone vida. Sólo en las escenas de foto con cámara 3D: los títulos, los gráficos y el personaje se quedan como salen (llevan letras o una boca que sigue a la voz)."
              : "Primero el 3D mueve la cámara sobre la foto y después el modelo de video rehace esa toma siguiéndola: la gente y las cosas se mueven de verdad. Si una escena no sale, se queda con su toma 3D."}
          </p>
        </fieldset>

        <fieldset className="space-y-2" disabled={!video || !anima} hidden={todo3d}>
          <legend className="etiqueta">Cámara {(!anima || !video) && <span className="font-normal text-tenue">(sólo cuando cada escena pasa a video)</span>}</legend>
          <div className="grid gap-2 sm:grid-cols-2">
            {CAMPOS.map(({ campo, nombre }) => (
              <label key={campo} className="block">
                <span className="text-xs text-tenue">{nombre}</span>
                <select className="campo" value={setup.camara[campo] === undefined ? "" : String(setup.camara[campo])} onChange={(e) => cambiarCamara(campo, e.target.value)}>
                  <option value="">Que decida el modelo</option>
                  {Object.entries(NOMBRES[campo] as Record<string, string>).map(([id, texto]) => <option key={id} value={id}>{texto}</option>)}
                </select>
              </label>
            ))}
          </div>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={setup.desenfoqueMovimiento} onChange={(e) => cambiar({ desenfoqueMovimiento: e.target.checked })} />
            Desenfoque de movimiento (obturador de 180°, como una cámara de cine)
          </label>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={setup.realista} onChange={(e) => cambiar({ realista: e.target.checked })} />
            Que parezca filmado (piel con textura, luz imperfecta, nada de aspecto IA)
          </label>
        </fieldset>

        <fieldset className="space-y-2" hidden={todo3d}>
          <legend className="etiqueta">Acabado (en todo el video)</legend>
          <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Grano">
            {Object.entries(GRANOS).map(([id, g]) => (
              <button key={id} type="button" role="radio" aria-checked={setup.grano === id} onClick={() => cambiar({ grano: id as SetupVideo["grano"] })}
                className={`boton ${setup.grano === id ? "boton-primario" : ""}`}>{g.nombre}</button>
            ))}
          </div>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={setup.vineta} onChange={(e) => cambiar({ vineta: e.target.checked })} />
            Viñeta suave (bordes un poco más oscuros)
          </label>
        </fieldset>

        <div className="flex flex-wrap items-center gap-2 border-t border-borde pt-2 text-xs">
          <span className="text-tenue">Queda así:</span>
          {(todo3d ? [{ paso: "Segunda pasada (fotos)", workflow: SEGUNDAS_PASADAS[pasada].nombre }] : pasosSetup(conAvatar ? { ...setup, modelo: "zoom", segundaPasada: "no", desenfoqueMovimiento: false } : setup))
            .filter((x) => !conAvatar || x.paso === "Acabado")
            .map((x) => <span key={x.paso} className="rounded bg-white/5 px-1.5 py-0.5"><span className="text-tenue">{x.paso}:</span> {x.workflow}</span>)}
          {personalizado && <button type="button" className="boton ml-auto" onClick={() => alCambiar(preset)}>Volver a «{nombrePreset}»</button>}
        </div>
      </div>
    </details>
  );
}
