"use client";
/**
 * ShadyAI → Seguridad: lo que encontró `revisar-seguridad` en cada repo (lo corre el servicio de Linux,
 * scripts/shady/seguridad.ts), en palabras simples, con qué hacer y «Pídeselo a ShadyAI».
 */
import { useState } from "react";
import { useFormatter, useNow, useTranslations } from "next-intl";
import { armarPedidoArreglo } from "@/servicios/shady/mapas";
import { abiertos, contar, lineaProblema, MOTIVOS, NIVELES, type EstadoSeguridad, type EstadoSkills, type Nivel, type Problema, type RepoSeguridad, type Revision } from "@/servicios/shady/seguridad";
import { Aviso, Cargando, postJson, useSondeo } from "./comun";
import { usePaginado } from "./ventanas";
import type { Vista } from "./shady-historial";

const URL = "/api/shady/seguridad";
const SKILLS = "@skills";
const FILTROS = [...NIVELES, "descartados", "arreglados"] as const;
type Filtro = (typeof FILTROS)[number];
const FALLOS = ["clave", "paquete", "codigo", "exposicion", "build", "base-vieja"] as const;
const COLOR: Record<Nivel, string> = { urgente: "bg-red-900/60 text-red-100", pronto: "bg-amber-900/50 text-amber-100", menor: "bg-white/[.08] text-tenue" };
/** Lo que sólo queda en la historia de git no se arregla en el código: la clave la cambia la persona. */
const loArreglaLaIA = (p: Problema) => p.tipo !== "clave" || p.sigue !== false;

type PedirCambio = (repo: string, pedido: string) => void;

function useFecha() {
  const f = useFormatter();
  const ahora = useNow({ updateInterval: 30_000 });
  return (iso: string) => { const d = new Date(iso); return f.relativeTime(d, d > ahora ? d : ahora); };
}

function Encabezado({ id, volver }: { id?: string; volver: () => void }) {
  const t = useTranslations("shadySeguridad");
  return (
    <header className="space-y-1">
      {id && <button type="button" className="pastilla-sutil mb-2" onClick={volver}>← {t(id === SKILLS ? "titulo" : "volver")}</button>}
      <h2 className="break-words text-lg font-semibold">{id === SKILLS ? t("skills.titulo") : id ?? t("titulo")}</h2>
      {id === SKILLS && <p className="text-sm text-tenue">{t("skills.que")}</p>}
      {!id && <p className="text-sm text-tenue">{t("pronto")}</p>}
    </header>
  );
}

