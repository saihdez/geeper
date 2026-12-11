"use client";
import { SelectorModelo } from "@/components/selector-modelo";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { analizarPrecio, dondeQueda, leerRespuestas, type Respuesta } from "@/lib/anuncios/prelanzamiento/precio";
import { dinero, escenarios, Numeros, type Linea } from "@/lib/anuncios/prelanzamiento/economia";
import type { Prelanzamiento } from "@/lib/anuncios/prelanzamiento/esquema";
import { NOMBRE_LENTE } from "@/lib/anuncios/prelanzamiento/nombres";
import { calcularVeredicto, tasaDeCompra, TITULO_VEREDICTO } from "@/lib/anuncios/prelanzamiento/veredicto";
import { AVISO_DESPERTANDO, Aviso, pedir, postJson } from "../comun";
import type { Ctx } from "./campana";
import { Campo, Seccion } from "./ui";

/** Lo escrito en el formulario: todo como texto, para poder escribir «6,» sin que se borre. */
interface Borrador {
  unidad: string;
  precio: string;
  planPorDia: string;
  capacidadPorDia: string;
  diasPorMes: string;
  variables: { nombre: string; costo: string }[];
  fijos: { nombre: string; costo: string }[];
  arranque: { nombre: string; costo: string }[];
}

const num = (v: string): number | null => {
  const n = Number(v.replace(",", "."));
  return v.trim() === "" || !Number.isFinite(n) ? null : n;
};

const deNumeros = (n: Numeros | null): Borrador => ({
  unidad: n?.unidad ?? "venta",
  precio: n ? String(n.precio) : "",
  planPorDia: n?.planPorDia != null ? String(n.planPorDia) : "",
  capacidadPorDia: n?.capacidadPorDia != null ? String(n.capacidadPorDia) : "",
  diasPorMes: String(n?.diasPorMes ?? 30),
  variables: (n?.variables ?? []).map((l) => ({ nombre: l.nombre, costo: String(l.costo) })),
  fijos: (n?.fijosMensuales ?? []).map((l) => ({ nombre: l.nombre, costo: String(l.costo) })),
  arranque: (n?.arranque ?? []).map((l) => ({ nombre: l.nombre, costo: String(l.costo) })),
});

const lineas = (ls: Borrador["variables"]): Linea[] => ls.filter((l) => l.nombre.trim() || l.costo.trim()).map((l) => ({ nombre: l.nombre.trim() || "Costo", costo: num(l.costo) ?? Number.NaN }));

/** Los números del formulario, o null si todavía falta algo (precio o ventas al día) o hay algo mal escrito. */
function aNumeros(b: Borrador, rampa: Numeros["rampa"]): Numeros | null {
  const r = Numeros.safeParse({
    unidad: b.unidad.trim() || "venta", precio: num(b.precio), variables: lineas(b.variables), fijosMensuales: lineas(b.fijos), arranque: lineas(b.arranque),
    diasPorMes: num(b.diasPorMes) ?? 30, capacidadPorDia: num(b.capacidadPorDia), planPorDia: num(b.planPorDia), rampa,
  });
  return r.success ? r.data : null;
}

function Lineas({ titulo, ayuda, valor, onCambio, ejemplo }: { titulo: string; ayuda: string; valor: Borrador["variables"]; onCambio: (v: Borrador["variables"]) => void; ejemplo: string }) {
  return (
    <div>
      <div className="etiqueta">{titulo}</div>
      <p className="mb-1 text-xs text-tenue">{ayuda}</p>
      <div className="space-y-1.5">
        {valor.map((l, i) => (
          <div key={i} className="flex gap-2">
            <input className="campo !w-auto min-w-0 flex-1" aria-label={`${titulo}: nombre ${i + 1}`} value={l.nombre} maxLength={80} placeholder={ejemplo} onChange={(e) => onCambio(valor.map((x, j) => (j === i ? { ...x, nombre: e.target.value } : x)))} />
            <input className="campo !w-28 shrink-0" inputMode="decimal" aria-label={`${titulo}: costo ${i + 1}`} value={l.costo} placeholder="$" onChange={(e) => onCambio(valor.map((x, j) => (j === i ? { ...x, costo: e.target.value } : x)))} />
            <button type="button" className="boton" aria-label={`Quitar ${l.nombre || "la línea"}`} onClick={() => onCambio(valor.filter((_, j) => j !== i))}>✕</button>
          </div>
        ))}
      </div>
      <button type="button" className="boton mt-2" onClick={() => onCambio([...valor, { nombre: "", costo: "" }])}>+ Agregar</button>
    </div>
  );
}

