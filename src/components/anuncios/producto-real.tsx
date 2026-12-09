"use client";
import { useEffect, useState } from "react";
import { PRODUCTOS_DIMERSO, type Afirmacion } from "@/lib/anuncios/esquema";
import { avisoDeConsulta, fechaCorta } from "@/lib/anuncios/producto-real";
import { Aviso, archivo, haceCuanto, pedir } from "../comun";
import type { Ctx } from "./campana";
import { Seccion } from "./ui";

interface Salida {
  ok: boolean;
  mensaje: string;
}

/** ¿Este equipo está conectado a la consola de Dimerso? (sin conexión no se ofrece nada de esto). */
export function useConsolaConectada(): boolean {
  const [conectada, setConectada] = useState(false);
  useEffect(() => {
    let vivo = true;
    pedir<{ configurada: boolean }>("/api/anuncios/consola")
      .then((e) => vivo && setConectada(e.configurada))
      .catch(() => undefined);
    return () => {
      vivo = false;
    };
  }, []);
  return conectada;
}

function nombreDe(ctx: Ctx): string | null {
  const p = ctx.datos.brief.productoDimerso;
  return p ? PRODUCTOS_DIMERSO[p] : null;
}

/** Ejecuta una acción que responde { ok, mensaje } y guarda el resultado para mostrarlo. */
function useAccion(ctx: Ctx) {
  const [ocupado, setOcupado] = useState(false);
  const [salida, setSalida] = useState<Salida | null>(null);
  async function correr(cuerpo: Record<string, unknown>): Promise<Salida> {
    setOcupado(true);
    setSalida(null);
    let s: Salida;
    try {
      s = (await ctx.accion(cuerpo)) as Salida;
    } catch (e) {
      s = { ok: false, mensaje: e instanceof Error ? e.message : String(e) };
    } finally {
      setOcupado(false);
    }
    setSalida(s);
    return s;
  }
  return { ocupado, salida, correr };
}

/** «Traer lo real de <Producto>», junto a «Enviar a la consola». */
export function TraerLoReal({ ctx }: { ctx: Ctx }) {
  const conectada = useConsolaConectada();
  const { ocupado, salida, correr } = useAccion(ctx);
  const nombre = nombreDe(ctx);
  if (!conectada || !nombre) return null;
  return (
    <span className="flex flex-wrap items-center gap-2 text-xs" role="status" aria-live="polite">
      {salida && <span className={salida.ok ? "text-emerald-300" : "text-amber-300"}>{salida.mensaje}</span>}
      <button type="button" className="boton !px-2 !py-1 text-xs" disabled={ocupado} onClick={() => void correr({ tipo: "traerLoReal" })} title={`Trae de ${nombre} lo que de verdad hace, con sus capturas, para que los anuncios no inventen nada.`}>
        {ocupado ? "Trayendo…" : `Traer lo real de ${nombre}`}
      </button>
    </span>
  );
}

/** Junto a un dato sin aprobar: «Preguntarle a <Producto>» y lo que respondió la última vez. */
export function PreguntarAlProducto({ ctx, afirmacion, conectada }: { ctx: Ctx; afirmacion: Afirmacion; conectada: boolean }) {
  const { ocupado, salida, correr } = useAccion(ctx);
  const nombre = nombreDe(ctx);
  if (!nombre) return null;
  const aviso = avisoDeConsulta(nombre, afirmacion);
  const puede = conectada && !afirmacion.aprobada && afirmacion.texto.trim().length >= 3;
  if (!aviso && !puede && !salida) return null;
  return (
    <div className="mt-2 flex flex-wrap items-center gap-2 text-xs" role="status" aria-live="polite">
      {puede && (
        <button type="button" className="boton !px-2 !py-1 text-xs" disabled={ocupado} onClick={() => void correr({ tipo: "preguntarProducto", afirmacion: afirmacion.id })}>
          {ocupado ? "Preguntando…" : `Preguntarle a ${nombre}`}
        </button>
      )}
      {salida ? (
        <span className={salida.ok ? "text-emerald-300" : "text-amber-300"}>{salida.mensaje}</span>
      ) : (
        aviso && <span className={afirmacion.aprobada ? "text-emerald-300" : "text-amber-300"}>{aviso}</span>
      )}
    </div>
  );
}

