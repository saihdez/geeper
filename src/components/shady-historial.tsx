"use client";
/**
 * La barra izquierda de ShadyAI (como Codex y Claude): conversación nueva, buscar, plugins, fijados,
 * proyectos (las tareas de cada repo) y recientes, con «…» para fijar, renombrar y borrar. Y la vista de
 * Plugins: las skills y los conectores que pueden usar Claude Code y Codex.
 */
import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { pedir, postJson } from "./comun";

const patch = (url: string, cuerpo: unknown) => pedir(url, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify(cuerpo) });

export interface ResumenCharla { id: string; titulo: string; creada: string; actualizada: string; fijada: boolean; motor: string; mensajes: number }
export interface Marca { fijada?: boolean; titulo?: string }
export interface TareaLista { id: string; repo: string; estado: "trabajando" | "lista" | "error" | "integrada" | "descartada"; pedido: string; creada?: string; ayudantes?: number }
export type Vista = { tipo: "nueva" } | { tipo: "charla"; id: string } | { tipo: "tarea"; id: string } | { tipo: "plugins" };

interface Elemento { tipo: "charla" | "tarea"; id: string; titulo: string; cuando: string; fijada: boolean; repo?: string; estado?: TareaLista["estado"] }

const PUNTO: Record<TareaLista["estado"], string> = {
  trabajando: "bg-sky-400 animate-pulse motion-reduce:animate-none",
  lista: "bg-emerald-400",
  error: "bg-red-400",
  integrada: "bg-white/25",
  descartada: "bg-white/15",
};
/** Hoy, ayer, esta semana, antes (pura): el id de «historial.<id>». */
export function grupoFecha(iso: string, ahora = new Date()): "hoy" | "ayer" | "semana" | "antes" {
  const d = new Date(iso);
  const inicio = new Date(ahora.getFullYear(), ahora.getMonth(), ahora.getDate()).getTime();
  const t = d.getTime();
  if (t >= inicio) return "hoy";
  if (t >= inicio - 86_400_000) return "ayer";
  if (t >= inicio - 6 * 86_400_000) return "semana";
  return "antes";
}

/** Todo el historial en una lista: charlas y tareas, con sus marcas (pura). */
export function elementosHistorial(charlas: ResumenCharla[], tareas: TareaLista[], marcas: Record<string, Marca>, sinNombre = "Cambio sin nombre"): Elemento[] {
  const deCharlas = charlas.map((c): Elemento => ({ tipo: "charla", id: c.id, titulo: c.titulo, cuando: c.actualizada, fijada: c.fijada }));
  const deTareas = tareas.map((t): Elemento => ({
    tipo: "tarea", id: t.id, titulo: marcas[t.id]?.titulo ?? (t.pedido.replace(/\s+/g, " ").trim().slice(0, 60) || sinNombre),
    cuando: t.creada ?? "", fijada: !!marcas[t.id]?.fijada, repo: t.repo, estado: t.estado,
  }));
  return [...deCharlas, ...deTareas].sort((a, b) => b.cuando.localeCompare(a.cuando));
}

export function useHistorial() {
  const [charlas, setCharlas] = useState<ResumenCharla[]>([]);
  const [marcas, setMarcas] = useState<Record<string, Marca>>({});
  const [tareas, setTareas] = useState<TareaLista[]>([]);
  const recargar = useCallback(async () => {
    await Promise.all([
      pedir<{ charlas: ResumenCharla[]; marcas: Record<string, Marca> }>("/api/shady/charlas").then((r) => { setCharlas(r.charlas); setMarcas(r.marcas); }, () => {}),
      pedir<{ tareas: TareaLista[] }>("/api/shady/tareas").then((r) => setTareas(r.tareas), () => {}),
    ]);
  }, []);
  useEffect(() => {
    const primera = setTimeout(() => void recargar(), 0);
    // Las tareas cambian de estado solas: se mira cada 10 s.
    const reloj = setInterval(() => void recargar(), 10_000);
    return () => { clearTimeout(primera); clearInterval(reloj); };
  }, [recargar]);
  return { charlas, tareas, marcas, recargar };
}

