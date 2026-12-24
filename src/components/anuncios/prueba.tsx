"use client";
import { useTranslations } from "next-intl";
import { UNIDADES_PRUEBA, VARIABLES_PRUEBA } from "@/lib/anuncios/catalogo";
import { useCatalogoAnuncios, useFraseAnuncios } from "@/i18n/anuncios";
import { MAX_GASTO, type Prueba } from "@/lib/anuncios/esquema";
import { leerPrueba, type Veredicto } from "@/lib/anuncios/lectura";
import { tamanoMuestra } from "@/lib/anuncios/muestra";
import { Aviso, numero as cifra } from "../comun";
import type { Ctx } from "./campana";
import { useQue } from "./textos";
import { Ayuda, Campo, Chip, Seccion, useNombreResultado } from "./ui";
import { Secciones, useAngosta } from "../ventanas";

/** El valor que se guarda es el texto en español; «id» es su clave en los mensajes. */
const METRICAS = [
  { valor: "Clics", id: "clics" },
  { valor: "Compras", id: "compras" },
  { valor: "Mensajes recibidos", id: "mensajes" },
  { valor: "Registros", id: "registros" },
  { valor: "Instalaciones", id: "instalaciones" },
] as const;
const MEJORAS = [
  { v: 10, id: "pequena" },
  { v: 25, id: "mediana" },
  { v: 50, id: "grande" },
] as const;

function numero(v: string): number | null {
  const n = Number(v.replace(",", "."));
  return v.trim() === "" || !Number.isFinite(n) ? null : n;
}

const miles = (n: number) => cifra(n);

const MONEDAS = ["USD", "EUR", "CRC", "MXN", "COP", "CLP", "PEN", "ARS", "GTQ", "DOP"];

/** Lo gastado: vacío = no se sabe; negativo o enorme no se guarda. */
function gasto(v: string): number | null {
  const n = numero(v);
  return n == null || n < 0 ? null : Math.min(n, MAX_GASTO);
}

