"use client";
import { SelectorModelo } from "@/components/selector-modelo";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { analizarPrecio, dondeQueda, leerRespuestas, type Respuesta } from "@/lib/anuncios/prelanzamiento/precio";
import { dinero, escenarios, Numeros, type Linea } from "@/lib/anuncios/prelanzamiento/economia";
import type { Comprador, Prelanzamiento } from "@/lib/anuncios/prelanzamiento/esquema";
import { useCatalogoAnuncios, useFraseAnuncios } from "@/i18n/anuncios";
import { calcularVeredicto, tasaDeCompra } from "@/lib/anuncios/prelanzamiento/veredicto";
import { AVISO_DESPERTANDO, Aviso, pedir, postJson } from "../comun";
import type { Ctx } from "./campana";
import { Campo, Seccion } from "./ui";
import { Secciones, useAngosta, usePaginado } from "../ventanas";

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
  const t = useTranslations("anuncios.antes");
  return (
    <div>
      <div className="etiqueta">{titulo}</div>
      <p className="mb-1 text-xs text-tenue max-sm:hidden">{ayuda}</p>
      <div className="space-y-1.5">
        {valor.map((l, i) => (
          <div key={i} className="flex gap-2">
            <input className="campo !w-auto min-w-0 flex-1" aria-label={t("lineaNombre", { titulo, n: i + 1 })} value={l.nombre} maxLength={80} placeholder={ejemplo} onChange={(e) => onCambio(valor.map((x, j) => (j === i ? { ...x, nombre: e.target.value } : x)))} />
            <input className="campo !w-28 shrink-0" inputMode="decimal" aria-label={t("lineaCosto", { titulo, n: i + 1 })} value={l.costo} placeholder="$" onChange={(e) => onCambio(valor.map((x, j) => (j === i ? { ...x, costo: e.target.value } : x)))} />
            <button type="button" className="boton" aria-label={t("quitarLinea", { nombre: l.nombre || t("laLinea") })} onClick={() => onCambio(valor.filter((_, j) => j !== i))}>✕</button>
          </div>
        ))}
      </div>
      <button type="button" className="boton mt-2" onClick={() => onCambio([...valor, { nombre: "", costo: "" }])}>{t("agregar")}</button>
    </div>
  );
}

const COLOR_VEREDICTO = { listo: "border-emerald-700/60 bg-emerald-950/50", "todavia-no": "border-amber-700/60 bg-amber-950/40", falta: "border-borde bg-fondo" } as const;

function precioDeEncuesta(respuestas: string, compradores: Comprador[]) {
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
}

function usePrelanzamiento(id: string) {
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

  return { guardado, error, borrador, setBorrador, respuestas, setRespuestas, minCompra, setMinCompra,
    ocupado, preguntarIa, numeros, compradores, resultado, que };
}

type Estado = ReturnType<typeof usePrelanzamiento>;