const COLOR_VEREDICTO = { listo: "border-emerald-700/60 bg-emerald-950/50", "todavia-no": "border-amber-700/60 bg-amber-950/40", falta: "border-borde bg-[#0f131a]" } as const;

export function PestanaPrelanzamiento({ ctx }: { ctx: Ctx }) {
  const id = ctx.id;
  const [guardado, setGuardado] = useState<Prelanzamiento | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [borrador, setBorrador] = useState<Borrador | null>(null);
  const [respuestas, setRespuestas] = useState("");
  const [minCompra, setMinCompra] = useState(0.25);
  const [ocupado, setOcupado] = useState<"junta" | "panel" | null>(null);
  const listo = useRef(false);
  const rampa = guardado?.numeros?.rampa ?? null;

  useEffect(() => {
    let vivo = true;
    pedir<{ prelanzamiento: Prelanzamiento }>(`/api/anuncios/${id}/prelanzamiento`)
      .then((r) => {
        if (!vivo) return;
        setGuardado(r.prelanzamiento);
        setBorrador(deNumeros(r.prelanzamiento.numeros));
        setRespuestas(r.prelanzamiento.respuestasPrecio);
        setMinCompra(r.prelanzamiento.minCompra);
        listo.current = true;
      })
      .catch((e: unknown) => vivo && setError(e instanceof Error ? e.message : String(e)));
    return () => { vivo = false; };
  }, [id]);

  const numeros = useMemo(() => (borrador ? aNumeros(borrador, rampa) : null), [borrador, rampa]);

  // Se guarda solo, un momento después de dejar de escribir.
  useEffect(() => {
    if (!listo.current || !borrador) return;
    const t = setTimeout(() => {
      pedir(`/api/anuncios/${id}/prelanzamiento`, { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ numeros, respuestasPrecio: respuestas, minCompra }) })
        .then(() => setError(null))
        .catch((e: unknown) => setError(e instanceof Error ? e.message : String(e)));
    }, 800);
    return () => clearTimeout(t);
  }, [id, borrador, numeros, respuestas, minCompra]);

  const preguntarIa = useCallback(async (accion: "junta" | "panel") => {
    setOcupado(accion);
    setError(null);
    try {
      const r = await postJson<{ prelanzamiento: Prelanzamiento }>(`/api/anuncios/${id}/prelanzamiento`, { accion });
      setGuardado((g) => (g ? { ...g, [accion]: r.prelanzamiento[accion] } : r.prelanzamiento));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setOcupado(null);
    }
  }, [id]);

  const compradores = useMemo(() => guardado?.panel?.compradores ?? [], [guardado]);
  const resultado = useMemo(() => {
    try { return calcularVeredicto(numeros, compradores, minCompra); } catch { return calcularVeredicto(null, compradores, minCompra); }
  }, [numeros, compradores, minCompra]);
  const que = useMemo(() => (numeros ? escenarios(numeros) : []), [numeros]);

  // Precios: los pegados y los que dieron los compradores simulados.
  const precio = useMemo(() => {
    const pegadas = leerRespuestas(respuestas);
    const delPanel: Respuesta[] = [];
    let descartadas = pegadas.descartadas;
    for (const c of compradores) {
      const p = c.precios;
      if (p && p.muyBarato != null && p.ganga != null && p.caro != null && p.muyCaro != null && p.muyBarato <= p.ganga && p.ganga <= p.caro && p.caro <= p.muyCaro && p.muyBarato > 0) delPanel.push([p.muyBarato, p.ganga, p.caro, p.muyCaro]);
      else descartadas++;
    }
    const filas = [...pegadas.filas, ...delPanel];
    try { return { r: analizarPrecio(filas, descartadas), error: null }; } catch (e) { return { r: null, error: filas.length ? (e as Error).message : null }; }
  }, [respuestas, compradores]);

  if (error && !borrador) return <Aviso tipo="error">{error}</Aviso>;
  if (!borrador) return <p className="text-sm text-tenue">Cargando…</p>;
  const b = ctx.datos.brief;
  const sinIdea = !b.producto.trim() || !b.audiencia.trim();
  const e = resultado.economia;
  const tasa = tasaDeCompra(compradores);
  const set = (p: Partial<Borrador>) => setBorrador({ ...borrador, ...p });
  const ubicado = numeros && precio.r ? dondeQueda(precio.r.puntos, numeros.precio) : null;
  const m = (v: number | null) => (v == null ? "—" : dinero(v, 2));

  return (
    <div className="mx-auto max-w-4xl space-y-4">
      <div className={`rounded-xl border p-4 ${COLOR_VEREDICTO[resultado.veredicto]}`} role="status">
        <p className="text-xs uppercase tracking-wide text-tenue">Antes de gastar en anuncios</p>
        <h2 className="text-xl font-bold">{TITULO_VEREDICTO[resultado.veredicto]}</h2>
        {resultado.chequeos.length > 0 ? (
          <ul className="mt-2 space-y-1 text-sm">
            {resultado.chequeos.map((c, i) => <li key={i}><span aria-hidden>{c.ok ? "✓" : "✕"}</span> <span className="sr-only">{c.ok ? "Pasa:" : "Falla:"}</span>{c.texto}</li>)}
          </ul>
        ) : (
          <p className="mt-1 text-sm text-tenue">Escribe los números de tu negocio aquí abajo (precio, lo que cuesta cada venta y los gastos del mes) y te digo si sale la cuenta antes de pagar anuncios.</p>
        )}
        {resultado.veredicto === "listo" && compradores.length === 0 && <p className="mt-2 text-sm text-amber-300">Los números salen, pero todavía no probaste si la gente compra: arma el panel (abajo) o, mejor, haz una preventa con gente real.</p>}
        <p className="mt-2 text-xs text-tenue">El veredicto sale de los números, no de la IA. La junta y los compradores simulados ayudan a encontrar dudas, pero no son clientes reales: pruébalo con gente de verdad (una preventa o una lista de espera) antes de gastar mucho.</p>
      </div>

      {error && <Aviso tipo="error">{error}</Aviso>}

      <Seccion titulo="1. Los números de tu negocio" descripcion="Lo que escribas aquí es lo único que se usa: nada se inventa. Si algo falta, lo dice.">
        <div className="grid gap-3 sm:grid-cols-4">
          <Campo etiqueta="Qué vendes (uno)" que="Una venta: «taza», «pedido», «cliente al mes»."><input className="campo" value={borrador.unidad} maxLength={40} onChange={(ev) => set({ unidad: ev.target.value })} /></Campo>
          <Campo etiqueta="Precio de venta"><input className="campo" inputMode="decimal" value={borrador.precio} placeholder="$" onChange={(ev) => set({ precio: ev.target.value })} /></Campo>
          <Campo etiqueta="Ventas al día que esperas" que="Cuántas ventas por día cuando ya está andando."><input className="campo" inputMode="decimal" value={borrador.planPorDia} onChange={(ev) => set({ planPorDia: ev.target.value })} /></Campo>
          <Campo etiqueta="Lo máximo que puedes vender al día" ayuda="Opcional."><input className="campo" inputMode="decimal" value={borrador.capacidadPorDia} onChange={(ev) => set({ capacidadPorDia: ev.target.value })} /></Campo>
        </div>
        <Lineas titulo="Lo que cuesta cada venta" ayuda="Materiales, empaque, envío, comisión de la tarjeta… por UNA venta." valor={borrador.variables} onCambio={(v) => set({ variables: v })} ejemplo="Ej.: empaque" />
        <Lineas titulo="Gastos fijos de cada mes" ayuda="Lo que pagas se venda o no: renta, sueldos, programas, anuncios fijos." valor={borrador.fijos} onCambio={(v) => set({ fijos: v })} ejemplo="Ej.: renta" />
        <Lineas titulo="Gastos para arrancar (una sola vez)" ayuda="Equipo, depósito, inventario inicial, diseño." valor={borrador.arranque} onCambio={(v) => set({ arranque: v })} ejemplo="Ej.: equipo" />
        {borrador.precio.trim() !== "" && !numeros && <Aviso tipo="alerta">Falta algo o hay un número mal escrito: revisa el precio, las ventas al día y que cada costo sea un número.</Aviso>}

        {e && (
          <div className="space-y-3 border-t border-borde pt-3">
            <dl className="grid gap-2 text-sm sm:grid-cols-3">
              <div><dt className="text-tenue">Cada venta deja</dt><dd className="text-lg font-semibold">{dinero(e.contribucion, 2)}</dd></div>
              <div><dt className="text-tenue">Para no perder, vende al día</dt><dd className="text-lg font-semibold">{e.equilibrioPorDia === null ? "nunca alcanza" : Math.ceil(e.equilibrioPorDia).toLocaleString("es-MX")}</dd></div>
              <div><dt className="text-tenue">Ganancia por cada venta, con todo</dt><dd className="text-lg font-semibold">{e.margenAlPlan === null ? "—" : `${Math.round(e.margenAlPlan * 100)} %`}</dd></div>
              <div><dt className="text-tenue">Primer año (al operar)</dt><dd className="text-lg font-semibold">{dinero(e.gananciaAnio1)}</dd></div>
              <div><dt className="text-tenue">Dinero que necesitas tener</dt><dd className="text-lg font-semibold">{dinero(e.dineroNecesario)}</dd></div>
              <div><dt className="text-tenue">Recuperas el arranque</dt><dd className="text-lg font-semibold">{e.mesRecuperacion ? `en el mes ${e.mesRecuperacion}` : "no en el primer año"}</dd></div>
            </dl>
            {e.alertas.length > 0 && <Aviso tipo="alerta"><ul className="list-disc pl-4">{e.alertas.map((a, i) => <li key={i}>{a}</li>)}</ul></Aviso>}
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <caption className="mb-1 text-left text-tenue">¿Y si sale peor?</caption>
                <thead className="text-tenue"><tr><th className="py-1 pr-3 font-normal">Caso</th><th className="py-1 pr-3 text-right font-normal">Ganancia por venta</th><th className="py-1 pr-3 text-right font-normal">Para no perder, al día</th><th className="py-1 text-right font-normal">Primer año</th></tr></thead>
                <tbody>
                  {que.map((s) => (
                    <tr key={s.nombre} className="border-t border-borde">
                      <td className="py-1 pr-3">{s.nombre}</td>
                      <td className="py-1 pr-3 text-right tabular-nums">{s.e.margenAlPlan === null ? "—" : `${Math.round(s.e.margenAlPlan * 100)} %`}</td>
                      <td className="py-1 pr-3 text-right tabular-nums">{s.e.equilibrioPorDia === null ? "nunca" : Math.ceil(s.e.equilibrioPorDia).toLocaleString("es-MX")}</td>
                      <td className={`py-1 text-right tabular-nums ${s.e.gananciaAnio1 < 0 ? "text-red-300" : ""}`}>{dinero(s.e.gananciaAnio1)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </Seccion>

      <Seccion titulo="2. Cuánto aceptaría pagar la gente" descripcion="Cuatro precios por persona: tan barato que no confiaría, una ganga, ya es caro y demasiado caro. Pega las respuestas de una encuesta real (una persona por línea) o arma el panel de abajo.">
        <textarea className="campo min-h-24 font-mono text-sm" aria-label="Respuestas de precio" placeholder={"3, 5, 8, 12\n4; 6; 9; 14"} value={respuestas} maxLength={50_000} onChange={(ev) => setRespuestas(ev.target.value)} />
        {precio.error && <p className="text-sm text-tenue">{precio.error}</p>}
        {precio.r && (
          <div className="space-y-1 text-sm">
            <p><strong>Rango que la gente acepta: {m(precio.r.puntos.pmc)} a {m(precio.r.puntos.pme)}.</strong> El de menos resistencia: {m(precio.r.puntos.opp)}. Con {precio.r.n} respuestas{precio.r.descartadas ? ` (${precio.r.descartadas} descartadas por incompletas o desordenadas)` : ""}.</p>
            {ubicado && numeros && <p className={ubicado === "dentro" ? "text-emerald-300" : "text-amber-300"}>Tu precio, {dinero(numeros.precio, 2)}, está {ubicado === "dentro" ? "dentro del rango" : ubicado === "debajo" ? "por debajo del rango (podrías cobrar más)" : "por arriba del rango (puede costarte ventas)"}.</p>}
            <p className="text-xs text-tenue">Úsalo para elegir qué precios probar, no para fijar el precio.</p>
          </div>
        )}
      </Seccion>

      <Seccion titulo="3. La junta" descripcion="Tres miembros leen tu idea, cada uno con un solo punto de vista: la oferta, el mercado y la competencia, y el producto. Califican, dicen qué la mataría y qué preguntarían.">
        <div className="flex flex-wrap items-center gap-3">
          <button className="boton boton-primario" disabled={ocupado !== null || sinIdea} onClick={() => void preguntarIa("junta")}>{ocupado === "junta" ? "La junta está leyendo…" : guardado?.junta ? "Convocarla otra vez" : "Convocar la junta"}</button>
          {ocupado === "junta" && <span className="text-xs text-tenue" role="status">{AVISO_DESPERTANDO}</span>}
          {sinIdea && <span className="text-xs text-tenue">Primero llena «Tu negocio»: qué vendes y para quién.</span>}
        </div>
        {guardado?.junta?.memos.map((memo) => (
          <article key={memo.lente} className="rounded-lg border border-borde bg-[#0f131a] p-3 text-sm">
            <h4 className="flex flex-wrap items-baseline justify-between gap-2 font-semibold"><span>{NOMBRE_LENTE[memo.lente]}</span><span className="text-tenue">{memo.puntaje}/10 · {memo.voto === "si" ? "Sí" : memo.voto === "no" ? "No" : "Sí, si se cumple lo de abajo"}</span></h4>
            {memo.riesgos.length > 0 && <><p className="mt-2 text-tenue">Lo que podría matarlo</p><ul className="list-disc pl-5">{memo.riesgos.map((r, i) => <li key={i}>{r}</li>)}</ul></>}
            {memo.condiciones.length > 0 && <><p className="mt-2 text-tenue">Lo que tendría que cumplirse</p><ul className="list-disc pl-5">{memo.condiciones.map((r, i) => <li key={i}>{r}</li>)}</ul></>}
            {memo.preguntas.length > 0 && <><p className="mt-2 text-tenue">Lo que te preguntaría</p><ul className="list-disc pl-5">{memo.preguntas.map((r, i) => <li key={i}>{r}</li>)}</ul></>}
          </article>
        ))}
      </Seccion>

      <Seccion titulo="4. Compradores simulados" descripcion="Quince compradores inventados, cada uno con otro ingreso y otra duda, ven tu idea y dicen si comprarían y por qué. Sirve para descubrir objeciones y palabras; no predice ventas.">
        <div className="flex flex-wrap items-center gap-3">
          <SelectorModelo tarea="lanzamiento" />
          <button className="boton boton-primario" disabled={ocupado !== null || sinIdea} onClick={() => void preguntarIa("panel")}>{ocupado === "panel" ? "Armando el panel…" : compradores.length ? "Armarlo otra vez" : "Armar el panel"}</button>
          {ocupado === "panel" && <span className="text-xs text-tenue" role="status">{AVISO_DESPERTANDO}</span>}
          <label className="flex items-center gap-2 text-sm text-tenue">Para pasar, compra al menos
            <input className="campo !w-16" inputMode="numeric" aria-label="Porcentaje mínimo de compra" value={Math.round(minCompra * 100)} onChange={(ev) => { const n = Number(ev.target.value); if (Number.isFinite(n)) setMinCompra(Math.min(100, Math.max(0, n)) / 100); }} /> %
          </label>
        </div>
        {tasa !== null && <p className="text-sm"><strong>{compradores.filter((c) => c.decision === "compra").length} de {compradores.length} compran ({Math.round(tasa * 100)} %).</strong></p>}
        {compradores.length > 0 && (
          <ul className="space-y-1.5 text-sm">
            {compradores.map((c, i) => (
              <li key={i} className="rounded-lg border border-borde bg-[#0f131a] p-2">
                <span className={c.decision === "compra" ? "text-emerald-300" : "text-red-300"}>{c.decision === "compra" ? "✓ Compra" : "✕ No compra"}</span> · <span className="text-tenue">{c.perfil}</span>
                <p>«{c.razon}»</p>
              </li>
            ))}
          </ul>
        )}
      </Seccion>
    </div>
  );
}
