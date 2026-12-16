"use client";
import { EnlaceWorkflows } from "@/components/enlace-workflows";
import { SelectorModelo } from "@/components/selector-modelo";
import Link from "next/link";
import { useState } from "react";
import { Aviso, AvisoTarjeta, Barra, LineaFalta, faltanConGuardar, postJson, useGuardeAntes, useSondeo } from "./comun";
import { textoEspera, useMotorVivo } from "./motor";

interface AvatarV { id: string; nombre: string; retrato: string; estiloNombre: string }
interface MovimientoV { id: number; nombre: string; vista: string }
interface PlanV { ok: boolean; error?: string; notas?: string[]; segundos?: number }
interface Datos {
  wan2gp: { listo: boolean; falta: string | null };
  avatares: AvatarV[];
  movimientos: MovimientoV[];
  limites: { persona: number; camara: number; editar: number };
  planes: { persona: PlanV; camara: PlanV; realista: PlanV; editar: PlanV };
  trabajos: { id: string; estado: string; etapa: string; progreso: number; escena: string | null }[];
}

type Modo = "persona" | "camara" | "realista" | "editar";

const MODOS: readonly (readonly [Modo, string, string])[] = [
  ["persona", "Cambiar la persona", "Pon a uno de tus avatares en lugar de quien sale. Copia sus movimientos, sus gestos y su boca."],
  ["camara", "Mover la cámara", "La misma toma, filmada otra vez con otro movimiento de cámara."],
  ["editar", "Cambiar con palabras", "Escribe qué cambiar («que llueva», «ponle una chaqueta roja»). Se conservan los movimientos, también la boca."],
  ["realista", "Hacerla más real", "Para una toma de la cámara 3D: otro modelo la rehace siguiendo su movimiento, y la gente y las cosas se mueven de verdad."],
];
const FUERZAS = [
  ["suave", "Suave", "Respeta la cámara de la toma y le da vida y textura real."],
  ["fuerte", "Fuerte", "Más movimiento propio; la cámara puede cambiar un poco."],
] as const;

/** Abierto: cada 3 s. Cerrado: sólo mientras la escena tiene un trabajo, para el avance del título. */
export function intervaloRehacer(abierto: boolean, conTrabajo: boolean): number {
  if (abierto) return 3000;
  return conTrabajo ? 10_000 : Infinity;
}

/**
 * «Rehacer la toma» (comfy-openjutsu y comfy-reshoot en Geeper): cambiar a la persona del video por un
 * avatar, volver a filmar la escena con otro movimiento de cámara, o darle una segunda pasada a una toma de
 * la cámara 3D para que se vea real (Wan 2.2 I2V 14B, video a video). Solo aparece en escenas con video.
 */