export function PestanaPrueba({ ctx }: { ctx: Ctx }) {
  const t = useTranslations("anuncios.prueba");
  const QUE = useQue();
  const cat = useCatalogoAnuncios();
  const fr = useFraseAnuncios();
  const p = ctx.datos.prueba;
  const angosta = useAngosta();
  const conceptos = ctx.datos.conceptos;
  const set = <K extends keyof Prueba>(k: K, v: Prueba[K]) => ctx.cambiar((d) => ({ ...d, prueba: { ...d.prueba, [k]: v } }));
  const m = tamanoMuestra({ tasaBase: p.tasaBase, efectoMinimo: p.efectoMinimo, alfa: p.alfa, potencia: p.potencia, tratamientos: p.tratamientos.length || 1, volumenDiario: p.volumenDiario });
  const nombre = (id: string | null) => conceptos.find((c) => c.id === id)?.nombre;
  const noListos = [p.control, ...p.tratamientos]
    .filter((id): id is string => Boolean(id))
    .map((id) => ctx.revision.conceptos.find((r) => r.conceptoId === id))
    .filter((r) => r && (r.resumen.fail > 0 || r.resumen.unknown > 0));

  if (conceptos.length < 2) {
    return (
      <div className="tarjeta mx-auto max-w-xl p-8 text-center">
        <h2 className="text-lg font-semibold">{t("necesitasDos")}</h2>
        <p className="mt-2 text-sm text-tenue">{t("necesitasDosDetalle")}</p>
        <button className="boton boton-primario mt-4" onClick={() => ctx.irA("conceptos")}>{t("irIdeas")}</button>
      </div>
    );
  }

  const lateral = (
      <div className="space-y-4 lg:sticky lg:top-4 lg:self-start">
        <section className="tarjeta p-4" aria-live="polite">
          <h3 className="font-semibold">{t("cuantaGente")}</h3>
          {m.ok ? (
            <div className="mt-3 space-y-3">
              <div>
                <p className="text-3xl font-bold tabular-nums">{miles(m.porVariante)}</p>
                <p className="text-sm text-tenue">{t("personasPorAnuncio", { total: miles(m.total) })}</p>
              </div>
              <p className="text-sm">{m.dias != null ? t.rich("dejala", { dias: Math.max(7, m.dias), minimo: m.dias < 7 ? "si" : "no", b: (c) => <b className="tabular-nums">{c}</b> }) : <span className="text-tenue">{t("dinosPersonas")}</span>}</p>
              <p className="text-xs text-tenue">{t("hoyDebería", { hoy: cifra(m.p1 * 100, 2), meta: cifra(m.p2 * 100, 2) })}</p>
              {m.avisos.filter((a) => !a.startsWith("Menos de una semana")).map((a) => <Aviso key={a} tipo="alerta">{fr(a)}</Aviso>)}
            </div>
          ) : (
            <p className="mt-2 text-sm text-tenue">{t("completaPaso3")}</p>
          )}
        </section>
        <section className="tarjeta p-4">
          <details open={!angosta}>
          <summary className="cursor-pointer font-semibold">{t("justa.titulo")}</summary>
          <ul className="mt-2 space-y-1.5 text-sm text-slate-300">
            {(["r1", "r2", "r3", "r4"] as const).map((r) => <li key={r} className="flex gap-2"><span aria-hidden className="text-acento">•</span>{t(`justa.${r}`)}</li>)}
          </ul>
          {p.control && p.tratamientos.length > 0 && (
            <p className="mt-3 text-sm text-tenue">
              {t.rich("comparas", { base: nombre(p.control) ?? "", otras: p.tratamientos.map((x) => nombre(x)).filter(Boolean).join(", "), variable: cat.variable(p.variable).toLocaleLowerCase(), b: (c) => <b className="text-white">{c}</b> })}
            </p>
          )}
          </details>
        </section>
      </div>
  );

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_22rem]">
      {/* min-w-0: sin esto la tabla de resultados ensancha la columna en el celular. */}
      <div className="min-w-0">
        <Secciones grupo="prueba" etiqueta={t("pasos.etiqueta")} items={[
          { id: "ideas", titulo: t("pasos.ideas"), aviso: noListos.length > 0, contenido: (
        <Seccion titulo={t("p1.titulo")} descripcion={t("p1.descripcion")}>
          <Campo etiqueta={t("ideaBase")}>
            <select className="campo" value={p.control ?? ""} onChange={(e) => {
              const v = e.target.value || null;
              ctx.cambiar((d) => ({ ...d, prueba: { ...d.prueba, control: v, tratamientos: d.prueba.tratamientos.filter((x) => x !== v) } }));
            }}>
              <option value="">{t("elige")}</option>
              {conceptos.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
            </select>
          </Campo>
          <div>
            <span className="etiqueta">{t("ideasCompiten")}</span>
            <div className="flex flex-wrap gap-2">
              {conceptos.filter((c) => c.id !== p.control).map((c) => (
                <Chip key={c.id} activo={p.tratamientos.includes(c.id)} onClick={() => set("tratamientos", p.tratamientos.includes(c.id) ? p.tratamientos.filter((x) => x !== c.id) : [...p.tratamientos, c.id])}>{c.nombre}</Chip>
              ))}
            </div>
            {p.tratamientos.length > 1 && <p className="mt-1 text-xs text-tenue">{t("masDeUna")}</p>}
          </div>
          <Campo etiqueta={t("queCambia")} que={QUE.variable}>
            <select className="campo" value={p.variable} onChange={(e) => set("variable", e.target.value as Prueba["variable"])}>
              {(Object.keys(VARIABLES_PRUEBA) as (keyof typeof VARIABLES_PRUEBA)[]).map((k) => <option key={k} value={k}>{cat.variable(k)}</option>)}
            </select>
          </Campo>
          {noListos.length > 0 && (
            <Aviso tipo="alerta">{t("noListos", { nombres: noListos.map((r) => r!.nombre).join("», «") })}</Aviso>
          )}
        </Seccion>
          ) },
          { id: "gana", titulo: t("pasos.gana"), contenido: (
        <Seccion titulo={t("p2.titulo")}>
          <Campo etiqueta={t("loQueContar")} que={QUE.metrica}>
            <div>
              <div className="mb-2 flex flex-wrap gap-2">
                {METRICAS.map((x) => <Chip key={x.id} activo={p.metrica === x.valor} onClick={() => set("metrica", x.valor)}>{t(`metricas.${x.id}`)}</Chip>)}
              </div>
              <input className="campo" value={p.metrica} maxLength={120} onChange={(e) => set("metrica", e.target.value)} placeholder={t("otraCosa")} aria-label={t("metrica")} />
            </div>
          </Campo>
          <Campo etiqueta={t("noEmpeorar")} que={QUE.guardarrailes}>
            <input className="campo" value={p.guardarrailes} maxLength={400} onChange={(e) => set("guardarrailes", e.target.value)} placeholder={t("noEmpeorarEjemplo")} />
          </Campo>
        </Seccion>
          ) },
          { id: "tiempo", titulo: t("pasos.tiempo"), contenido: (
        <Seccion titulo={t("p3.titulo")} descripcion={t("p3.descripcion")}>
          <div className="grid grid-cols-2 items-end gap-3">
            <Campo etiqueta={t("deCada100")} que={QUE.tasaBase}>
              <input className="campo tabular-nums" inputMode="decimal" defaultValue={p.tasaBase ?? ""} onChange={(e) => set("tasaBase", numero(e.target.value))} placeholder={t("ejemploTasa")} />
            </Campo>
            <Campo etiqueta={t("personasPorDia")} que={QUE.volumen}>
              <input className="campo tabular-nums" inputMode="numeric" defaultValue={p.volumenDiario ?? ""} onChange={(e) => set("volumenDiario", numero(e.target.value))} placeholder={t("ejemploVolumen")} />
            </Campo>
          </div>
          <div>
            <span className="etiqueta">{t("queMejora")} <Ayuda texto={QUE.efecto} de={t("mejoraMinimaCorta")} /></span>
            <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label={t("mejoraMinima")}>
              {MEJORAS.map((x) => (
                <button key={x.v} type="button" role="radio" aria-checked={p.efectoMinimo === x.v} onClick={() => set("efectoMinimo", x.v)}
                  className={`rounded-lg border p-2 text-left text-sm sm:p-3 ${p.efectoMinimo === x.v ? "border-cyan-500 bg-cyan-950/50" : "border-borde bg-fondo hover:border-slate-500"}`}>
                  <span className="block font-medium">{t(`mejoras.${x.id}.titulo`)}</span>
                  <span className="block text-xs text-tenue max-sm:hidden">{t(`mejoras.${x.id}.detalle`)}</span>
                </button>
              ))}
            </div>
          </div>
          <details className="rounded-lg border border-borde p-3">
            <summary className="cursor-pointer text-sm text-tenue hover:text-white">{t("avanzadas")}</summary>
            <div className="mt-3 space-y-3">
              <div className="grid gap-3 sm:grid-cols-2">
                <Campo etiqueta={t("mejoraExacta")} que={QUE.efecto}>
                  <input key={p.efectoMinimo ?? "x"} className="campo tabular-nums" inputMode="decimal" defaultValue={p.efectoMinimo ?? ""} onChange={(e) => set("efectoMinimo", numero(e.target.value))} />
                </Campo>
                <Campo etiqueta={t("comoSeReparte")} que={QUE.unidad}>
                  <select className="campo" value={p.unidad} onChange={(e) => set("unidad", e.target.value as Prueba["unidad"])}>
                    {(Object.keys(UNIDADES_PRUEBA) as (keyof typeof UNIDADES_PRUEBA)[]).map((k) => <option key={k} value={k}>{cat.unidad(k)}</option>)}
                  </select>
                </Campo>
                <Campo etiqueta={t("riesgoFalso")} que={QUE.alfa}>
                  <select className="campo" value={p.alfa} onChange={(e) => set("alfa", Number(e.target.value))}>
                    {[0.01, 0.05, 0.1].map((a) => <option key={a} value={a}>{(a * 100).toFixed(0)} %</option>)}
                  </select>
                </Campo>
                <Campo etiqueta={t("seguridadNotar")} que={QUE.potencia}>
                  <select className="campo" value={p.potencia} onChange={(e) => set("potencia", Number(e.target.value))}>
                    {[0.8, 0.9, 0.95].map((a) => <option key={a} value={a}>{(a * 100).toFixed(0)} %</option>)}
                  </select>
                </Campo>
              </div>
              <Campo etiqueta={t("queDecision")}>
                <input className="campo" value={p.decision} maxLength={400} onChange={(e) => set("decision", e.target.value)} placeholder={t("decisionEjemplo")} />
              </Campo>
              <Campo etiqueta={t("queEsperas")} que={QUE.hipotesis}>
                <input className="campo" value={p.hipotesis} maxLength={400} onChange={(e) => set("hipotesis", e.target.value)} />
              </Campo>
              <Campo etiqueta={t("cuandoTermina")} que={QUE.parada}>
                <input className="campo" value={p.reglaParada} maxLength={400} onChange={(e) => set("reglaParada", e.target.value)} placeholder={t("terminaEjemplo")} />
              </Campo>
            </div>
          </details>
        </Seccion>
          ) },
          angosta && { id: "gente", titulo: t("pasos.gente"), contenido: lateral },
          { id: "resultados", titulo: t("pasos.resultados"), contenido: <Resultados ctx={ctx} planeada={m.ok ? m.porVariante : null} ver={angosta ? "datos" : "todo"} /> },
          // En el teléfono, lo que dicen los números va aparte de donde se escriben.
          angosta && { id: "lectura", titulo: t("pasos.lectura"), contenido: <Resultados ctx={ctx} planeada={m.ok ? m.porVariante : null} ver="lectura" /> },
        ]} />
      </div>

      {!angosta && lateral}
    </div>
  );
}

