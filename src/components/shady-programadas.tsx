"use client";
/** ShadyAI → Tareas programadas: pídele algo para que lo haga solo, a la hora que elijas. */
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useMemo, useRef, useState } from "react";
import { useFraseDatos } from "@/i18n/datos";
import type { Cuando, Programada } from "@/servicios/shady/programadas";
import { Aviso, Cargando, fecha, haceCuanto, pedir, postJson, useSondeo } from "./comun";
import { CalendarioTareas } from "./shady-calendario";
import type { Vista } from "./shady-historial";

type TareaVista = Omit<Programada, "ancla"> & { corriendo?: boolean };
interface Modelo { id: string; nombre: string; grupo?: string }
interface Borrador { titulo: string; pedido: string; modelo: string; tipo: Cuando["tipo"]; hora: string; dias: number[]; horas: number; en: string }

const VACIO: Borrador = { titulo: "", pedido: "", modelo: "auto", tipo: "diaria", hora: "09:00", dias: [1], horas: 6, en: "" };
const API = "/api/shady/programadas";

/** «2026-12-16T09:00» en la hora de esta computadora, para el campo de fecha. */
function aLocal(iso: string): string {
  const d = new Date(iso);
  const dos = (n: number) => String(n).padStart(2, "0");
  return Number.isNaN(d.getTime()) ? "" : `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())}T${dos(d.getHours())}:${dos(d.getMinutes())}`;
}

function aCuando(b: Borrador): Cuando {
  if (b.tipo === "una") return { tipo: "una", en: new Date(b.en).toISOString() };
  if (b.tipo === "semanal") return { tipo: "semanal", dias: [...b.dias].sort(), hora: b.hora };
  if (b.tipo === "cada") return { tipo: "cada", horas: b.horas };
  return { tipo: "diaria", hora: b.hora };
}

function aBorrador(p: TareaVista): Borrador {
  const c = p.cuando;
  return {
    ...VACIO, titulo: p.titulo, pedido: p.pedido, modelo: p.modelo, tipo: c.tipo,
    ...(c.tipo === "una" ? { en: aLocal(c.en) } : {}),
    ...(c.tipo === "diaria" ? { hora: c.hora } : {}),
    ...(c.tipo === "semanal" ? { hora: c.hora, dias: c.dias } : {}),
    ...(c.tipo === "cada" ? { horas: c.horas } : {}),
  };
}

const terminada = (p: TareaVista) => p.cuando.tipo === "una" && !p.activa && !!p.ultimaCorrida;

export function VistaProgramadas({ id, ir }: { id?: string; ir: (v: Vista) => void }) {
  const t = useTranslations("shadyProgramadas");
  const frd = useFraseDatos();
  const { datos, error, recargar } = useSondeo<{ programadas: TareaVista[] }>(API, (d) => (d?.programadas.some((p) => p.corriendo) ? 2000 : 15_000));
  const [modelos, setModelos] = useState<Modelo[]>([]);
  const [editando, setEditando] = useState<{ id?: string; borrador: Borrador } | null>(null);
  const [fallo, setFallo] = useState<string | null>(null);

  useEffect(() => {
    pedir<{ modelos?: Modelo[] }>("/api/shady/estado").then(
      (d) => setModelos((d.modelos ?? []).map((m) => ({ ...m, nombre: frd(m.nombre), ...(m.grupo ? { grupo: frd(m.grupo) } : {}) }))),
      () => {},
    );
  }, [frd]);

  async function accion(ruta: string, cuerpo?: unknown) {
    setFallo(null);
    try {
      await (cuerpo === undefined ? postJson(`${API}/${ruta}`, {}) : postJson(`${API}/${ruta}`, cuerpo));
      await recargar();
    } catch (e) {
      setFallo(e instanceof Error ? e.message : String(e));
    }
  }

  const lista = datos?.programadas ?? null;
  const nombreModelo = (m: string) => (m === "auto" ? t("modeloAuto") : modelos.find((x) => x.id === m)?.nombre ?? m);

  return (
    <div className="w-full min-w-0 flex-1 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <h2 className="text-lg font-semibold">{t("titulo")}</h2>
          <p className="text-sm text-tenue">{t("ayuda")}</p>
        </div>
        {!editando && <button type="button" className="boton boton-primario" onClick={() => setEditando({ borrador: VACIO })}>{t("nueva")}</button>}
      </div>
      {error && <Aviso tipo="error">{error}</Aviso>}
      {fallo && <Aviso tipo="error">{fallo}</Aviso>}
      {editando && (
        <Formulario
          key={editando.id ?? "nueva"} inicial={editando.borrador} modelos={modelos} nueva={!editando.id} reabre={!!editando.id && terminada(lista?.find((p) => p.id === editando.id) ?? ({} as TareaVista))}
          cancelar={() => setEditando(null)}
          guardar={async (b, activa) => {
            const cuerpo = { titulo: b.titulo, pedido: b.pedido, modelo: b.modelo, cuando: aCuando(b), ...(activa === undefined ? {} : { activa }) };
            setFallo(null);
            try {
              await (editando.id ? postJson(`${API}/${editando.id}`, cuerpo) : postJson(API, cuerpo));
              setEditando(null);
              await recargar();
            } catch (e) {
              return e instanceof Error ? e.message : String(e);
            }
          }}
        />
      )}
      <CalendarioTareas programadas={lista} recargar={recargar} ir={ir} />
      <h3 className="pt-2 font-semibold">{t("seRepiten")}</h3>
      {lista === null && !error && <Cargando>{t("cargando")}</Cargando>}
      {lista?.length === 0 && !editando && <p className="tarjeta p-4 text-sm text-tenue">{t("vacio")}</p>}
      <ul className="grid items-start gap-3 xl:grid-cols-2" aria-label={t("seRepiten")}>
        {lista?.map((p) => (
          <Tarjeta key={p.id} p={p} abierta={id === p.id} modelo={nombreModelo(p.modelo)} ir={ir}
            editar={() => { setEditando({ id: p.id, borrador: aBorrador(p) }); window.scrollTo({ top: 0, behavior: "smooth" }); }}
            accion={(ruta, cuerpo) => accion(`${p.id}${ruta}`, cuerpo)} />
        ))}
      </ul>
    </div>
  );
}

