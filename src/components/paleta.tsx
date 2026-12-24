"use client";
/**
 * Buscador de acciones (Ctrl+K o ⌘K, o la lupa de la barra): se escribe lo que se
 * quiere hacer («quitar silencios», «cambiar a 16:9», «renderizar») y se ejecuta sin buscar el botón.
 * Idea de la paleta de comandos de PdfCraft. Las páginas suman sus acciones con useAccionesPaleta.
 */
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useId, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useTranslations } from "next-intl";
import { DESTINOS } from "@/lib/destinos";
import { useTextoDestino } from "@/i18n/destinos";
import { componiendo } from "@/lib/teclado";

export interface AccionPaleta {
  id: string;
  titulo: string;
  /** Sección del listado: «Este proyecto», «Ir a»… */
  grupo: string;
  /** Otras palabras con las que alguien podría buscarla (sinónimos). */
  palabras?: string;
  /** Explicación corta debajo del título. */
  detalle?: string;
  /** Si se pide confirmación antes de ejecutarla. */
  confirmar?: string;
  deshabilitada?: boolean;
  hacer: () => void | Promise<unknown>;
}

// ---- Registro de acciones (fuera de React para que cualquier página las sume).
const registradas = new Map<string, AccionPaleta[]>();
const oyentes = new Set<() => void>();
let instantanea: AccionPaleta[] = [];
function avisar() {
  instantanea = [...registradas.values()].flat();
  for (const o of oyentes) o();
}
const suscribir = (o: () => void) => {
  oyentes.add(o);
  return () => void oyentes.delete(o);
};
const VACIO: AccionPaleta[] = [];

/** Lo visible de una lista de acciones (sin `hacer`): si no cambia, no hace falta avisar a la paleta. */
export function firmaAcciones(acciones: AccionPaleta[]): string {
  return JSON.stringify(acciones.map(({ id, titulo, grupo, palabras, detalle, confirmar, deshabilitada }) => [id, titulo, grupo, palabras, detalle, confirmar, deshabilitada]));
}

/** Suma acciones a la paleta mientras el componente esté montado. */
export function useAccionesPaleta(clave: string, acciones: AccionPaleta[]) {
  const ref = useRef(acciones);
  useEffect(() => {
    ref.current = acciones;
  });
  // Sólo se vuelve a registrar (y a repintar la paleta) si cambia lo que se ve, no en cada render.
  const firma = firmaAcciones(acciones);
  useEffect(() => {
    // Se envuelven para llamar siempre a la versión más nueva (los cierres cambian en cada render).
    registradas.set(clave, ref.current.map((a, i) => ({ ...a, hacer: () => ref.current[i]?.hacer() })));
    avisar();
  }, [clave, firma]);
  useEffect(() => () => {
    registradas.delete(clave);
    avisar();
  }, [clave]);
}

/** Las acciones que las páginas registraron ahora mismo (el chat del asistente las ofrece y las ejecuta). */
export function useAccionesRegistradas(): AccionPaleta[] {
  return useSyncExternalStore(suscribir, () => instantanea, () => VACIO);
}

const normalizar = (t: string) => t.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");

/** Todas las palabras buscadas tienen que aparecer (en cualquier orden); el título pesa más. */
export function filtrar(acciones: AccionPaleta[], consulta: string): AccionPaleta[] {
  const partes = normalizar(consulta).split(/\s+/).filter(Boolean);
  if (partes.length === 0) return acciones;
  return acciones
    .map((a) => {
      const titulo = normalizar(a.titulo);
      const todo = `${titulo} ${normalizar(a.palabras ?? "")} ${normalizar(a.grupo)}`;
      if (!partes.every((p) => todo.includes(p))) return null;
      const puntos = partes.reduce((n, p) => n + (titulo.startsWith(p) ? 3 : titulo.includes(p) ? 2 : 0), 0);
      return { a, puntos };
    })
    .filter((x): x is { a: AccionPaleta; puntos: number } => x !== null)
    .sort((x, y) => y.puntos - x.puntos)
    .map((x) => x.a);
}

