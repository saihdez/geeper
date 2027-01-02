"use client";
import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import type { Afirmacion } from "@/lib/anuncios/esquema";
import { nombreDeProducto } from "@/lib/productos";
import { avisoDeConsulta, fechaCorta } from "@/lib/anuncios/producto-real";
import { Aviso, archivo, haceCuanto, pedir } from "../comun";
import type { Ctx } from "./campana";
import { usePaginado } from "../ventanas";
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
  if (!p) return null;
  // La marca de una campaña de producto es el nombre del producto (el de su repo).
  return ctx.datos.brief.marca.trim() || nombreDeProducto(p);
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
  const t = useTranslations("anuncios.real");
  const conectada = useConsolaConectada();
  const { ocupado, salida, correr } = useAccion(ctx);
  const nombre = nombreDe(ctx);
  if (!conectada || !nombre) return null;
  return (
    <span className="flex flex-wrap items-center gap-2 text-xs" role="status" aria-live="polite">
      {salida && <span className={salida.ok ? "text-emerald-300" : "text-amber-300"}>{salida.mensaje}</span>}
      <button type="button" className="boton !px-2 !py-1 text-xs" disabled={ocupado} onClick={() => void correr({ tipo: "traerLoReal" })} title={t("traerTitulo", { nombre })}>
        {ocupado ? t("trayendo") : t("traer", { nombre })}
      </button>
    </span>
  );
}

/** Junto a un dato sin aprobar: «Preguntarle a <Producto>» y lo que respondió la última vez. */
export function PreguntarAlProducto({ ctx, afirmacion, conectada }: { ctx: Ctx; afirmacion: Afirmacion; conectada: boolean }) {
  const t = useTranslations("anuncios.real");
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
          {ocupado ? t("preguntando") : t("preguntarle", { nombre })}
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
  const t = useTranslations("anuncios.real");
  const real = ctx.datos.productoReal;
  const conectada = useConsolaConectada();
  const { ocupado, salida, correr } = useAccion(ctx);
  const nombre = nombreDe(ctx);
  const vigente = real && real.producto === ctx.datos.brief.productoDimerso ? real : null;
  const capturas = usePaginado(vigente?.capturas ?? [], [4, 2]);
  if (!nombre) return null;
  if (!vigente && !conectada) return null;
  const conVideo = ctx.datos.conceptos.filter((c) => c.proyectoId);

  return (
    <Seccion
      titulo={t("lo.titulo", { nombre })}
      descripcion={t("lo.descripcion", { nombre })}
      accion={conectada ? (
        <button className="boton shrink-0" disabled={ocupado} onClick={() => void correr({ tipo: "traerLoReal" })}>
          {ocupado ? t("trayendo") : vigente ? t("lo.actualizar") : t("traer", { nombre })}
        </button>
      ) : undefined}
    >
      {salida && <Aviso tipo={salida.ok ? "ok" : "alerta"}>{salida.mensaje}</Aviso>}
      {!vigente ? (
        <p className="text-sm text-tenue">{t("lo.nada", { nombre })}</p>
      ) : (
        <>
          <p className="text-sm">{vigente.resumen}</p>
          <p className="text-xs text-tenue">
            {t("lo.resumen", { n: vigente.hechos, ficha: fechaCorta(vigente.generadaEn), traida: haceCuanto(vigente.traidaEn) })}
          </p>
          {vigente.noHace.length > 0 && (
            <div>
              <h4 className="text-sm font-semibold">{t("lo.noHace", { nombre })}</h4>
              <ul className="mt-1 list-disc space-y-0.5 pl-5 text-sm text-amber-200">
                {vigente.noHace.map((n) => <li key={n}>{n}</li>)}
              </ul>
            </div>
          )}
          {vigente.capturas.length > 0 && (
            <div>
              <h4 className="text-sm font-semibold">{t("lo.capturas")}</h4>
              <ul className="mt-2 rejilla-tarjetas gap-3 max-sm:!grid-cols-2">
                {capturas.pagina.map((c) => (
                  <li key={c.id} className="rounded-lg border border-borde bg-fondo p-2">
                    {c.ruta ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={archivo(c.ruta)} alt={c.descripcion} width={c.ancho} height={c.alto} className="mx-auto h-auto max-h-32 w-auto lg:max-h-48 max-w-full rounded object-contain" loading="lazy" />
                    ) : (
                      <p className="rounded bg-slate-900 p-3 text-xs text-tenue">{t("lo.noBajo")}</p>
                    )}
                    <p className="mt-2 text-sm font-medium">{c.titulo}</p>
                    <p className="text-xs text-tenue">{c.descripcion}</p>
                    {c.ruta && <UsarEnVideo ctx={ctx} captura={c.id} conVideo={conVideo} />}
                  </li>
                ))}
              </ul>
              {capturas.botones}
            </div>
          )}
        </>
      )}
    </Seccion>
  );
}

function UsarEnVideo({ ctx, captura, conVideo }: { ctx: Ctx; captura: string; conVideo: { id: string; nombre: string }[] }) {
  const t = useTranslations("anuncios.real");
  const [concepto, setConcepto] = useState("");
  const { ocupado, salida, correr } = useAccion(ctx);
  if (!conVideo.length) return <p className="mt-2 text-xs text-tenue">{t("usar.primeroVideo")}</p>;
  const elegido = concepto || conVideo[0]!.id;
  return (
    <div className="mt-2 space-y-1">
      <div className="flex flex-wrap items-center gap-2">
        {conVideo.length > 1 && (
          <select className="campo !w-auto text-xs" value={elegido} onChange={(e) => setConcepto(e.target.value)} aria-label={t("usar.enQueIdea")}>
            {conVideo.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
          </select>
        )}
        <button type="button" className="boton !px-2 !py-1 text-xs" disabled={ocupado} onClick={() => void correr({ tipo: "usarCaptura", captura, concepto: elegido }).then((s) => s.ok && ctx.irA("conceptos", elegido))}>
          {ocupado ? t("usar.momento") : t("usar.usar")}
        </button>
      </div>
      {salida && !salida.ok && <p className="text-xs text-amber-300" role="status">{salida.mensaje}</p>}
    </div>
  );
}