/** Lo real del producto en «Tu negocio»: qué es, lo que no hace y sus capturas. */
export function SeccionProductoReal({ ctx }: { ctx: Ctx }) {
  const real = ctx.datos.productoReal;
  const conectada = useConsolaConectada();
  const { ocupado, salida, correr } = useAccion(ctx);
  const nombre = nombreDe(ctx);
  if (!nombre) return null;
  const vigente = real && real.producto === ctx.datos.brief.productoDimerso ? real : null;
  if (!vigente && !conectada) return null;
  const conVideo = ctx.datos.conceptos.filter((c) => c.proyectoId);

  return (
    <Seccion
      titulo={`Lo real de ${nombre}`}
      descripcion={`Lo que ${nombre} confirma que hace, con capturas de sus cuentas de prueba. Los anuncios sólo dicen lo que está aquí o en «Datos que puedes decir».`}
      accion={conectada ? (
        <button className="boton shrink-0" disabled={ocupado} onClick={() => void correr({ tipo: "traerLoReal" })}>
          {ocupado ? "Trayendo…" : vigente ? "Actualizar" : `Traer lo real de ${nombre}`}
        </button>
      ) : undefined}
    >
      {salida && <Aviso tipo={salida.ok ? "ok" : "alerta"}>{salida.mensaje}</Aviso>}
      {!vigente ? (
        <p className="text-sm text-tenue">Todavía no se trajo nada. Al traerlo, cada dato de {nombre} queda aprobado en «Datos que puedes decir».</p>
      ) : (
        <>
          <p className="text-sm">{vigente.resumen}</p>
          <p className="text-xs text-tenue">
            {vigente.hechos} {vigente.hechos === 1 ? "dato" : "datos"} · ficha del {fechaCorta(vigente.generadaEn)} · traída {haceCuanto(vigente.traidaEn)}
          </p>
          {vigente.noHace.length > 0 && (
            <div>
              <h4 className="text-sm font-semibold">Lo que {nombre} no hace (nunca se dice)</h4>
              <ul className="mt-1 list-disc space-y-0.5 pl-5 text-sm text-amber-200">
                {vigente.noHace.map((n) => <li key={n}>{n}</li>)}
              </ul>
            </div>
          )}
          {vigente.capturas.length > 0 && (
            <div>
              <h4 className="text-sm font-semibold">Capturas</h4>
              <ul className="mt-2 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {vigente.capturas.map((c) => (
                  <li key={c.id} className="rounded-lg border border-borde bg-[#0f131a] p-2">
                    {c.ruta ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={archivo(c.ruta)} alt={c.descripcion} width={c.ancho} height={c.alto} className="mx-auto h-auto max-h-80 w-auto max-w-full rounded object-contain" loading="lazy" />
                    ) : (
                      <p className="rounded bg-slate-900 p-3 text-xs text-tenue">No se pudo bajar: toca «Actualizar».</p>
                    )}
                    <p className="mt-2 text-sm font-medium">{c.titulo}</p>
                    <p className="text-xs text-tenue">{c.descripcion}</p>
                    {c.ruta && <UsarEnVideo ctx={ctx} captura={c.id} conVideo={conVideo} />}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </>
      )}
    </Seccion>
  );
}

function UsarEnVideo({ ctx, captura, conVideo }: { ctx: Ctx; captura: string; conVideo: { id: string; nombre: string }[] }) {
  const [concepto, setConcepto] = useState("");
  const { ocupado, salida, correr } = useAccion(ctx);
  if (!conVideo.length) return <p className="mt-2 text-xs text-tenue">Para usarla en un video, primero haz el video de una idea.</p>;
  const elegido = concepto || conVideo[0]!.id;
  return (
    <div className="mt-2 space-y-1">
      <div className="flex flex-wrap items-center gap-2">
        {conVideo.length > 1 && (
          <select className="campo !w-auto text-xs" value={elegido} onChange={(e) => setConcepto(e.target.value)} aria-label="En qué idea usarla">
            {conVideo.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
          </select>
        )}
        <button type="button" className="boton !px-2 !py-1 text-xs" disabled={ocupado} onClick={() => void correr({ tipo: "usarCaptura", captura, concepto: elegido }).then((s) => s.ok && ctx.irA("conceptos", elegido))}>
          {ocupado ? "Un momento…" : "Usar en un video"}
        </button>
      </div>
      {salida && !salida.ok && <p className="text-xs text-amber-300" role="status">{salida.mensaje}</p>}
    </div>
  );
}