/** `claseBoton` cambia cómo se ve la lupa (en el panel de la izquierda va sin el empuje a la derecha). */
/** `campo`: la caja ancha «Buscar… Ctrl K» del encabezado; si no, la lupa redonda del menú en el teléfono. */
export function Paleta({ claseBoton = "ml-auto", campo = false }: { claseBoton?: string; campo?: boolean } = {}) {
  const router = useRouter();
  const t = useTranslations("paleta");
  const texto = useTextoDestino();
  const propias = useSyncExternalStore(suscribir, () => instantanea, () => VACIO);
  const [abierta, setAbierta] = useState(false);
  const [consulta, setConsulta] = useState("");
  const [activa, setActiva] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const dialogo = useRef<HTMLDialogElement>(null);
  const boton = useRef<HTMLButtonElement>(null);
  // En el encabezado, la ventana sale del mismo campo: arriba, centrada sobre él.
  const [ancla, setAncla] = useState<{ top: number; left: number; ancho: number } | null>(null);
  const idLista = useId();

  const todas = useMemo<AccionPaleta[]>(() => [
    ...propias,
    ...DESTINOS.map((r) => ({ id: `ir:${r.ruta}`, ...texto(r), grupo: t("irA"), hacer: () => router.push(r.ruta) })),
    { id: "catalogo-web", titulo: t("catalogo"), palabras: t("catalogoPalabras"), grupo: t("irA"), hacer: () => router.push("/negocios/marketing?traer=1") },
  ], [propias, router, texto, t]);
  const lista = useMemo(() => filtrar(todas, consulta), [todas, consulta]);

  const abrir = useCallback(() => {
    const r = campo ? boton.current?.getBoundingClientRect() : undefined;
    if (r && r.width > 0) {
      const ancho = Math.min(640, innerWidth - 32);
      setAncla({ top: Math.max(8, r.top - 4), left: Math.min(Math.max(16, r.left + r.width / 2 - ancho / 2), innerWidth - ancho - 16), ancho });
    } else setAncla(null);
    setConsulta("");
    setActiva(0);
    setError(null);
    setAbierta(true);
  }, [campo]);
  const cerrar = useCallback(() => setAbierta(false), []);

  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        if (abierta) cerrar();
        else abrir();
      }
    };
    window.addEventListener("keydown", tecla);
    return () => window.removeEventListener("keydown", tecla);
  }, [abierta, abrir, cerrar]);

  // Al bajar con las flechas, la opción activa no se sale de la vista.
  useEffect(() => {
    if (abierta) document.getElementById(`${idLista}-${activa}`)?.scrollIntoView({ block: "nearest" });
  }, [abierta, activa, idLista]);

  useEffect(() => {
    const d = dialogo.current;
    if (!d) return;
    if (abierta && !d.open) d.showModal();
    if (!abierta && d.open) d.close();
  }, [abierta]);

  async function ejecutar(a: AccionPaleta | undefined) {
    if (!a || a.deshabilitada) return;
    if (a.confirmar && !confirm(a.confirmar)) return;
    cerrar();
    try {
      await a.hacer();
    } catch (e) {
      // Las acciones del proyecto muestran su propio aviso; esto cubre las demás.
      setError(e instanceof Error ? e.message : String(e));
      setAbierta(true);
    }
  }

  function teclas(e: React.KeyboardEvent) {
    if (componiendo(e)) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiva((i) => Math.min(lista.length - 1, i + 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiva((i) => Math.max(0, i - 1));
    } else if (e.key === "Enter") {
      e.preventDefault();
      void ejecutar(lista[activa]);
    }
  }

  function listaAcciones() {
    return (
      <ul id={idLista} role="listbox" aria-label={t("acciones")} className="overflow-auto overscroll-contain p-1.5 [scrollbar-width:thin]">
        {lista.length === 0 && <li className="px-4 py-3 text-sm text-tenue">{t("nada", { consulta })}</li>}
        {lista.map((a, i) => {
          const titulo = i === 0 || lista[i - 1]!.grupo !== a.grupo ? a.grupo : null;
          return (
            <li key={a.id} role="presentation">
              {titulo && <p className="px-2.5 pb-1 pt-2.5 text-[11px] font-semibold uppercase tracking-wide text-tenue" aria-hidden>{titulo}</p>}
              <div id={`${idLista}-${i}`} role="option" aria-selected={i === activa} aria-disabled={a.deshabilitada || undefined}
                onMouseMove={() => setActiva(i)} onClick={() => void ejecutar(a)}
                className={`cursor-pointer rounded-lg px-2.5 py-2 ${i === activa ? "bg-[rgb(var(--tinta)/.08)]" : ""} ${a.deshabilitada ? "cursor-not-allowed opacity-50" : ""}`}>
                <span className="text-sm">{a.titulo}</span>
                {a.detalle && <span className="block text-xs text-tenue">{a.detalle}</span>}
              </div>
            </li>
          );
        })}
      </ul>
    );
  }

  return (
    <>
      {campo ? (
        <button ref={boton} type="button" onClick={abrir} title={t("buscarAtajo")} aria-keyshortcuts="Control+K Meta+K"
          className={`${claseBoton} flex h-9 w-full items-center gap-2 rounded-[10px] bg-[rgb(var(--tinta)/.06)] px-3 text-sm text-tenue transition-[background-color,color] duration-150 [transition-timing-function:var(--ease-out)] [@media(hover:hover)_and_(pointer:fine)]:hover:bg-[rgb(var(--tinta)/.1)] [@media(hover:hover)_and_(pointer:fine)]:hover:text-[var(--color-texto)]`}>
          <svg viewBox="0 0 24 24" aria-hidden="true" className="h-4 w-4 shrink-0 fill-none stroke-current" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
            <circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" />
          </svg>
          <span className="flex-1 truncate text-left">{t("buscar")}…</span>
          <kbd suppressHydrationWarning className="shrink-0 rounded border border-borde px-1.5 font-sans text-[11px] leading-5">{typeof navigator !== "undefined" && /Mac/.test(navigator.platform) ? "⌘K" : "Ctrl K"}</kbd>
        </button>
      ) : (
      <button type="button" onClick={abrir} aria-label={t("buscar")} title={t("buscarAtajo")}
        className={`${claseBoton} flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-borde text-tenue transition hover:bg-white/5 hover:text-white`}
        aria-keyshortcuts="Control+K Meta+K">
        <svg viewBox="0 0 24 24" aria-hidden="true" className="h-[18px] w-[18px] fill-none stroke-current" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
          <circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" />
        </svg>
      </button>
      )}
      <dialog ref={dialogo} onClose={cerrar} onClick={(e) => { if (e.target === e.currentTarget) cerrar(); }}
        aria-label={t("buscar")}
        style={ancla ? { position: "fixed", margin: 0, top: ancla.top, left: ancla.left, width: ancla.ancho } : undefined}
        className="ventana ventana-arriba mt-[12vh] w-[min(40rem,calc(100vw-2rem))] overflow-hidden">
        {abierta && (
          <div className="flex max-h-[min(70vh,34rem)] flex-col">
            <div className="flex items-center gap-2.5 border-b border-[rgb(var(--tinta)/.08)] px-4">
              <svg viewBox="0 0 24 24" aria-hidden="true" className="h-[18px] w-[18px] shrink-0 fill-none stroke-current text-tenue" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
                <circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" />
              </svg>
            <input autoFocus className="h-12 w-full bg-transparent text-base outline-none placeholder:text-tenue"
              placeholder={t("placeholder")}
              value={consulta} onKeyDown={teclas}
              onChange={(e) => { setConsulta(e.target.value); setActiva(0); }}
              role="combobox" aria-expanded aria-controls={idLista} aria-autocomplete="list"
              aria-activedescendant={lista[activa] ? `${idLista}-${activa}` : undefined} />
            </div>
            {error && <p className="border-b border-red-800 bg-red-950/50 px-4 py-2 text-sm" role="alert">{error}</p>}
            {listaAcciones()}
            <p className="border-t border-[rgb(var(--tinta)/.08)] px-4 py-2 text-[11px] text-tenue">{t("teclas")}</p>
          </div>
        )}
      </dialog>
    </>
  );
}