export function PanelRehacer({ proyectoId, escena, numero, ocupado, miniatura }: { proyectoId: string; escena: string; numero: number; ocupado: boolean; miniatura: string }) {
  const [abierto, setAbierto] = useState(false);
  // Como «Animar» (WEB-10): cerrado y sin trabajo de esta escena no vuelve a pedir; antes, cada 15 s por escena.
  const { datos, recargar } = useSondeo<Datos>(`/api/proyectos/${proyectoId}/rehacer?escena=${encodeURIComponent(escena)}`,
    (d) => intervaloRehacer(abierto, d?.trabajos.some((t) => t.escena === escena) ?? false));
  const [modo, setModo] = useState<Modo | null>(null);
  const [avatar, setAvatar] = useState<string | null>(null);
  const [reiluminar, setReiluminar] = useState(true);
  const [movimiento, setMovimiento] = useState<number | null>(null);
  const [descripcion, setDescripcion] = useState("");
  const [instruccion, setInstruccion] = useState("");
  const [fuerza, setFuerza] = useState<(typeof FUERZAS)[number][0]>("suave");
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [enviado, setEnviado] = useState(false);
  const motorVivo = useMotorVivo();
  const guarde = useGuardeAntes();
  const trabajo = datos?.trabajos.find((t) => t.escena === escena) ?? null;
  const plan = modo ? datos?.planes[modo] : null;
  const listo = modo === "persona" ? !!avatar : modo === "camara" ? movimiento !== null : modo === "editar" ? instruccion.trim().length >= 3 : modo === "realista";
  const falta = modo === "persona" ? "elegir quién aparece" : modo === "editar" ? "escribir qué cambiar" : "elegir cómo se mueve la cámara";
  const faltan = faltanConGuardar(guarde, listo ? [] : [falta]);

  async function rehacer() {
    if (!modo) return;
    setError(null);
    setEnviando(true);
    try {
      const detalle = descripcion.trim() ? { descripcion: descripcion.trim() } : {};
      const pedido =
        modo === "persona" ? { tipo: "persona", avatar, reiluminar }
        : modo === "camara" ? { tipo: "camara", movimiento, ...detalle }
        : modo === "editar" ? { tipo: "editar", instruccion: instruccion.trim() }
        : { tipo: "realista", fuerza, ...detalle };
      await postJson(`/api/proyectos/${proyectoId}/rehacer`, { escena, pedido });
      setEnviado(true);
      await recargar();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setEnviando(false);
    }
  }

  return (
    <details className="text-sm" open={abierto} onToggle={(ev) => {
      const abre = (ev.target as HTMLDetailsElement).open;
      setAbierto(abre);
      if (abre) void recargar(); // al abrir, datos frescos y vuelve el ritmo de 3 s
    }}>
      <summary className="cursor-pointer text-tenue">
        Rehacer la toma con IA <span className="text-xs">(cambiar la persona, la cámara, cambiar con palabras o hacerla más real{trabajo ? ` · ${trabajo.estado === "pendiente" ? "en espera" : trabajo.etapa || "trabajando"}` : ""})</span>
      </summary>
      {abierto && datos && (
        <div className="mt-3 space-y-4 rounded border border-borde p-3">
          {!datos.wan2gp.listo && <Aviso tipo="alerta">Para esto hace falta Wan2GP: instálalo desde <Link className="underline" href="/sistema">Sistema</Link>.</Aviso>}
          {trabajo ? (
            <div className="space-y-1">
              <p className="text-xs">{trabajo.estado === "pendiente" ? textoEspera(motorVivo) : trabajo.etapa || "Trabajando…"}</p>
              <Barra valor={trabajo.progreso} etiqueta={`Avance de la escena ${numero}`} />
              <p className="text-xs text-tenue">Cuando termine, la escena {numero} cambia sola. Si no te gusta, vuelve atrás en el historial.</p>
            </div>
          ) : (
            <>
              <fieldset className="space-y-2">
                <legend className="font-medium">1. ¿Qué quieres cambiar?</legend>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {MODOS.map(([id, titulo, texto]) => (
                    <button key={id} type="button" aria-pressed={modo === id} onClick={() => { setModo(id); setEnviado(false); setError(null); }}
                      className={`rounded border p-3 text-left ${modo === id ? "border-acento bg-acento/10" : "border-borde hover:border-acento/60"}`}>
                      <span className="block font-medium">{titulo}</span>
                      <span className="block text-xs text-tenue">{texto}</span>
                    </button>
                  ))}
                </div>
              </fieldset>

              {plan && !plan.ok && <Aviso tipo="info">{plan.error}</Aviso>}

              {modo === "persona" && plan?.ok && (
                <fieldset className="space-y-2">
                  <legend className="font-medium">2. ¿Quién aparece en su lugar?</legend>
                  {datos.avatares.length === 0 ? (
                    <p className="text-xs">Todavía no tienes avatares. <Link className="text-acento underline" href="/avatares">Crea uno</Link> y vuelve aquí.</p>
                  ) : (
                    <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
                      {datos.avatares.map((a) => (
                        <button key={a.id} type="button" aria-pressed={avatar === a.id} onClick={() => setAvatar(a.id)}
                          className={`overflow-hidden rounded border text-left ${avatar === a.id ? "border-acento ring-2 ring-acento" : "border-borde"}`}>
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={a.retrato} alt="" className="aspect-[2/3] w-full object-cover" />
                          <span className="block truncate px-1 py-0.5 text-xs">{a.nombre}</span>
                        </button>
                      ))}
                    </div>
                  )}
                  <label className="flex items-start gap-2 text-xs">
                    <input type="checkbox" className="mt-0.5" checked={reiluminar} onChange={(e) => setReiluminar(e.target.checked)} />
                    <span>Igualar la luz de la escena (recomendado: así el avatar no parece pegado)</span>
                  </label>
                </fieldset>
              )}

              {modo === "camara" && plan?.ok && (
                <fieldset className="space-y-2">
                  <legend className="font-medium">2. ¿Cómo se mueve la cámara? <span className="text-xs font-normal text-tenue">(cada cuadro muestra el movimiento)</span></legend>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                    {datos.movimientos.map((m) => (
                      <button key={m.id} type="button" aria-pressed={movimiento === m.id} onClick={() => setMovimiento(m.id)}
                        className={`overflow-hidden rounded border text-left ${movimiento === m.id ? "border-acento ring-2 ring-acento" : "border-borde"}`}>
                        <span className="block aspect-video overflow-hidden bg-black">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={miniatura} alt="" className="vista-camara h-full w-full object-cover" style={{ animationName: `cam-${m.vista}` }} />
                        </span>
                        <span className="block px-1 py-0.5 text-xs">{m.nombre}</span>
                      </button>
                    ))}
                  </div>
                  <details className="text-xs">
                    <summary className="cursor-pointer text-tenue">Más opciones</summary>
                    <label className="mt-2 block space-y-1">
                      <span>Qué se ve en la toma (opcional; en inglés sale mejor)</span>
                      <textarea className="campo min-h-16" maxLength={600} value={descripcion} onChange={(e) => setDescripcion(e.target.value)} placeholder="A lighthouse on a cliff at sunset, waves crashing" />
                    </label>
                  </details>
                </fieldset>
              )}

              {modo === "editar" && plan?.ok && (
                <fieldset className="space-y-2">
                  <legend className="font-medium">2. ¿Qué quieres cambiar?</legend>
                  <label className="block space-y-1 text-xs">
                    <span>Escríbelo como se lo pedirías a una persona</span>
                    <textarea className="campo min-h-16" maxLength={600} value={instruccion} onChange={(e) => setInstruccion(e.target.value)} placeholder="Que sea de noche y llueva; lo demás igual" />
                  </label>
                </fieldset>
              )}

              {modo === "realista" && plan?.ok && (
                <fieldset className="space-y-2">
                  <legend className="font-medium">2. ¿Cuánto puede cambiar?</legend>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2" role="radiogroup" aria-label="¿Cuánto puede cambiar?">
                    {FUERZAS.map(([id, titulo, texto]) => (
                      <button key={id} type="button" role="radio" aria-checked={fuerza === id} onClick={() => setFuerza(id)}
                        className={`rounded border p-3 text-left ${fuerza === id ? "border-acento bg-acento/10" : "border-borde hover:border-acento/60"}`}>
                        <span className="block font-medium">{titulo}</span>
                        <span className="block text-xs text-tenue">{texto}</span>
                      </button>
                    ))}
                  </div>
                  <details className="text-xs">
                    <summary className="cursor-pointer text-tenue">Más opciones</summary>
                    <label className="mt-2 block space-y-1">
                      <span>Qué pasa en la toma (opcional; en inglés sale mejor)</span>
                      <textarea className="campo min-h-16" maxLength={600} value={descripcion} onChange={(e) => setDescripcion(e.target.value)} placeholder="A woman walks through a market, people passing by, handheld camera" />
                    </label>
                  </details>
                </fieldset>
              )}

              {plan?.ok && (
                <>
                  {plan.notas?.map((n) => <p key={n} className="text-xs text-tenue">{n}</p>)}
                  {!enviado && (
                    <AvisoTarjeta g={guarde}>
                      Tarda varios minutos{modo === "persona" ? " (más cuanto más larga sea la escena)" : ""}. {modo === "realista" ? "Usa el mismo modelo que «Máxima calidad»." : modo === "editar" ? "Sale en alta definición. La primera vez baja el modelo (unos 11 GB)." : `La primera vez baja el modelo (${modo === "persona" ? "unos 23 GB" : "unos 3 GB"}).`}
                    </AvisoTarjeta>
                  )}
                  {error && <Aviso tipo="error">{error}</Aviso>}
                  {enviado ? (
                    <Aviso tipo="ok">Listo: está en camino. Lo ves avanzar aquí mismo.</Aviso>
                  ) : (
                    <div className="space-y-1">
                      <SelectorModelo tarea={modo === "realista" ? "segunda-pasada" : modo === "editar" ? "editar-palabras" : modo === "persona" ? "persona" : "camara"} />
                      <button type="button" className="boton boton-primario" disabled={faltan.length > 0 || enviando || ocupado || !datos.wan2gp.listo}
                        aria-describedby={faltan.length ? guarde.idFalta : undefined} onClick={() => void rehacer()}>
                        {enviando ? "Enviando…" : `3. Rehacer la escena ${numero}`}
                      </button>
                      <LineaFalta id={guarde.idFalta} faltan={faltan} />
                    </div>
                  )}
                </>
              )}
            </>
          )}
          <EnlaceWorkflows categoria="Herramientas de video" proyecto={proyectoId} escena={escena} className="mt-3" />
        </div>
      )}
    </details>
  );
}