/** Las skills y cada repo, con su estado en una frase. */
function Repos({ datos, abrir, revisar }: { datos: EstadoSeguridad; abrir: (cual: string) => void; revisar: (cual: string) => void }) {
  const t = useTranslations("shadySeguridad");
  return (
    <>
      {!datos.repos.length && <p className="text-sm text-tenue">{t("vacio")}</p>}
      <ul className="grid gap-3 sm:grid-cols-2">
        {datos.skills && (
          <li className="tarjeta flex flex-col gap-3 p-3">
            <div className="space-y-1">
              <p className="truncate font-medium">{t("skills.titulo")}</p>
              <ResumenDeSkills s={datos.skills} />
            </div>
            <div className="mt-auto flex flex-wrap gap-2">
              {datos.skills.resumen && <button type="button" className="boton boton-primario" onClick={() => abrir(SKILLS)}>{t("abrir")}</button>}
              <button type="button" className="boton" disabled={datos.skills.trabajando} onClick={() => revisar(SKILLS)}>{t(datos.skills.trabajando ? "revisando" : "revisar")}</button>
            </div>
          </li>
        )}
        {datos.repos.map((r) => (
          <li key={r.repo} className="tarjeta flex flex-col gap-3 p-3">
            <div className="space-y-1">
              <p className="truncate font-medium">{r.repo}</p>
              <Resumen r={r} />
            </div>
            <div className="mt-auto flex flex-wrap gap-2">
              {r.revision && <button type="button" className="boton boton-primario" onClick={() => abrir(r.repo)}>{t("abrir")}</button>}
              <BotonRevisar r={r} instalado={datos.instalado} revisar={() => revisar(r.repo)} />
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}

export function VistaSeguridad({ id, ir, pedirCambio }: { id?: string; ir: (v: Vista) => void; pedirCambio: PedirCambio }) {
  const t = useTranslations("shadySeguridad");
  const { datos, error, recargar } = useSondeo<EstadoSeguridad>(URL, (d) => (d?.skills?.trabajando || d?.repos.some((r) => r.trabajando) ? 3000 : 30_000));
  const [fallo, setFallo] = useState<string | null>(null);
  const repo = id ? datos?.repos.find((r) => r.repo === id) : undefined;

  async function mandar(ruta: string, cuerpo: object) {
    setFallo(null);
    try { await postJson(`${URL}/${ruta}`, cuerpo); } catch (e) { setFallo(e instanceof Error ? e.message : String(e)); }
    await recargar();
  }
  const revisar = (nombre: string) => void mandar(nombre, {});

  return (
    <div className="mx-auto w-full max-w-4xl flex-1 space-y-5">
      <Encabezado id={id} volver={() => ir({ tipo: "seguridad" })} />
      {error && <Aviso tipo="error">{error}</Aviso>}
      {fallo && <Aviso tipo="error">{fallo}</Aviso>}
      {datos && !datos.instalado && <Aviso tipo="alerta">{t("falta")}</Aviso>}
      {!datos && !error && <Cargando>{t("cargando")}</Cargando>}
      {datos && !id && <Repos datos={datos} abrir={(cual) => ir({ tipo: "seguridad", id: cual })} revisar={revisar} />}
      {datos?.skills && id === SKILLS && (
        <Skills s={datos.skills} revisar={() => revisar(SKILLS)} visto={(skill) => mandar(`${SKILLS}/visto`, { skill })} verPlugins={() => ir({ tipo: "plugins" })} />
      )}
      {datos && repo && (
        <Detalle r={repo} instalado={datos.instalado} revisar={() => revisar(repo.repo)} pedirCambio={pedirCambio}
          decidir={(p, motivo) => mandar(`${encodeURIComponent(repo.repo)}/decision`, { id: p.id, motivo })} />
      )}
    </div>
  );
}

function ResumenDeSkills({ s }: { s: EstadoSkills }) {
  const t = useTranslations("shadySeguridad");
  const fecha = useFecha();
  const n = s.resumen?.pendientes.length ?? 0;
  const faltan = s.resumen?.sinRevisar.length ?? 0;
  return (
    <>
      {s.resumen && <p className={`text-sm ${n ? "text-amber-300" : faltan ? "" : "text-emerald-300"}`}>{n ? t("skills.pendientes", { n }) : faltan ? t("estado.aMedias") : t("skills.bien", { n: s.resumen.total })}</p>}
      <p className="text-xs text-tenue" aria-live="polite">
        {s.trabajando ? t("revisando") : s.resumen ? <time dateTime={s.resumen.fecha}>{t("hecha", { fecha: fecha(s.resumen.fecha) })}</time> : t("sinRevisar")}
      </p>
      {s.error && !s.trabajando && <p className="break-words text-xs text-red-300">{s.error}</p>}
    </>
  );
}

function Skills({ s, revisar, visto, verPlugins }: { s: EstadoSkills; revisar: () => void; visto: (skill: string) => Promise<void>; verPlugins: () => void }) {
  const t = useTranslations("shadySeguridad");
  const [guardando, setGuardando] = useState("");
  const { pagina, botones } = usePaginado(s.resumen?.pendientes ?? [], [4, 3]);
  const marcar = async (skill: string) => { setGuardando(skill); await visto(skill); setGuardando(""); };
  return (
    <div className="space-y-4">
      <div className="tarjeta flex flex-wrap items-center justify-between gap-3 p-3">
        <div className="min-w-0 space-y-1"><ResumenDeSkills s={s} /></div>
        <button type="button" className="boton" disabled={s.trabajando} onClick={revisar}>{t(s.trabajando ? "revisando" : "revisar")}</button>
      </div>
      {!!s.resumen?.sinRevisar.length && <Aviso tipo="alerta">{t("skills.fallo", { lista: s.resumen.sinRevisar.join(", ") })}</Aviso>}
      {!!s.resumen?.pendientes.length && <p className="text-xs text-tenue">{t("skills.senales")}</p>}
      <ul className="space-y-2">
        {pagina.map(({ skill, senales }) => (
          <li key={skill} className="tarjeta flex flex-col gap-3 p-3 sm:flex-row sm:items-start sm:justify-between">
            <div className="min-w-0 space-y-1">
              <p className="break-words text-sm font-medium">{skill}</p>
              {[...new Set(senales.map((x) => x.clase))].map((c) => <p key={c} className="text-sm text-tenue">{t(`skills.clase.${c}`)}</p>)}
              <details className="text-xs text-tenue">
                <summary className="cursor-pointer py-1">{t("donde", { n: senales.length })}</summary>
                <ul className="mt-1 max-h-48 space-y-1 overflow-y-auto overscroll-contain">
                  {senales.map((x) => <li key={x.id} className="break-all font-mono">{x.archivo}{x.linea ? `:${x.linea}` : ""} · {x.texto}</li>)}
                </ul>
              </details>
            </div>
            <div className="flex shrink-0 flex-wrap items-center gap-2 sm:flex-col sm:items-end">
              <button type="button" className="boton text-sm" disabled={!!guardando || s.trabajando} onClick={() => void marcar(skill)}>{t("skills.visto")}</button>
              <button type="button" className="boton text-sm" onClick={verPlugins}>{t("skills.quitar")}</button>
            </div>
          </li>
        ))}
      </ul>
      {botones}
    </div>
  );
}

function BotonRevisar({ r, instalado, revisar }: { r: RepoSeguridad; instalado: boolean; revisar: () => void }) {
  const t = useTranslations("shadySeguridad");
  return <button type="button" className="boton" disabled={r.trabajando || !instalado} onClick={revisar}>{t(r.trabajando ? "revisando" : "revisar")}</button>;
}

/** El estado en una frase. Con una parte sin revisar nunca dice que está todo bien. */
function Resumen({ r }: { r: RepoSeguridad }) {
  const t = useTranslations("shadySeguridad");
  const fecha = useFecha();
  const n = contar(r.revision);
  const peor = NIVELES.find((x) => n[x] > 0);
  const aMedias = !!r.revision && Object.keys(r.revision.fallos).length > 0;
  const color = peor === "urgente" ? "text-red-300" : peor === "pronto" ? "text-amber-300" : peor || aMedias ? "" : "text-emerald-300";
  return (
    <>
      {r.revision && <p className={`text-sm ${color}`}>{peor ? t(`estado.${peor}`, { n: n[peor] }) : t(aMedias ? "estado.aMedias" : "estado.bien")}</p>}
      <p className="text-xs text-tenue" aria-live="polite">
        {r.trabajando ? t("revisando") : r.revision ? <time dateTime={r.revision.fecha}>{t("hecha", { fecha: fecha(r.revision.fecha) })}</time> : t("sinRevisar")}
      </p>
      {r.error && !r.trabajando && <p className="break-words text-xs text-red-300">{r.error}</p>}
    </>
  );
}

function Detalle({ r, instalado, revisar, pedirCambio, decidir }: {
  r: RepoSeguridad; instalado: boolean; revisar: () => void; pedirCambio: PedirCambio; decidir: (p: Problema, motivo: string | null) => Promise<void>;
}) {
  const t = useTranslations("shadySeguridad");
  const fecha = useFecha();
  const n = contar(r.revision);
  const [elegido, setElegido] = useState<Filtro | null>(null);
  const filtro = elegido ?? NIVELES.find((x) => n[x] > 0) ?? "urgente";
  const visibles = (r.revision?.problemas ?? []).filter((p) => (filtro === "descartados" ? p.descartado : !p.descartado && p.nivel === filtro));
  const { pagina, botones } = usePaginado(visibles, [4, 3], `${r.repo}:${filtro}`);
  const importantes = abiertos(r.revision).filter((p) => p.nivel !== "menor" && loArreglaLaIA(p));
  const cuenta: Record<Filtro, number> = { ...n, descartados: r.revision?.problemas.filter((p) => p.descartado).length ?? 0, arreglados: r.revision?.arreglados.length ?? 0 };

  const pedir = (lista: Problema[]) => {
    // La lista va en medio del pedido: se recorta ella, nunca las reglas.
    const marco = t("pedido", { repo: r.repo, lista: "" }).length;
    const texto = armarPedidoArreglo("", lista.map(lineaProblema), (x) => t("pedidoResto", { n: x, repo: r.repo }), 8000 - marco).trim();
    pedirCambio(r.repo, t("pedido", { repo: r.repo, lista: texto }));
  };

  return (
    <div className="space-y-4">
      <div className="tarjeta flex flex-wrap items-center justify-between gap-3 p-3">
        <div className="min-w-0 space-y-1">
          <Resumen r={r} />
          {r.revision?.publicado !== undefined && <p className="text-xs text-tenue">{r.revision.publicado ? t("publicado", { fecha: fecha(r.revision.publicado) }) : t("sinBuild")}</p>}
        </div>
        <div className="flex flex-wrap gap-2">
          {importantes.length > 0 && <button type="button" className="boton boton-primario" disabled={r.trabajando} onClick={() => pedir(importantes)}>{t("arreglar", { n: importantes.length })}</button>}
          <BotonRevisar r={r} instalado={instalado} revisar={revisar} />
        </div>
      </div>
      {r.revision && FALLOS.filter((f) => f in r.revision!.fallos).map((f) => <Aviso key={f} tipo="alerta">{t(`fallo.${f}`)}</Aviso>)}
      {r.revision && (
        <>
          <div className="flex flex-wrap gap-2" role="group" aria-label={t("filtro")}>
            {FILTROS.map((f) => (
              <button key={f} type="button" className="opcion" aria-pressed={filtro === f} onClick={() => setElegido(f)}>
                {t(`filtros.${f}`)}<span className="tabular-nums opacity-70">{cuenta[f]}</span>
              </button>
            ))}
          </div>
          {cuenta[filtro] === 0 ? <p className="text-sm text-tenue">{t(`nada.${filtro}`)}</p>
            : filtro === "arreglados" ? <Arreglados lista={r.revision.arreglados} />
            : (
              <>
                {filtro !== "descartados" && <p className="text-xs text-tenue">{t("sonSenales")}</p>}
                <ul className="space-y-2">
                  {pagina.map((p) => <Fila key={p.id} p={p} primera={r.revision!.primera} ocupado={r.trabajando} pedir={() => pedir([p])} decidir={(m) => decidir(p, m)} />)}
                </ul>
                {botones}
              </>
            )}
        </>
      )}
    </div>
  );
}

function Arreglados({ lista }: { lista: Revision["arreglados"] }) {
  const t = useTranslations("shadySeguridad");
  const fecha = useFecha();
  const { pagina, botones } = usePaginado(lista, [8, 6]);
  return (
    <>
      <ul className="space-y-2">
        {pagina.map((a) => (
          <li key={a.id} className="tarjeta flex flex-wrap items-center justify-between gap-2 p-3 text-sm">
            <span>{t(`clase.${a.clase}.titulo`, { nombre: a.nombre })}</span>
            <time className="text-xs text-emerald-300" dateTime={a.hasta}>{t("arreglado", { fecha: fecha(a.hasta) })}</time>
          </li>
        ))}
      </ul>
      {botones}
    </>
  );
}

function Fila({ p, primera, ocupado, pedir, decidir }: { p: Problema; primera: string; ocupado: boolean; pedir: () => void; decidir: (motivo: string | null) => Promise<void> }) {
  const t = useTranslations("shadySeguridad");
  const fecha = useFecha();
  const [guardando, setGuardando] = useState(false);
  const marcar = async (motivo: string | null) => { setGuardando(true); await decidir(motivo); setGuardando(false); };
  const bloqueado = guardando || ocupado;
  return (
    <li className="tarjeta flex flex-col gap-3 p-3 sm:flex-row sm:items-start sm:justify-between">
      <div className="min-w-0 space-y-1">
        <p className="break-words text-sm font-medium">
          {p.descartado && <span className={`mr-2 rounded px-1.5 py-0.5 text-[11px] ${COLOR[p.nivel]}`}>{t(`filtros.${p.nivel}`)}</span>}
          {t(`clase.${p.clase}.titulo`, { nombre: p.paquete?.nombre ?? "" })}
          {p.desde > primera && !p.descartado && <span className="ml-2 text-xs font-normal text-cyan-300">{t("nuevo")}</span>}
        </p>
        <p className="text-sm text-tenue">{t(`clase.${p.clase}.pasa`)}</p>
        <p className="text-sm">{t(`clase.${p.clase}.hacer`)}</p>
        {p.reabierto && <p className="text-xs text-amber-300">{t("reabierto")}</p>}
        {p.descartado && <p className="text-xs text-tenue">{t("dejado", { motivo: t(`motivo.${p.descartado.motivo}`), fecha: fecha(p.descartado.fecha) })}</p>}
        {p.paquete && <Versiones paquete={p.paquete} />}
        <Lugares p={p} />
      </div>
      <div className="flex shrink-0 flex-wrap items-center gap-2 sm:flex-col sm:items-end">
        {p.descartado ? <button type="button" className="boton text-sm" disabled={bloqueado} onClick={() => void marcar(null)}>{t("reabrir")}</button> : (
          <>
            {loArreglaLaIA(p)
              ? <button type="button" className="boton text-sm" onClick={pedir}>{t("pedirlo")}</button>
              : <button type="button" className="boton text-sm" disabled={bloqueado} onClick={() => void marcar("rotada")}>{t("motivo.rotada")}</button>}
            <select className="pastilla" aria-label={t("resolver")} value="" disabled={bloqueado} onChange={(e) => void marcar(e.target.value)}>
              <option value="" disabled>{t("resolver")}</option>
              {MOTIVOS.filter((m) => m !== "rotada" || (p.tipo === "clave" && loArreglaLaIA(p))).map((m) => <option key={m} value={m}>{t(`motivo.${m}`)}</option>)}
            </select>
          </>
        )}
      </div>
    </li>
  );
}

function Versiones({ paquete }: { paquete: NonNullable<Problema["paquete"]> }) {
  const t = useTranslations("shadySeguridad");
  return (
    <div className="space-y-0.5 text-xs text-tenue">
      {paquete.versiones.map((v) => <p key={v.version} className="tabular-nums">{v.arreglo ? t("version", { version: v.version, arreglo: v.arreglo }) : t("sinArreglo", { version: v.version })}</p>)}
      <p>{[t("avisos", { n: paquete.avisos.length, cvss: paquete.avisos[0]?.cvss ?? 0 }) + ".", !paquete.directa && t("indirecta"), paquete.dev && t("desarrollo")].filter(Boolean).join(" ")}</p>
    </div>
  );
}

function Lugares({ p }: { p: Problema }) {
  const t = useTranslations("shadySeguridad");
  return (
    <details className="text-xs text-tenue">
      <summary className="cursor-pointer py-1">{t("donde", { n: p.lugares.length })}</summary>
      <ul className="mt-1 max-h-48 space-y-0.5 overflow-y-auto overscroll-contain">
        {p.lugares.map((l, i) => (
          <li key={i} className="break-all font-mono">{l.archivo}{l.linea ? `:${l.linea}` : ""}{l.sigue === false && <span className="font-sans"> · {t("soloHistoria")}</span>}</li>
        ))}
      </ul>
      <p className="mt-2 break-words"><span className="font-medium">{t("tecnico")}:</span> {p.texto}</p>
      {p.paquete && <p className="mt-1 break-words font-mono">{p.paquete.avisos.slice(0, 10).map((a) => a.id).join(", ")}</p>}
    </details>
  );
}
