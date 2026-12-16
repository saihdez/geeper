"use client";
/**
 * Los menús de la barra de ShadyAI, como los de Claude: el del modelo (modelo, esfuerzo, Ultracode y modo
 * rápido en una sola pastilla) y el de cómo trabaja al cambiar un repo (Manual, Editar, Plan, Automático).
 */
import { useEffect, useId, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { PERMISOS, type Permisos } from "@/lib/shady/texto";
import type { useContextoShady } from "./shady-contexto";

type Ajustes = ReturnType<typeof useContextoShady>["ajustes"];
type Nivel = Ajustes["nivel"];
export interface OpcionModelo { id: string; nombre: string; apagado?: boolean }

/** «Claude Code con Opus» → «Opus»; «Nemotron Ultra (el más capaz, gratis)» → «Nemotron Ultra». */
export function nombreCorto(nombre: string): string {
  return nombre.replace(/\s*\([^)]*\)\s*$/, "").replace(/^Claude Code (con|with) /, "").replace(/^(Automático|Automatic): /, "") || nombre;
}

/** Un botón-pastilla que abre un menú hacia arriba; se cierra con Escape, al tocar fuera o al elegir. */
function Desplegable({ etiqueta, boton, children, ancho = "w-72" }: {
  etiqueta: string; boton: React.ReactNode; ancho?: string;
  children: (cerrar: () => void) => React.ReactNode;
}) {
  const [abierto, setAbierto] = useState(false);
  const caja = useRef<HTMLDivElement>(null);
  const id = useId();
  useEffect(() => {
    if (!abierto) return;
    const fuera = (e: PointerEvent) => { if (!caja.current?.contains(e.target as Node)) setAbierto(false); };
    const tecla = (e: KeyboardEvent) => { if (e.key === "Escape") setAbierto(false); };
    document.addEventListener("pointerdown", fuera);
    document.addEventListener("keydown", tecla);
    return () => { document.removeEventListener("pointerdown", fuera); document.removeEventListener("keydown", tecla); };
  }, [abierto]);
  return (
    <div ref={caja} className="relative">
      <button type="button" className="pastilla flex items-center gap-1" aria-haspopup="true" aria-expanded={abierto} aria-controls={id} aria-label={etiqueta} title={etiqueta}
        onClick={() => setAbierto((a) => !a)}>
        {boton}
      </button>
      {abierto && (
        <div id={id} role="group" aria-label={etiqueta}
          className={`tarjeta absolute bottom-full right-0 z-30 mb-2 ${ancho} max-w-[calc(100vw-2rem)] max-sm:fixed max-sm:inset-x-3 max-sm:bottom-28 max-sm:mb-0 max-sm:w-auto max-sm:max-w-none origin-bottom-right p-1.5 text-sm shadow-xl motion-safe:animate-[menu-entra_150ms_var(--ease-out)]`}>
          {children(() => setAbierto(false))}
        </div>
      )}
    </div>
  );
}

function Titulo({ children }: { children: React.ReactNode }) {
  return <p className="px-2.5 pb-1 pt-1.5 text-xs font-medium text-tenue">{children}</p>;
}

function Fila({ elegido, onClick, children, disabled, derecha }: { elegido?: boolean; onClick: () => void; children: React.ReactNode; disabled?: boolean; derecha?: React.ReactNode }) {
  return (
    <button type="button" disabled={disabled} aria-pressed={elegido} onClick={onClick}
      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left hover:bg-[rgb(var(--tinta)/.08)] disabled:opacity-40 disabled:hover:bg-transparent">
      <span className="min-w-0 flex-1">{children}</span>
      {derecha}
      {elegido && <Marca />}
    </button>
  );
}

function Marca() {
  return <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="shrink-0 text-[var(--color-acento)]" aria-hidden="true"><path d="m3 8.5 3.2 3L13 4.5" /></svg>;
}

function Interruptor({ activo, cambiar, etiqueta, disabled }: { activo: boolean; cambiar: (v: boolean) => void; etiqueta: string; disabled?: boolean }) {
  return (
    <button type="button" role="switch" aria-checked={activo} aria-label={etiqueta} disabled={disabled} onClick={() => cambiar(!activo)}
      className={`relative h-5 w-9 shrink-0 rounded-full transition-colors duration-150 disabled:opacity-40 ${activo ? "bg-[var(--color-acento)]" : "bg-[rgb(var(--tinta)/.2)]"}`}>
      <span className={`absolute left-0 top-0.5 size-4 rounded-full bg-white shadow transition-transform duration-150 ease-[var(--ease-out)] ${activo ? "translate-x-[1.125rem]" : "translate-x-0.5"}`} />
    </button>
  );
}

const Rayo = () => <svg width="12" height="12" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M9 1 3 9h4l-1 6 6-8H8l1-6Z" /></svg>;