function Icono({ d, className = "size-4" }: { d: string; className?: string }) {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className={`shrink-0 ${className}`} aria-hidden="true"><path d={d} /></svg>;
}
const D = {
  nueva: "M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z",
  buscar: "M21 21l-4.3-4.3M11 18a7 7 0 1 1 0-14 7 7 0 0 1 0 14Z",
  plugins: "M9 3v4M15 3v4M7 7h10v5a5 5 0 0 1-10 0Zm5 10v4",
  carpeta: "M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z",
  flecha: "M9 6l6 6-6 6",
  puntos: "M5 12h.01M12 12h.01M19 12h.01",
};

const FILA = "group flex w-full min-w-0 items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-sm transition-colors [@media(hover:hover)_and_(pointer:fine)]:hover:bg-white/[.06] aria-[current=true]:bg-white/[.09]";

export function BarraShady({ vista, ir, repos, historial }: {
  vista: Vista;
  ir: (v: Vista) => void;
  repos: string[];
  historial: ReturnType<typeof useHistorial>;
}) {
  const t = useTranslations("shady.historial");
  const [buscando, setBuscando] = useState(false);
  const [busqueda, setBusqueda] = useState("");
  const [cerrados, setCerrados] = useState<Record<string, boolean>>({ proyectos: false });
  const [error, setError] = useState<string | null>(null);
  const elementos = useMemo(() => elementosHistorial(historial.charlas, historial.tareas, historial.marcas, t("sinNombre")), [historial.charlas, historial.tareas, historial.marcas, t]);
  const q = busqueda.trim().toLowerCase();
  const encontrados = q ? elementos.filter((e) => `${e.titulo} ${e.repo ?? ""}`.toLowerCase().includes(q)) : [];
  const fijados = elementos.filter((e) => e.fijada);
  const charlas = elementos.filter((e) => e.tipo === "charla" && !e.fijada);
  const porRepo = repos.map((r) => [r, elementos.filter((e) => e.tipo === "tarea" && e.repo === r && !e.fijada)] as const).filter(([, l]) => l.length > 0);
  const grupos = new Map<ReturnType<typeof grupoFecha>, Elemento[]>();
  for (const c of charlas) { const g = grupoFecha(c.cuando); grupos.set(g, [...(grupos.get(g) ?? []), c]); }

  const accion = async (fn: () => Promise<unknown>) => {
    setError(null);
    try { await fn(); } catch (e) { setError(e instanceof Error ? e.message : String(e)); }
    await historial.recargar();
  };
  const actual = (e: Elemento) => vista.tipo === e.tipo && "id" in vista && vista.id === e.id;
  const fila = (e: Elemento) => (
    <FilaHistorial key={`${e.tipo}:${e.id}`} e={e} actual={actual(e)} abrir={() => ir({ tipo: e.tipo, id: e.id })}
      fijar={() => accion(() => patch(e.tipo === "charla" ? `/api/shady/charlas/${e.id}` : `/api/shady/marcas/${e.id}`, { fijada: !e.fijada }))}
      renombrar={(titulo) => accion(() => patch(e.tipo === "charla" ? `/api/shady/charlas/${e.id}` : `/api/shady/marcas/${e.id}`, { titulo }))}
      borrar={() => accion(async () => {
        if (e.tipo === "charla") await pedir(`/api/shady/charlas/${e.id}`, { method: "DELETE" });
        else { await postJson(`/api/shady/tareas/${e.id}/borrar`, {}); await pedir(`/api/shady/marcas/${e.id}`, { method: "DELETE" }); }
        if (actual(e)) ir({ tipo: "nueva" });
      })} />
  );
  const seccion = (clave: string, titulo: string, contenido: React.ReactNode) => (
    <div key={clave} className="pt-3">
      <button type="button" className="flex w-full items-center gap-1 px-2.5 pb-1 text-xs font-medium text-tenue" aria-expanded={!cerrados[clave]}
        onClick={() => setCerrados((c) => ({ ...c, [clave]: !c[clave] }))}>
        {titulo}
        <Icono d={D.flecha} className={`size-3 transition-transform duration-150 ${cerrados[clave] ? "" : "rotate-90"}`} />
      </button>
      {!cerrados[clave] && contenido}
    </div>
  );

  return (
    <nav aria-label={t("nav")} className="flex h-full min-h-0 flex-col">
      <div className="space-y-0.5">
        <button type="button" className={FILA} aria-current={vista.tipo === "nueva"} onClick={() => ir({ tipo: "nueva" })}><Icono d={D.nueva} />{t("nueva")}</button>
        <button type="button" className={FILA} aria-expanded={buscando} onClick={() => { setBuscando((b) => !b); setBusqueda(""); }}><Icono d={D.buscar} />{t("buscar")}</button>
        {buscando && (
          <div className="px-1 pb-1">
            <label className="sr-only" htmlFor="buscar-historial">{t("buscarEtiqueta")}</label>
            <input id="buscar-historial" autoFocus className="campo w-full py-1.5 text-base sm:text-sm" placeholder={t("buscarPlaceholder")} value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)} onKeyDown={(e) => { if (e.key === "Escape") { setBuscando(false); setBusqueda(""); } }} />
          </div>
        )}
        <button type="button" className={FILA} aria-current={vista.tipo === "plugins"} onClick={() => ir({ tipo: "plugins" })}><Icono d={D.plugins} />{t("plugins")}</button>
      </div>
      <div className="mt-1 min-h-0 flex-1 overflow-y-auto overscroll-contain pb-4">
        {q ? (
          <div className="pt-3">
            <p className="px-2.5 pb-1 text-xs font-medium text-tenue">{encontrados.length ? t("resultados", { n: encontrados.length }) : t("nada")}</p>
            {encontrados.map(fila)}
          </div>
        ) : (
          <>
            {fijados.length > 0 && seccion("fijados", t("fijados"), fijados.map(fila))}
            {porRepo.length > 0 && seccion("proyectos", t("proyectos"), porRepo.map(([r, lista]) => (
              <div key={r}>
                <button type="button" className={`${FILA} text-tenue`} aria-expanded={!cerrados[`repo:${r}`]} onClick={() => setCerrados((c) => ({ ...c, [`repo:${r}`]: !c[`repo:${r}`] }))}>
                  <Icono d={D.carpeta} /><span className="truncate">{r}</span><span className="ml-auto text-xs">{lista.length}</span>
                </button>
                {!cerrados[`repo:${r}`] && <div className="pl-3">{lista.map(fila)}</div>}
              </div>
            )))}
            {[...grupos].map(([g, lista]) => seccion(g, t(g), lista.map(fila)))}
            {!elementos.length && <p className="px-2.5 pt-4 text-xs text-tenue">{t("vacio")}</p>}
          </>
        )}
        {error && <p className="px-2.5 pt-2 text-xs text-naranja">{error}</p>}
      </div>
    </nav>
  );
}