function useCuando() {
  const t = useTranslations("shadyProgramadas");
  const idioma = useLocale();
  const dia = (d: number) => new Date(2024, 0, 7 + d).toLocaleDateString(idioma, { weekday: "short" });
  const texto = (c: Cuando) =>
    c.tipo === "una" ? t("cuando.una", { fecha: fecha(c.en) })
    : c.tipo === "diaria" ? t("cuando.diaria", { hora: c.hora })
    : c.tipo === "semanal" ? t("cuando.semanal", { dias: c.dias.map(dia).join(", "), hora: c.hora })
    : t("cuando.cada", { n: c.horas });
  return { dia, texto };
}

function Tarjeta({ p, abierta, modelo, ir, editar, accion }: {
  p: TareaVista; abierta: boolean; modelo: string; ir: (v: Vista) => void; editar: () => void; accion: (ruta: string, cuerpo?: unknown) => Promise<void>;
}) {
  const t = useTranslations("shadyProgramadas");
  const { texto: cuandoTexto } = useCuando();
  const [historial, setHistorial] = useState<boolean>(abierta);
  const [completo, setCompleto] = useState<TareaVista | null>(null);
  const [confirmando, setConfirmando] = useState(false);
  const ultimo = p.historial[0];
  const nuevos = p.historial.filter((r) => !r.visto).length;
  const fin = terminada(p);
  const estado = p.corriendo ? "corriendo" : fin ? "terminada" : p.activa ? "activa" : "pausada";

  useEffect(() => {
    if (!historial) return;
    pedir<TareaVista>(`${API}/${p.id}`).then(setCompleto, () => {});
  }, [historial, p.id, p.historial.length]);
  const avisado = useRef(0);
  useEffect(() => {
    // Una sola vez por resultado nuevo: `accion` cambia en cada pintado.
    if (historial && nuevos > 0 && avisado.current !== p.historial.length) {
      avisado.current = p.historial.length;
      void accion("/visto");
    }
  }, [historial, nuevos, accion, p.historial.length]);

  const color = { corriendo: "bg-sky-500/15 text-sky-300", activa: "bg-emerald-500/15 text-emerald-300", pausada: "bg-white/10 text-tenue", terminada: "bg-white/10 text-tenue" }[estado];
  const resultados = completo?.historial ?? p.historial;

  function accionesProgramacion() {
    return (
      <div className="flex flex-wrap gap-2">
        <button type="button" className="boton" disabled={p.corriendo} onClick={() => void accion("/probar")}>{p.corriendo ? t("corriendo") : t("probar")}</button>
        {!fin && <button type="button" className="boton" onClick={() => void accion("", { activa: !p.activa })}>{p.activa ? t("pausar") : t("reanudar")}</button>}
        <button type="button" className="boton" onClick={editar}>{t("editar")}</button>
        {p.historial.length > 0 && <button type="button" className="boton" aria-expanded={historial} onClick={() => setHistorial((v) => !v)}>{historial ? t("ocultar") : t("verHistorial", { n: p.historial.length })}</button>}
        {confirmando ? (
          <span className="flex items-center gap-2 text-sm">
            {t("seguro")}
            <button type="button" className="boton boton-peligro" onClick={() => void accion("/borrar")}>{t("siBorrar")}</button>
            <button type="button" className="boton" onClick={() => setConfirmando(false)}>{t("no")}</button>
          </span>
        ) : <button type="button" className="boton" onClick={() => setConfirmando(true)}>{t("borrar")}</button>}
      </div>
    );
  }

  return (
    <li className="tarjeta space-y-3 p-4" aria-busy={p.corriendo}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <h3 className="break-words font-medium">{p.titulo}</h3>
          <p className="text-sm text-tenue">{cuandoTexto(p.cuando)} · {modelo}</p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {nuevos > 0 && <span className="rounded-full bg-[var(--color-acento)] px-2 py-0.5 text-xs text-white">{t("nuevo")}</span>}
          <span role="status" className={`rounded-full px-2 py-0.5 text-xs ${color}`}>{t(`estado.${estado}`)}</span>
        </div>
      </div>
      <p className="line-clamp-2 break-words text-sm text-tenue">{p.pedido}</p>
      {p.proxima && !p.corriendo && <p className="text-sm">{t("proxima", { cuando: fecha(p.proxima) })}</p>}

      {ultimo && (
        <div className="rounded-[var(--radius-control)] bg-white/5 p-3 text-sm">
          <p className="mb-1 flex flex-wrap gap-x-2 text-xs text-tenue">
            <span>{t("ultimo", { cuando: haceCuanto(ultimo.fin) })}</span>
            {ultimo.estado === "error" && <span className="text-red-300">{t("fallo")}</span>}
            {ultimo.atrasada && <span className="text-amber-300">{t("atrasada")}</span>}
            {ultimo.manual && <span>{t("manual")}</span>}
          </p>
          <p className={`whitespace-pre-wrap break-words ${ultimo.estado === "error" ? "text-red-300" : ""} ${historial ? "" : "line-clamp-4"}`}>{ultimo.texto}</p>
        </div>
      )}

      {accionesProgramacion()}

      {historial && (
        <ol className="space-y-2 border-t border-white/10 pt-3" aria-label={t("historial")}>
          {resultados.map((r) => (
            <li key={r.id} className="text-sm">
              <p className="flex flex-wrap items-center gap-x-2 text-xs text-tenue">
                <span>{fecha(r.fin)}</span>
                {r.estado === "error" && <span className="text-red-300">{t("fallo")}</span>}
                {r.atrasada && <span className="text-amber-300">{t("atrasada")}</span>}
                {r.manual && <span>{t("manual")}</span>}
                {r.charla && <button type="button" className="underline hover:text-white" onClick={() => ir({ tipo: "charla", id: r.charla! })}>{t("abrirCharla")}</button>}
              </p>
              <p className="mt-0.5 line-clamp-6 whitespace-pre-wrap break-words text-tenue">{r.texto}</p>
            </li>
          ))}
        </ol>
      )}
    </li>
  );
}