/** Sin mayúsculas ni acentos, para buscar «qwen», «Opus» o «rapido» como sea que se escriba. */
export function normalizar(texto: string): string {
  return texto.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

/** Los grupos con sólo los modelos cuyo nombre (o su grupo) tiene todas las palabras buscadas. */
export function filtrarModelos(grupos: [string, OpcionModelo[]][], consulta: string): [string, OpcionModelo[]][] {
  const palabras = normalizar(consulta).split(/\s+/).filter(Boolean);
  if (!palabras.length) return grupos;
  return grupos
    .map(([g, o]): [string, OpcionModelo[]] => [g, o.filter((m) => { const texto = normalizar(`${m.nombre} ${m.id} ${g}`); return palabras.every((p) => texto.includes(p)); })])
    .filter(([, o]) => o.length > 0);
}

const TEXTO_BUSCAR = { es: { buscar: "Buscar un modelo", nada: "Ningún modelo se llama así." }, en: { buscar: "Search a model", nada: "No model matches that name." } };

/** La lista de modelos con su buscador arriba (empieza vacío cada vez que se abre el menú). */
function ListaModelos({ grupos, valor, elegir }: { grupos: [string, OpcionModelo[]][]; valor: string; elegir: (id: string) => void }) {
  const tx = TEXTO_BUSCAR[useLocale().startsWith("en") ? "en" : "es"];
  const [consulta, setConsulta] = useState("");
  const campo = useRef<HTMLInputElement>(null);
  // Con ratón se escribe directo; en el teléfono no se abre el teclado hasta tocar el campo.
  useEffect(() => { if (matchMedia("(pointer: fine)").matches) campo.current?.focus(); }, []);
  const vistos = filtrarModelos(grupos, consulta);
  const primero = vistos.flatMap(([, o]) => o).find((o) => !o.apagado);
  return (
    <>
      <div className="mb-1 flex items-center gap-2 rounded-lg bg-[rgb(var(--tinta)/.06)] px-2.5">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" className="shrink-0 text-tenue" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
        <input ref={campo} type="text" value={consulta} onChange={(e) => setConsulta(e.target.value)} placeholder={tx.buscar} aria-label={tx.buscar}
          onKeyDown={(e) => { if (e.key === "Enter" && primero) { e.preventDefault(); elegir(primero.id); } }}
          className="h-8 w-full min-w-0 bg-transparent text-base outline-none placeholder:text-tenue sm:text-sm" />
      </div>
      <div className="max-h-[min(24rem,50dvh)] overflow-y-auto overscroll-contain">
        {vistos.length === 0 && <p className="px-2.5 py-3 text-xs text-tenue">{tx.nada}</p>}
        {vistos.map(([grupo, opciones]) => (
          <div key={grupo}>
            <Titulo>{grupo}</Titulo>
            {opciones.map((o) => (
              <Fila key={o.id} elegido={o.id === valor} disabled={o.apagado} onClick={() => elegir(o.id)}>
                <span className="block truncate">{nombreCorto(o.nombre)}</span>
                {nombreCorto(o.nombre) !== o.nombre && <span className="block truncate text-xs text-tenue">{o.nombre}</span>}
              </Fila>
            ))}
          </div>
        ))}
      </div>
    </>
  );
}

/** El modelo, su esfuerzo (con Ultracode si es Claude Code) y el modo rápido, en un solo menú. */
export function MenuModelo({ valor, grupos, cambiar, ajustes, ultracode, etiqueta }: {
  valor: string; grupos: [string, OpcionModelo[]][]; cambiar: (id: string) => void; ajustes: Ajustes; etiqueta: string;
  /** Sólo al cambiar un repo con Claude Code. */
  ultracode?: { activo: boolean; cambiar: (v: boolean) => void } | null;
}) {
  const t = useTranslations("shady.menu");
  const tNivel = useTranslations("shady.contexto");
  const [vista, setVista] = useState<"modelos" | "esfuerzo">("modelos");
  const todos = grupos.flatMap(([, o]) => o);
  const actual = todos.find((o) => o.id === valor);
  const nombreNivel = (n: Nivel) => (n ? tNivel(`niveles.${n}`) : tNivel("nivelAuto"));
  return (
    <Desplegable etiqueta={etiqueta} ancho="w-80" boton={
      <>
        {ajustes.rapido && <span className="text-[var(--color-acento)]"><Rayo /></span>}
        <span className="truncate">{nombreCorto(actual?.nombre ?? valor)}</span>
        {(ajustes.niveles.length > 0 || ultracode?.activo) && <span className="text-tenue">{ultracode?.activo ? "Ultracode" : nombreNivel(ajustes.nivel)}</span>}
      </>
    }>
      {(cerrar) => vista === "esfuerzo" ? (
        <div>
          <button type="button" className="flex w-full items-center gap-1 rounded-lg px-2 py-1 text-xs text-tenue hover:bg-[rgb(var(--tinta)/.08)]" onClick={() => setVista("modelos")}>
            <svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M10 3 5 8l5 5" /></svg>
            {t("esfuerzo")}
          </button>
          <p className="px-2.5 pb-1.5 pt-1 text-xs text-tenue">{t("esfuerzoAyuda")}</p>
          <Fila elegido={!ajustes.nivel} onClick={() => { ajustes.cambiarNivel(undefined); cerrar(); }}>{tNivel("nivelAuto")}</Fila>
          {ajustes.niveles.map((n) => (
            <Fila key={n} elegido={ajustes.nivel === n} onClick={() => { ajustes.cambiarNivel(n); cerrar(); }}
              derecha={n === "medium" ? <span className="rounded-full bg-[rgb(var(--tinta)/.1)] px-1.5 text-[10px] text-tenue">{t("recomendado")}</span>
                : n === "max" ? <span className="rounded-full bg-amber-400/15 px-1.5 text-[10px] text-amber-300">{t("maxAviso")}</span> : null}>
              {nombreNivel(n)}
            </Fila>
          ))}
          {ultracode && (
            <div className="mt-1 flex items-center gap-3 border-t border-borde px-2.5 pb-1 pt-2">
              <div className="min-w-0 flex-1">
                <p>Ultracode</p>
                <p className="text-xs text-tenue">{t("ultracodeAyuda")}</p>
              </div>
              <Interruptor activo={ultracode.activo} cambiar={ultracode.cambiar} etiqueta="Ultracode" />
            </div>
          )}
        </div>
      ) : (
        <div>
          <ListaModelos grupos={grupos} valor={valor} elegir={(id) => { cambiar(id); cerrar(); }} />
          {(ajustes.niveles.length > 0 || ultracode) && (
            <div className="mt-1 border-t border-borde pt-1">
              <Fila onClick={() => setVista("esfuerzo")} derecha={
                <span className="flex items-center gap-1 text-xs text-tenue">{ultracode?.activo ? "Ultracode" : nombreNivel(ajustes.nivel)}
                  <svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="m6 3 5 5-5 5" /></svg>
                </span>}>
                {t("esfuerzo")}
              </Fila>
            </div>
          )}
          <div className="mt-1 border-t border-borde pt-1">
            <Titulo>{t("rapido")}</Titulo>
            <div className="flex items-center gap-3 px-2.5 pb-1.5">
              <div className="min-w-0 flex-1">
                <p>{t("rapidoActivar")}</p>
                <p className="text-xs text-tenue">{ajustes.puedeRapido ? t("rapidoAyuda") : t("rapidoNo")}</p>
              </div>
              <Interruptor activo={ajustes.rapido} cambiar={ajustes.cambiarRapido} etiqueta={t("rapidoActivar")} disabled={!ajustes.puedeRapido} />
            </div>
          </div>
        </div>
      )}
    </Desplegable>
  );
}

const ICONO_PERMISO: Record<Permisos, React.ReactNode> = {
  manual: <path d="M5.5 8V3.8a1 1 0 0 1 2 0V7m0-.5V2.8a1 1 0 0 1 2 0V7m0-.2V3.8a1 1 0 0 1 2 0v5.4c0 2.7-1.8 4.8-4.4 4.8-1.6 0-2.6-.8-3.4-2.1L2.4 9.4a1 1 0 0 1 1.7-1l1.4 1.4" />,
  edits: <path d="M6 4.5 2.5 8 6 11.5M10 4.5 13.5 8 10 11.5" />,
  plan: <path d="M3 3.5h10M3 6.5h10M3 9.5h6M3 12.5h4" />,
  auto: <path d="M9 1.5 3.5 9h4L7 14.5 12.5 7h-4l.5-5.5Z" />,
};
const ORDEN_PERMISOS: Permisos[] = ["manual", "edits", "plan", "auto"];

/** Cómo trabaja el agente al cambiar un repo, con su ícono y qué hace cada modo. */
export function MenuPermisos({ valor, cambiar }: { valor: Permisos; cambiar: (p: Permisos) => void }) {
  const t = useTranslations("shady.estado");
  const icono = (p: Permisos) => <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" className="shrink-0" aria-hidden="true">{ICONO_PERMISO[p]}</svg>;
  return (
    <Desplegable etiqueta={t("permisosEtiqueta")} ancho="w-80" boton={<>{icono(valor)}<span className="truncate">{t(`permisos.${valor}`)}</span></>}>
      {(cerrar) => (
        <div>
          <Titulo>{t("permisosEtiqueta")}</Titulo>
          {ORDEN_PERMISOS.filter((p) => (PERMISOS as readonly string[]).includes(p)).map((p) => (
            <button key={p} type="button" aria-pressed={valor === p} onClick={() => { cambiar(p); cerrar(); }}
              className="flex w-full items-start gap-2.5 rounded-lg px-2.5 py-2 text-left hover:bg-[rgb(var(--tinta)/.08)]">
              <span className="mt-0.5 text-tenue">{icono(p)}</span>
              <span className="min-w-0 flex-1">
                <span className="block">{t(`permisos.${p}`)}</span>
                <span className="block text-xs text-tenue">{t(`permisosAyuda.${p}`)}</span>
              </span>
              {valor === p && <span className="mt-1"><Marca /></span>}
            </button>
          ))}
        </div>
      )}
    </Desplegable>
  );
}