function Economia({ e, que }: { e: NonNullable<Estado["resultado"]["economia"]>; que: Estado["que"] }) {
  const t = useTranslations("anuncios.antes");
  const fr = useFraseAnuncios();
  const idioma = useLocale();
  const angosta = useAngosta();
  const loc = idioma === "es" ? "es-MX" : idioma;
  return (
    <div className="tarjeta space-y-3 p-3 lg:p-4">
      <dl className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-3">
        <div><dt className="text-tenue">{t("e.cadaVentaDeja")}</dt><dd className="text-lg font-semibold">{dinero(e.contribucion, 2)}</dd></div>
        <div><dt className="text-tenue">{t("e.paraNoPerder")}</dt><dd className="text-lg font-semibold">{e.equilibrioPorDia === null ? t("e.nuncaAlcanza") : Math.ceil(e.equilibrioPorDia).toLocaleString(loc)}</dd></div>
        <div><dt className="text-tenue">{t("e.gananciaConTodo")}</dt><dd className="text-lg font-semibold">{e.margenAlPlan === null ? "—" : `${Math.round(e.margenAlPlan * 100)} %`}</dd></div>
        <div><dt className="text-tenue">{t("e.primerAnio")}</dt><dd className="text-lg font-semibold">{dinero(e.gananciaAnio1)}</dd></div>
        <div><dt className="text-tenue">{t("e.dineroNecesario")}</dt><dd className="text-lg font-semibold">{dinero(e.dineroNecesario)}</dd></div>
        <div><dt className="text-tenue">{t("e.recuperas")}</dt><dd className="text-lg font-semibold">{e.mesRecuperacion ? t("e.enElMes", { n: e.mesRecuperacion }) : t("e.noPrimerAnio")}</dd></div>
      </dl>
      {e.alertas.length > 0 && <Aviso tipo="alerta"><ul className="list-disc pl-4">{e.alertas.map((a, i) => <li key={i}>{fr(a)}</li>)}</ul></Aviso>}
      <details className="overflow-x-auto" open={!angosta}>
        <summary className="cursor-pointer text-sm text-tenue">{t("e.siSalePeor")}</summary>
        <table className="w-full text-left text-sm">
          <thead className="text-tenue"><tr><th className="py-1 pr-3 font-normal">{t("e.caso")}</th><th className="py-1 pr-3 text-right font-normal">{t("e.gananciaVenta")}</th><th className="py-1 pr-3 text-right font-normal">{t("e.noPerderDia")}</th><th className="py-1 text-right font-normal">{t("e.primerAnioCorto")}</th></tr></thead>
          <tbody>
            {que.map((s) => (
              <tr key={s.nombre} className="border-t border-borde">
                <td className="py-1 pr-3">{fr(s.nombre)}</td>
                <td className="py-1 pr-3 text-right tabular-nums">{s.e.margenAlPlan === null ? "—" : `${Math.round(s.e.margenAlPlan * 100)} %`}</td>
                <td className="py-1 pr-3 text-right tabular-nums">{s.e.equilibrioPorDia === null ? t("e.nunca") : Math.ceil(s.e.equilibrioPorDia).toLocaleString(loc)}</td>
                <td className={`py-1 text-right tabular-nums ${s.e.gananciaAnio1 < 0 ? "text-red-300" : ""}`}>{dinero(s.e.gananciaAnio1)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </div>
  );
}

function Encuesta({ estado }: { estado: Estado }) {
  const { respuestas, setRespuestas, compradores, numeros } = estado;
  const t = useTranslations("anuncios.antes");
  const fr = useFraseAnuncios();
  const precio = useMemo(() => precioDeEncuesta(respuestas, compradores), [respuestas, compradores]);
  const ubicado = numeros && precio.r ? dondeQueda(precio.r.puntos, numeros.precio) : null;
  const m = (v: number | null) => (v == null ? "—" : dinero(v, 2));
  return (
    <Seccion titulo={t("s2.titulo")} descripcion={t("s2.descripcion")}>
      <textarea className="campo min-h-24 font-mono text-sm" aria-label={t("s2.respuestas")} placeholder={"3, 5, 8, 12\n4; 6; 9; 14"} value={respuestas} maxLength={50_000} onChange={(ev) => setRespuestas(ev.target.value)} />
      {precio.error && <p className="text-sm text-tenue">{fr(precio.error)}</p>}
      {precio.r && (
        <div className="space-y-1 text-sm">
          <p>{t.rich("s2.rango", { desde: m(precio.r.puntos.pmc), hasta: m(precio.r.puntos.pme), opp: m(precio.r.puntos.opp), n: precio.r.n, descartadas: precio.r.descartadas, strong: (c) => <strong>{c}</strong> })}</p>
          {ubicado && numeros && <p className={ubicado === "dentro" ? "text-emerald-300" : "text-amber-300"}>{t("s2.tuPrecio", { precio: dinero(numeros.precio, 2), donde: ubicado })}</p>}
          <p className="text-xs text-tenue">{t("s2.usalo")}</p>
        </div>
      )}
    </Seccion>
  );
}

function Junta({ estado, sinIdea }: { estado: Estado; sinIdea: boolean }) {
  const { ocupado, preguntarIa, guardado } = estado;
  const t = useTranslations("anuncios.antes");
  const cat = useCatalogoAnuncios();
  const memos = usePaginado(guardado?.junta?.memos ?? [], [3, 1]);
  return (
    <Seccion titulo={t("s3.titulo")} descripcion={t("s3.descripcion")}>
      <div className="flex flex-wrap items-center gap-3">
        <button className="boton boton-primario" disabled={ocupado !== null || sinIdea} onClick={() => void preguntarIa("junta")}>{ocupado === "junta" ? t("s3.leyendo") : guardado?.junta ? t("s3.otraVez") : t("s3.convocar")}</button>
        {ocupado === "junta" && <span className="text-xs text-tenue" role="status">{AVISO_DESPERTANDO}</span>}
        {sinIdea && <span className="text-xs text-tenue">{t("primeroNegocio")}</span>}
      </div>
      {memos.pagina.map((memo) => (
        <article key={memo.lente} className="rounded-lg border border-borde bg-fondo p-3 text-sm">
          <h4 className="flex flex-wrap items-baseline justify-between gap-2 font-semibold"><span>{cat.lente(memo.lente)}</span><span className="text-tenue">{memo.puntaje}/10 · {memo.voto === "si" ? t("s3.si") : memo.voto === "no" ? t("s3.no") : t("s3.siCondicion")}</span></h4>
          {memo.riesgos.length > 0 && <><p className="mt-2 text-tenue">{t("s3.matarlo")}</p><ul className="list-disc pl-5">{memo.riesgos.map((r, i) => <li key={i}>{r}</li>)}</ul></>}
          {memo.condiciones.length > 0 && <><p className="mt-2 text-tenue">{t("s3.cumplirse")}</p><ul className="list-disc pl-5">{memo.condiciones.map((r, i) => <li key={i}>{r}</li>)}</ul></>}
          {memo.preguntas.length > 0 && <><p className="mt-2 text-tenue">{t("s3.preguntaria")}</p><ul className="list-disc pl-5">{memo.preguntas.map((r, i) => <li key={i}>{r}</li>)}</ul></>}
        </article>
      ))}
      {memos.botones}
    </Seccion>
  );
}

function PanelCompradores({ estado, sinIdea }: { estado: Estado; sinIdea: boolean }) {
  const { ocupado, preguntarIa, compradores, minCompra, setMinCompra } = estado;
  const t = useTranslations("anuncios.antes");
  const tasa = tasaDeCompra(compradores);
  const lista = usePaginado(compradores, [6, 3]);
  return (
    <Seccion titulo={t("s4.titulo")} descripcion={t("s4.descripcion")}>
      <div className="flex flex-wrap items-center gap-3">
        <SelectorModelo tarea="lanzamiento" />
        <button className="boton boton-primario" disabled={ocupado !== null || sinIdea} onClick={() => void preguntarIa("panel")}>{ocupado === "panel" ? t("s4.armando") : compradores.length ? t("s4.otraVez") : t("s4.armar")}</button>
        {ocupado === "panel" && <span className="text-xs text-tenue" role="status">{AVISO_DESPERTANDO}</span>}
        <label className="flex items-center gap-2 text-sm text-tenue">{t("s4.paraPasar")}
          <input className="campo !w-16" inputMode="numeric" aria-label={t("s4.porcentajeMinimo")} value={Math.round(minCompra * 100)} onChange={(ev) => { const n = Number(ev.target.value); if (Number.isFinite(n)) setMinCompra(Math.min(100, Math.max(0, n)) / 100); }} /> %
        </label>
      </div>
      {tasa !== null && <p className="text-sm"><strong>{t("s4.compran", { n: compradores.filter((c) => c.decision === "compra").length, total: compradores.length, pct: Math.round(tasa * 100) })}</strong></p>}
      {compradores.length > 0 && (
        <ul className="space-y-1.5 text-sm">
          {lista.pagina.map((c, i) => (
            <li key={i} className="rounded-lg border border-borde bg-fondo p-2">
              <span className={c.decision === "compra" ? "text-emerald-300" : "text-red-300"}>{c.decision === "compra" ? t("s4.compra") : t("s4.noCompra")}</span> · <span className="text-tenue">{c.perfil}</span>
              <p>«{c.razon}»</p>
            </li>
          ))}
        </ul>
      )}
      {lista.botones}
    </Seccion>
  );
}

export function PestanaPrelanzamiento({ ctx }: { ctx: Ctx }) {
  const t = useTranslations("anuncios.antes");
  const cat = useCatalogoAnuncios();
  const fr = useFraseAnuncios();
  const estado = usePrelanzamiento(ctx.id);
  const { error, borrador, setBorrador, numeros, resultado, compradores, que } = estado;
  if (error && !borrador) return <Aviso tipo="error">{error}</Aviso>;
  if (!borrador) return <p className="text-sm text-tenue">{t("cargando")}</p>;
  const b = ctx.datos.brief;
  const sinIdea = !b.producto.trim() || !b.audiencia.trim();
  const e = resultado.economia;
  const set = (p: Partial<Borrador>) => setBorrador({ ...borrador, ...p });

  return (
    <div className="space-y-3">
      {error && <Aviso tipo="error">{error}</Aviso>}

      <Secciones grupo="antes" etiqueta={t("antesGastar")} items={[
        { id: "resultado", titulo: t("partes.resultado"), contenido: (
          <>
      <div className={`rounded-xl border p-4 ${COLOR_VEREDICTO[resultado.veredicto]}`} role="status">
        <p className="text-xs font-semibold text-tenue">{t("antesGastar")}</p>
        <h2 className="text-xl font-bold">{cat.veredicto(resultado.veredicto)}</h2>
        {resultado.chequeos.length > 0 ? (
          <ul className="mt-2 space-y-1 text-sm">
            {resultado.chequeos.map((c, i) => <li key={i}><span aria-hidden>{c.ok ? "✓" : "✕"}</span> <span className="sr-only">{c.ok ? t("pasa") : t("falla")}</span>{fr(c.texto)}</li>)}
          </ul>
        ) : (
          <p className="mt-1 text-sm text-tenue">{t("escribeNumeros")}</p>
        )}
        {resultado.veredicto === "listo" && compradores.length === 0 && <p className="mt-2 text-sm text-amber-300">{t("salenPeroPanel")}</p>}
        <p className="mt-2 text-xs text-tenue">{t("veredictoNota")}</p>
      </div>
            {e && <Economia e={e} que={que} />}
          </>
        ) },
        { id: "numeros", titulo: t("partes.numeros"), contenido: (
      <Seccion titulo={t("s1.titulo")} descripcion={<span className="max-sm:hidden">{t("s1.descripcion")}</span>}>
        <div className="grid grid-cols-2 items-end gap-3 sm:grid-cols-4">
          <Campo etiqueta={t("queVendesUno")} que={t("queVendesUnoAyuda")}><input className="campo" value={borrador.unidad} maxLength={40} onChange={(ev) => set({ unidad: ev.target.value })} /></Campo>
          <Campo etiqueta={t("precioVenta")}><input className="campo" inputMode="decimal" value={borrador.precio} placeholder="$" onChange={(ev) => set({ precio: ev.target.value })} /></Campo>
          <Campo etiqueta={t("ventasDia")} que={t("ventasDiaAyuda")}><input className="campo" inputMode="decimal" value={borrador.planPorDia} onChange={(ev) => set({ planPorDia: ev.target.value })} /></Campo>
          <Campo etiqueta={t("maximoDia")} ayuda={t("opcional")}><input className="campo" inputMode="decimal" value={borrador.capacidadPorDia} onChange={(ev) => set({ capacidadPorDia: ev.target.value })} /></Campo>
        </div>
        <Lineas titulo={t("costoVenta.titulo")} ayuda={t("costoVenta.ayuda")} valor={borrador.variables} onCambio={(v) => set({ variables: v })} ejemplo={t("costoVenta.ejemplo")} />
        {borrador.precio.trim() !== "" && !numeros && <Aviso tipo="alerta">{t("faltaAlgo")}</Aviso>}
      </Seccion>
        ) },
        { id: "costos", titulo: t("partes.costos"), contenido: (
      <Seccion titulo={t("partes.costos")}>
        <Lineas titulo={t("fijos.titulo")} ayuda={t("fijos.ayuda")} valor={borrador.fijos} onCambio={(v) => set({ fijos: v })} ejemplo={t("fijos.ejemplo")} />
        <Lineas titulo={t("arranque.titulo")} ayuda={t("arranque.ayuda")} valor={borrador.arranque} onCambio={(v) => set({ arranque: v })} ejemplo={t("arranque.ejemplo")} />
      </Seccion>
        ) },
        { id: "precio", titulo: t("partes.precio"), contenido: <Encuesta estado={estado} /> },
        { id: "junta", titulo: t("partes.junta"), contenido: <Junta estado={estado} sinIdea={sinIdea} /> },
        { id: "panel", titulo: t("partes.panel"), contenido: <PanelCompradores estado={estado} sinIdea={sinIdea} /> },
      ]} />
    </div>
  );
}
