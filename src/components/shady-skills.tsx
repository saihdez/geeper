"use client";
/**
 * El menú de «/» en el campo de ShadyAI, como el de Claude Code: al empezar un mensaje con «/» aparecen, por
 * secciones, las acciones (Contexto, Modelo, Personalizar, Configuración) y tus skills. Se filtra al escribir
 * y se elige con ↑↓ y Enter o Tab (Esc lo cierra). Una acción se hace al momento; una skill queda escrita
 * («/nombre ») para que sigas con tu pedido.
 */
import { useEffect, useId, useMemo, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { comandoPack, elementosPack, esConector, type EstadoPacks } from "@/lib/shady/packs";
import { pedir } from "./comun";

export interface SkillCorta { nombre: string; resumen: string | null; descripcion: string; manual: boolean; conector?: boolean }

export const GRUPOS_ACCION = ["contexto", "modelo", "personalizar", "configuracion"] as const;
export type GrupoAccion = (typeof GRUPOS_ACCION)[number];

/** Una acción del menú: `comando` es lo que se escribe después de «/» (p. ej. «compact»). */
export interface AccionBarra {
  comando: string;
  grupo: GrupoAccion;
  titulo: string;
  detalle?: string;
  /** Texto a la derecha (p. ej. el modelo elegido). */
  valor?: string;
  hacer: () => void;
}

let cache: Promise<SkillCorta[]> | null = null;
function cargarSkills(): Promise<SkillCorta[]> {
  cache ??= pedir<{ skills: SkillCorta[] }>("/api/shady/complementos?solo=skills").then((r) => r.skills, () => { cache = null; return []; });
  return cache;
}

/** Lo que se está escribiendo después de «/», si el mensaje es sólo eso (sin espacio todavía). */
export function consultaSlash(texto: string): string | null {
  const m = texto.match(/^\/([\w:-]*)$/);
  return m ? m[1]!.toLowerCase() : null;
}

const conPalabra = (q: string) => new RegExp(`(^|[^\\p{L}\\p{N}])${q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`, "iu");

/**
 * Las skills que coinciden, en este orden: el nombre empieza igual, el nombre lo contiene, o una palabra de
 * su frase empieza así («/revis» encuentra «Revisar…»).
 */
export function filtrarSkills(skills: SkillCorta[], q: string, max = 8): SkillCorta[] {
  if (!q) return skills.slice(0, max);
  const palabra = conPalabra(q);
  const nivel = (s: SkillCorta) => s.nombre.startsWith(q) ? 0 : s.nombre.includes(q) ? 1 : q.length >= 3 && palabra.test(s.resumen ?? s.descripcion) ? 2 : 3;
  return skills.map((s) => ({ s, n: nivel(s) })).filter((x) => x.n < 3).sort((a, b) => a.n - b.n).slice(0, max).map((x) => x.s);
}

/** Las acciones que coinciden: por su comando o por una palabra de su título («/resu» encuentra «Resumir…»). */
export function filtrarAcciones<A extends Pick<AccionBarra, "comando" | "titulo">>(acciones: A[], q: string): A[] {
  if (!q) return acciones;
  const palabra = conPalabra(q);
  return acciones.filter((a) => a.comando.includes(q) || palabra.test(a.titulo));
}

type Opcion = { tipo: "accion"; accion: AccionBarra } | { tipo: "skill"; skill: SkillCorta };
const grupoDe = (o: Opcion) => (o.tipo === "accion" ? o.accion.grupo : "skills");

export function useMenuBarra(texto: string, cambiar: (v: string) => void, acciones: AccionBarra[], conectores = false) {
  const t = useTranslations("shady.compositor");
  const idioma = useLocale();
  const tPacks = useTranslations("shady.packs");
  const id = useId();
  const q = consultaSlash(texto);
  const [skills, setSkills] = useState<SkillCorta[] | null>(null);
  // La elegida vuelve a la primera cuando cambia lo escrito.
  const [eleccion, setEleccion] = useState({ q: "", i: 0 });
  const [cerrada, setCerrada] = useState<string | null>(null);
  // Volver de Packs monta otro compositor. Solo las skills externas usan la caché de la ventana.
  const mostrar = q !== null;
  useEffect(() => {
    if (!mostrar || skills) return;
    let vigente = true;
    void Promise.all([cargarSkills(), pedir<EstadoPacks>("/api/shady/packs").catch(() => null)]).then(([otras, packs]) => {
      if (!vigente) return;
      const accesos = elementosPack.filter((id) => packs?.instalados.includes(id)).map((id) => ({
        nombre: comandoPack(id), manual: true, resumen: null, conector: esConector(id),
        descripcion: (esConector(id) ? tPacks("conector") + " · " : "") + tPacks(`items.${id}`),
      }));
      setSkills([...accesos, ...otras.filter((s) => !accesos.some((a) => a.nombre === s.nombre))]);
    });
    return () => { vigente = false; };
  }, [mostrar, skills, tPacks]);
  const opciones = useMemo<Opcion[]>(() => {
    if (q === null) return [];
    const orden = (a: AccionBarra) => GRUPOS_ACCION.indexOf(a.grupo);
    const accs = filtrarAcciones(acciones, q).sort((a, b) => orden(a) - orden(b)).map((accion): Opcion => ({ tipo: "accion", accion }));
    const sks = skills ? filtrarSkills(conectores ? skills : skills.filter((s) => !s.conector), q, q ? 12 : skills.length).map((skill): Opcion => ({ tipo: "skill", skill })) : [];
    return [...accs, ...sks];
  }, [q, skills, acciones, conectores]);
  const activa = eleccion.q === q ? Math.min(eleccion.i, Math.max(opciones.length - 1, 0)) : 0;
  const mover = (i: number) => setEleccion({ q: q ?? "", i });
  const abierto = q !== null && cerrada !== texto && (opciones.length > 0 || skills === null);

  function elegir(o: Opcion) {
    if (o.tipo === "skill") return cambiar(`/${o.skill.nombre} `);
    cambiar("");
    o.accion.hacer();
  }

  /** true si la tecla fue del menú (y no hay que enviar el mensaje). */
  function alTeclear(e: React.KeyboardEvent<HTMLTextAreaElement>): boolean {
    if (!abierto || opciones.length === 0) return false;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      mover((activa + (e.key === "ArrowDown" ? 1 : opciones.length - 1)) % opciones.length);
      return true;
    }
    if ((e.key === "Enter" && !e.shiftKey) || e.key === "Tab") {
      e.preventDefault();
      elegir(opciones[activa] ?? opciones[0]!);
      return true;
    }
    if (e.key === "Escape") { e.preventDefault(); setCerrada(texto); return true; }
    return false;
  }

  // Mantiene a la vista la opción elegida con el teclado.
  useEffect(() => {
    if (abierto) document.getElementById(`${id}-${activa}`)?.scrollIntoView({ block: "nearest" });
  }, [abierto, activa, id]);

  const atributos = {
    role: "combobox" as const,
    "aria-expanded": abierto,
    "aria-controls": abierto ? id : undefined,
    "aria-autocomplete": "list" as const,
    "aria-activedescendant": abierto && opciones[activa] ? `${id}-${activa}` : undefined,
  };

  function menuAcciones() {
    return abierto ? (
      <div className="absolute inset-x-0 bottom-full z-30 mb-2 overflow-hidden rounded-xl border border-borde bg-panel shadow-xl">
        <p className="border-b border-white/[.06] px-3 py-1.5 text-[11px] text-tenue">{t("skillsAyuda")}</p>
        <ul id={id} role="listbox" aria-label={t("skillsEtiqueta")} className="max-h-80 overflow-y-auto overscroll-contain py-1">
          {opciones.map((o, i) => {
            const grupo = grupoDe(o);
            const encabezado = i === 0 || grupoDe(opciones[i - 1]!) !== grupo
              ? <li role="presentation" className="px-3 pb-1 pt-2 text-[11px] font-medium text-tenue">{t(`menu.${grupo}`)}</li> : null;
            return (
              <FilaMenu key={o.tipo === "accion" ? `a:${o.accion.comando}` : `s:${o.skill.nombre}`} encabezado={encabezado}
                id={`${id}-${i}`} activa={i === activa} alElegir={() => elegir(o)} alPasar={() => mover(i)}
                nombre={o.tipo === "accion" ? o.accion.titulo : `/${o.skill.nombre}`}
                detalle={o.tipo === "accion" ? o.accion.detalle ?? `/${o.accion.comando}` : (idioma.startsWith("es") && o.skill.resumen) || o.skill.descripcion}
                derecha={o.tipo === "accion" ? o.accion.valor : o.skill.manual ? t("skillsAPedido") : undefined} />
            );
          })}
          {skills === null && <li role="presentation" className="px-3 py-2 text-xs text-tenue">{t("skillsCargando")}</li>}
        </ul>
      </div>
    ) : null;
  }
  const menu = menuAcciones();

  return { menu, alTeclear, atributos };
}

function FilaMenu({ encabezado, id, activa, alElegir, alPasar, nombre, detalle, derecha }: {
  encabezado: React.ReactNode; id: string; activa: boolean; alElegir: () => void; alPasar: () => void; nombre: string; detalle?: string; derecha?: string;
}) {
  return (
    <>
      {encabezado}
      <li id={id} role="option" aria-selected={activa} onMouseDown={(e) => { e.preventDefault(); alElegir(); }} onMouseEnter={alPasar}
        className={`mx-1 flex min-h-11 cursor-pointer items-center gap-3 rounded-lg px-2 py-1.5 ${activa ? "bg-white/[.08]" : ""}`}>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm">{nombre}</span>
          {detalle && <span className="block truncate text-xs text-tenue">{detalle}</span>}
        </span>
        {derecha && <span className="shrink-0 text-[11px] text-tenue">{derecha}</span>}
      </li>
    </>
  );
}