function FilaHistorial({ e, actual, abrir, fijar, renombrar, borrar }: {
  e: Elemento; actual: boolean; abrir: () => void; fijar: () => void; renombrar: (t: string) => void; borrar: () => void;
}) {
  const t = useTranslations("shady.historial");
  const [menu, setMenu] = useState(false);
  const [editando, setEditando] = useState(false);
  const [confirmar, setConfirmar] = useState(false);
  const [titulo, setTitulo] = useState(e.titulo);
  const id = useId();
  const caja = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!menu) return;
    const fuera = (ev: PointerEvent) => { if (!caja.current?.contains(ev.target as Node)) { setMenu(false); setConfirmar(false); } };
    const tecla = (ev: KeyboardEvent) => { if (ev.key === "Escape") { setMenu(false); setConfirmar(false); } };
    window.addEventListener("pointerdown", fuera);
    window.addEventListener("keydown", tecla);
    return () => { window.removeEventListener("pointerdown", fuera); window.removeEventListener("keydown", tecla); };
  }, [menu]);

  if (editando) {
    return (
      <form className="px-1 py-0.5" onSubmit={(ev) => { ev.preventDefault(); setEditando(false); if (titulo.trim() && titulo.trim() !== e.titulo) renombrar(titulo.trim()); }}>
        <label className="sr-only" htmlFor={`${id}-t`}>{t("nuevoNombre")}</label>
        <input id={`${id}-t`} autoFocus className="campo w-full py-1 text-base sm:text-sm" value={titulo} maxLength={120} onChange={(ev) => setTitulo(ev.target.value)}
          onBlur={() => { setEditando(false); setTitulo(e.titulo); }} onKeyDown={(ev) => { if (ev.key === "Escape") { setEditando(false); setTitulo(e.titulo); } }} />
      </form>
    );
  }
  const vivo = e.estado === "trabajando" || e.estado === "lista";
  return (
    <div ref={caja} className="relative">
      <button type="button" className={`${FILA} pr-8`} aria-current={actual} onClick={abrir}
        title={e.estado ? `${e.titulo} · ${t(`estado.${e.estado}`)}` : e.titulo}>
        {e.estado && <span className={`size-1.5 shrink-0 rounded-full ${PUNTO[e.estado]}`} aria-label={t(`estado.${e.estado}`)} />}
        <span className={`truncate ${e.estado && !vivo ? "text-tenue" : ""}`}>{e.titulo}</span>
      </button>
      <button type="button" aria-label={t("opciones", { titulo: e.titulo })} aria-expanded={menu} aria-controls={id}
        className={`absolute right-1 top-1/2 grid size-6 -translate-y-1/2 place-items-center rounded-md text-tenue hover:bg-white/10 hover:text-white ${menu || actual ? "opacity-100" : "opacity-100 [@media(hover:hover)_and_(pointer:fine)]:opacity-0 [@media(hover:hover)_and_(pointer:fine)]:group-hover:opacity-100 [@media(hover:hover)_and_(pointer:fine)]:focus-visible:opacity-100"}`}
        onClick={() => { setMenu((m) => !m); setConfirmar(false); }}>
        <Icono d={D.puntos} className="size-4" />
      </button>
      {menu && (
        <div id={id} role="menu" className="aviso-entra absolute right-0 top-full z-40 mt-1 w-52 origin-top-right overflow-hidden rounded-xl border border-white/10 bg-panel p-1 text-sm shadow-2xl">
          {confirmar ? (
            <div className="space-y-2 p-2">
              <p className="text-xs">{e.tipo === "tarea" && e.estado !== "integrada" && e.estado !== "descartada" ? t("borrarTarea") : t("borrarHistorial")}</p>
              <div className="flex gap-1.5">
                <button type="button" role="menuitem" className="boton boton-peligro px-2 py-1 text-xs" onClick={() => { setMenu(false); borrar(); }}>{t("siBorrar")}</button>
                <button type="button" role="menuitem" className="boton px-2 py-1 text-xs" onClick={() => setConfirmar(false)}>{t("no")}</button>
              </div>
            </div>
          ) : (
            <>
              <button type="button" role="menuitem" className="block w-full rounded-lg px-2.5 py-1.5 text-left hover:bg-white/[.06]" onClick={() => { setMenu(false); fijar(); }}>{e.fijada ? t("quitarFijado") : t("fijar")}</button>
              <button type="button" role="menuitem" className="block w-full rounded-lg px-2.5 py-1.5 text-left hover:bg-white/[.06]" onClick={() => { setMenu(false); setTitulo(e.titulo); setEditando(true); }}>{t("renombrar")}</button>
              <button type="button" role="menuitem" className="block w-full rounded-lg px-2.5 py-1.5 text-left text-red-300 hover:bg-white/[.06]" onClick={() => setConfirmar(true)}>{t("borrar")}</button>
            </>
          )}
        </div>
      )}
    </div>
  );
}