function Formulario({ inicial, modelos, nueva, reabre, cancelar, guardar }: {
  inicial: Borrador; modelos: Modelo[]; nueva: boolean; reabre: boolean; cancelar: () => void; guardar: (b: Borrador, activa?: boolean) => Promise<string | void>;
}) {
  const t = useTranslations("shadyProgramadas");
  const { dia } = useCuando();
  const [b, setB] = useState<Borrador>(inicial);
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const cambiar = (c: Partial<Borrador>) => setB((x) => ({ ...x, ...c }));
  const grupos = useMemo(() => {
    const m = new Map<string, Modelo[]>();
    for (const x of modelos) m.set(x.grupo ?? t("otros"), [...(m.get(x.grupo ?? t("otros")) ?? []), x]);
    return [...m];
  }, [modelos, t]);
  const sugerencias: { clave: "novedades" | "ideas" | "semana" | "cierre"; b: Partial<Borrador> }[] = [
    { clave: "novedades", b: { tipo: "semanal", dias: [1], hora: "09:00" } },
    { clave: "ideas", b: { tipo: "diaria", hora: "08:00" } },
    { clave: "semana", b: { tipo: "semanal", dias: [1], hora: "08:00" } },
    { clave: "cierre", b: { tipo: "semanal", dias: [1, 2, 3, 4, 5], hora: "18:00" } },
  ];
  const valido = b.titulo.trim() && b.pedido.trim().length >= 3 && (b.tipo !== "una" || b.en) && (b.tipo !== "semanal" || b.dias.length > 0) && (b.tipo !== "cada" || (b.horas >= 1 && b.horas <= 336));

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    setEnviando(true);
    setError(null);
    const r = await guardar(b, reabre ? true : undefined);
    setEnviando(false);
    if (r) setError(r);
  }

  function frecuenciaTarea() {
    return (
      <fieldset className="space-y-3">
        <legend className="mb-1 text-sm">{t("campoCuando")}</legend>
        <select className="campo" aria-label={t("campoCuando")} value={b.tipo} onChange={(e) => cambiar({ tipo: e.target.value as Cuando["tipo"] })}>
          <option value="una">{t("tipo.una")}</option>
          <option value="diaria">{t("tipo.diaria")}</option>
          <option value="semanal">{t("tipo.semanal")}</option>
          <option value="cada">{t("tipo.cada")}</option>
        </select>
        {b.tipo === "una" && (
          <label className="block space-y-1">
            <span className="text-sm text-tenue">{t("campoFecha")}</span>
            <input type="datetime-local" className="campo" value={b.en} onChange={(e) => cambiar({ en: e.target.value })} required />
          </label>
        )}
        {b.tipo === "semanal" && (
          <div role="group" aria-label={t("campoDias")} className="flex flex-wrap gap-2">
            {[1, 2, 3, 4, 5, 6, 0].map((d) => (
              <button key={d} type="button" className={`boton ${b.dias.includes(d) ? "boton-primario" : ""}`} aria-pressed={b.dias.includes(d)}
                onClick={() => cambiar({ dias: b.dias.includes(d) ? b.dias.filter((x) => x !== d) : [...b.dias, d] })}>{dia(d)}</button>
            ))}
          </div>
        )}
        {(b.tipo === "diaria" || b.tipo === "semanal") && (
          <label className="block space-y-1">
            <span className="text-sm text-tenue">{t("campoHora")}</span>
            <input type="time" className="campo sm:max-w-40" value={b.hora} onChange={(e) => cambiar({ hora: e.target.value })} required />
          </label>
        )}
        {b.tipo === "cada" && (
          <label className="block space-y-1">
            <span className="text-sm text-tenue">{t("campoHoras")}</span>
            <input type="number" min={1} max={336} step={1} className="campo sm:max-w-40" value={b.horas} onChange={(e) => cambiar({ horas: Math.round(Number(e.target.value)) })} required />
          </label>
        )}
      </fieldset>
    );
  }

  return (
    <form className="tarjeta space-y-4 p-4" onSubmit={enviar} aria-label={nueva ? t("nueva") : t("editar")}>
      {nueva && (
        <div>
          <p className="mb-1.5 text-sm text-tenue">{t("ejemplos")}</p>
          <div className="flex flex-wrap gap-2">
            {sugerencias.map((s) => (
              <button key={s.clave} type="button" className="boton text-left" onClick={() => cambiar({ ...s.b, titulo: t(`ejemplo.${s.clave}.titulo`), pedido: t(`ejemplo.${s.clave}.pedido`) })}>
                {t(`ejemplo.${s.clave}.titulo`)}
              </button>
            ))}
          </div>
        </div>
      )}
      <label className="block space-y-1">
        <span className="text-sm">{t("campoTitulo")}</span>
        <input className="campo" value={b.titulo} maxLength={80} onChange={(e) => cambiar({ titulo: e.target.value })} required />
      </label>
      <label className="block space-y-1">
        <span className="text-sm">{t("campoPedido")}</span>
        <textarea className="campo min-h-24" value={b.pedido} maxLength={8000} onChange={(e) => cambiar({ pedido: e.target.value })} required placeholder={t("pedidoEjemplo")} />
      </label>
      <label className="block space-y-1">
        <span className="text-sm">{t("campoModelo")}</span>
        <select className="campo" value={b.modelo} onChange={(e) => cambiar({ modelo: e.target.value })}>
          <option value="auto">{t("modeloAuto")}</option>
          {grupos.map(([g, ms]) => (
            <optgroup key={g} label={g}>{ms.filter((m) => m.id !== "auto").map((m) => <option key={m.id} value={m.id}>{m.nombre}</option>)}</optgroup>
          ))}
          {!modelos.some((m) => m.id === b.modelo) && b.modelo !== "auto" && <option value={b.modelo}>{b.modelo}</option>}
        </select>
      </label>

      {frecuenciaTarea()}

      <p className="text-xs text-tenue">{t("nota")}</p>
      {error && <Aviso tipo="error">{error}</Aviso>}
      <div className="flex flex-wrap gap-2">
        <button type="submit" className="boton boton-primario" disabled={!valido || enviando}>{nueva ? t("crear") : t("guardar")}</button>
        <button type="button" className="boton" onClick={cancelar}>{t("cancelar")}</button>
      </div>
    </form>
  );
}