const COLOR_VEREDICTO: Record<Veredicto, string> = {
  gana: "border-emerald-700 bg-emerald-950/40",
  pierde: "border-red-800 bg-red-950/40",
  "sin-diferencia": "border-borde bg-fondo",
  temprano: "border-amber-700 bg-amber-950/30",
  falta: "border-borde bg-fondo",
  invalido: "border-red-800 bg-red-950/40",
};

function Resultados({ ctx, planeada, ver }: { ctx: Ctx; planeada: number | null; ver: "todo" | "datos" | "lectura" }) {
  const t = useTranslations("anuncios.prueba");
  const fr = useFraseAnuncios();
  const QUE = useQue();
  const nombreResultado = useNombreResultado();
  const p = ctx.datos.prueba;
  const set = <K extends keyof Prueba>(k: K, v: Prueba[K]) => ctx.cambiar((d) => ({ ...d, prueba: { ...d.prueba, [k]: v } }));
  const variantes = [p.control, ...p.tratamientos].filter((x): x is string => Boolean(x));
  const nombres = Object.fromEntries(ctx.datos.conceptos.map((c) => [c.id, c.nombre]));
  const setConteo = (id: string, campo: "unidades" | "conversiones", v: string) =>
    ctx.cambiar((d) => {
      const n = v.trim() === "" ? null : Math.max(0, Math.floor(Number(v.replace(/[.\s]/g, ""))));
      const actual = d.prueba.resultados[id] ?? { unidades: null, conversiones: null };
      return { ...d, prueba: { ...d.prueba, resultados: { ...d.prueba.resultados, [id]: { ...actual, [campo]: Number.isFinite(n) ? n : null } } } };
    });
  if (!p.control || !p.tratamientos.length) {
    return (
      <Seccion titulo={t("p4.titulo")} descripcion={t("p4.descripcionCorta")}>
        <p className="text-sm text-tenue">{t("p4.primeroIdeas")}</p>
      </Seccion>
    );
  }
  const l = leerPrueba({ control: p.control, tratamientos: p.tratamientos, resultados: p.resultados, alfa: p.alfa, planeada, guardarrailes: p.guardarrailesOk, nombres });
  return (
    <Seccion titulo={t("p4.titulo")} descripcion={<span className="max-sm:hidden">{t("p4.descripcion")}</span>}>
      {ver !== "lectura" && <><div className="grid grid-cols-2 items-end gap-3 lg:grid-cols-[1fr_1fr_1.5fr]">
        <Campo etiqueta={t("empezo")}><input type="date" className="campo" value={p.inicio} onChange={(e) => set("inicio", e.target.value)} /></Campo>
        <Campo etiqueta={t("termino")}><input type="date" className="campo" value={p.fin} onChange={(e) => set("fin", e.target.value)} /></Campo>
        <div className="max-lg:col-span-2">
        <Campo etiqueta={t("cuantoGastaste")} que={QUE.gasto}>
          <div className="flex gap-2">
            <input className="campo tabular-nums" inputMode="decimal" defaultValue={p.gasto ?? ""} onChange={(e) => set("gasto", gasto(e.target.value))} placeholder={t("ejemploGasto")} aria-label={t("gasto")} />
            <select className="campo !w-auto" value={p.moneda} onChange={(e) => set("moneda", e.target.value)} aria-label={t("moneda")}>
              {[...new Set([p.moneda, ...MONEDAS])].map((m) => <option key={m}>{m}</option>)}
            </select>
          </div>
        </Campo>
        </div>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[28rem] text-sm">
          <thead>
            <tr className="text-left text-tenue">
              <th className="py-1.5 font-normal">{t("idea")}</th>
              <th className="py-1.5 font-normal">{t("personasVieron")} <Ayuda texto={QUE.resultados} de={t("resultados")} /></th>
              <th className="py-1.5 font-normal">{p.metrica || t("acciones")}</th>
              <th className="py-1.5 text-right font-normal">{t("deCada100Corto")}</th>
            </tr>
          </thead>
          <tbody>
            {variantes.map((id, i) => {
              const r = p.resultados[id];
              const tasa = r?.unidades && r.conversiones != null ? cifra((r.conversiones / r.unidades) * 100, 2) : "—";
              return (
                <tr key={id} className="border-t border-borde">
                  <td className="py-1.5 pr-2">{nombres[id] ?? id} {i === 0 && <span className="text-xs text-tenue">{t("base")}</span>}</td>
                  <td className="py-1.5 pr-2"><input className="campo tabular-nums" inputMode="numeric" defaultValue={r?.unidades ?? ""} onChange={(e) => setConteo(id, "unidades", e.target.value)} aria-label={t("vieronDe", { nombre: nombres[id] ?? id })} /></td>
                  <td className="py-1.5 pr-2"><input className="campo tabular-nums" inputMode="numeric" defaultValue={r?.conversiones ?? ""} onChange={(e) => setConteo(id, "conversiones", e.target.value)} aria-label={t("accionesDe", { metrica: p.metrica || t("acciones"), nombre: nombres[id] ?? id })} /></td>
                  <td className="py-1.5 text-right tabular-nums">{tasa}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      </>}
      {ver !== "datos" && <><div className="flex flex-wrap items-center gap-x-3">
        <span className="etiqueta">{t("seMantuvo", { que: p.guardarrailes || t("loQueNoPodia") })}</span>
        <div className="inline-flex overflow-hidden rounded-lg border border-borde" role="radiogroup" aria-label={t("loQueNoPodia")}>
          {(["pass", "fail", "unknown"] as const).map((o) => (
            <button key={o} type="button" role="radio" aria-checked={p.guardarrailesOk === o} onClick={() => set("guardarrailesOk", o)}
              className={`px-3 py-1.5 text-xs ${p.guardarrailesOk === o ? "bg-cyan-900 text-white" : "bg-fondo text-tenue hover:text-white"}`}>
              {o === "pass" ? t("si") : o === "fail" ? t("noEmpeoro") : nombreResultado("unknown")}
            </button>
          ))}
        </div>
      </div>
      <div className="space-y-2" aria-live="polite">
        <p className="rounded-lg border border-cyan-900 bg-cyan-950/30 p-2 text-sm font-medium lg:p-3">{fr(l.decision)}</p>
        {l.comparaciones.map((c) => <p key={c.tratamiento} className={`rounded-lg border p-2.5 text-sm ${COLOR_VEREDICTO[c.veredicto]}`}>{fr(c.texto)}</p>)}
        {l.avisos.map((a) => <Aviso key={a} tipo="alerta">{fr(a)}</Aviso>)}
        <details className="text-xs text-tenue">
          <summary className="cursor-pointer">{t("comoSeCalcula")}</summary>
          <p className="mt-1">{t("calculo", { alfa: cifra(l.alfaCorregido * 100, 2) })}</p>
        </details>
      </div></>}
    </Seccion>
  );
}