interface Skill { nombre: string; descripcion: string; de: string[] }
interface Conector { nombre: string; conectado: boolean | null; de: string }

/** Plugins: las skills y los conectores que ShadyAI puede usar al cambiar un repo. */
export function VistaPlugins() {
  const t = useTranslations("shady.plugins");
  const [datos, setDatos] = useState<{ skills: Skill[]; conectores: Conector[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filtro, setFiltro] = useState<"todo" | "conectores" | "skills">("todo");
  const [q, setQ] = useState("");
  const [todas, setTodas] = useState(false);
  useEffect(() => { void pedir<{ skills: Skill[]; conectores: Conector[] }>("/api/shady/complementos").then(setDatos, (e: unknown) => setError(e instanceof Error ? e.message : String(e))); }, []);
  const buscado = q.trim().toLowerCase();
  const conectores = (datos?.conectores ?? []).filter((c) => !buscado || c.nombre.toLowerCase().includes(buscado));
  const skills = (datos?.skills ?? []).filter((s) => !buscado || `${s.nombre} ${s.descripcion}`.toLowerCase().includes(buscado));
  const TOPE = 24;
  const skillsVisibles = todas || buscado ? skills : skills.slice(0, TOPE);
  const inicial = (n: string) => n.replace(/^[^a-z0-9]+/i, "").charAt(0).toUpperCase() || "·";
  return (
    <div className="mx-auto w-full max-w-4xl space-y-6 py-2">
      <div className="space-y-1">
        <h2 className="text-2xl font-semibold tracking-tight">{t("titulo")}</h2>
        <p className="text-sm text-tenue">{t("intro")}</p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <label className="sr-only" htmlFor="buscar-plugins">{t("buscarEtiqueta")}</label>
        <input id="buscar-plugins" className="campo min-w-0 flex-1 basis-60 text-base sm:text-sm" placeholder={t("buscar")} value={q} onChange={(e) => setQ(e.target.value)} />
        <div role="radiogroup" aria-label={t("filtro")} className="segmentado shrink-0">
          {([["todo", t("todo")], ["conectores", t("conectores")], ["skills", t("skills")]] as const).map(([v, texto]) => (
            <button key={v} type="button" role="radio" aria-checked={filtro === v} className="segmento" onClick={() => setFiltro(v)}>{texto}</button>
          ))}
        </div>
      </div>
      {error && <p className="text-sm text-naranja">{error}</p>}
      {!datos && !error && <p className="text-sm text-tenue">{t("revisando")}</p>}
      {datos && filtro !== "skills" && (
        <section className="space-y-2">
          <h3 className="text-sm font-semibold">{t("conectores")} <span className="font-normal text-tenue">· {conectores.length}</span></h3>
          {conectores.length === 0 ? <p className="text-sm text-tenue">{buscado ? t("sinConectoresNombre") : t("sinConectores")}</p> : (
            <ul className="grid gap-x-6 sm:grid-cols-2">
              {conectores.map((c) => (
                <li key={`${c.de}:${c.nombre}`} className="flex items-center gap-3 border-b border-white/[.06] py-2.5">
                  <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-white/[.06] text-sm font-semibold">{inicial(c.nombre)}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium">{c.nombre}</span>
                    <span className="block text-xs text-tenue">{t("conector", { de: c.de })}</span>
                  </span>
                  {c.conectado !== null && <span className={`text-xs ${c.conectado ? "text-verde" : "text-naranja"}`}>{c.conectado ? t("conectado") : t("noConecta")}</span>}
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
      {datos && filtro !== "conectores" && (
        <section className="space-y-2">
          <h3 className="text-sm font-semibold">{t("skills")} <span className="font-normal text-tenue">· {skills.length}</span></h3>
          {skills.length === 0 ? <p className="text-sm text-tenue">{buscado ? t("sinSkillsTexto") : t("sinSkills")}</p> : (
            <ul className="grid gap-x-6 sm:grid-cols-2">
              {skillsVisibles.map((s) => (
                <li key={s.nombre} className="flex items-start gap-3 border-b border-white/[.06] py-2.5">
                  <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-white/[.06] text-sm font-semibold">{inicial(s.nombre)}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium">{s.nombre}</span>
                    <span className="line-clamp-2 text-xs text-tenue">{s.descripcion || t("sinDescripcion")}</span>
                    <span className="block text-[11px] text-tenue/80">{t("skill", { de: s.de.join(" · ") })}</span>
                  </span>
                </li>
              ))}
            </ul>
          )}
          {!buscado && skills.length > TOPE && (
            <button type="button" className="text-sm text-enlace" onClick={() => setTodas((v) => !v)}>{todas ? t("mostrarMenos") : t("mostrarTodas", { n: skills.length })}</button>
          )}
        </section>
      )}
    </div>
  );
}
