"use client";
/**
 * El autocompletado de «/» en el campo de ShadyAI: al empezar un mensaje con «/» aparece la lista de skills,
 * se filtra con lo que escribes y se elige con ↑↓ y Enter o Tab (Esc la cierra).
 */
import { useEffect, useId, useMemo, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { pedir } from "./comun";

export interface SkillCorta { nombre: string; resumen: string | null; descripcion: string; manual: boolean }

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

/**
 * Las skills que coinciden, en este orden: el nombre empieza igual, el nombre lo contiene, o una palabra de
 * su frase empieza así («/revis» encuentra «Revisar…»).
 */
export function filtrarSkills(skills: SkillCorta[], q: string, max = 8): SkillCorta[] {
  if (!q) return skills.slice(0, max);
  const palabra = new RegExp(`(^|[^\\p{L}\\p{N}])${q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`, "iu");
  const nivel = (s: SkillCorta) => s.nombre.startsWith(q) ? 0 : s.nombre.includes(q) ? 1 : q.length >= 3 && palabra.test(s.resumen ?? s.descripcion) ? 2 : 3;
  return skills.map((s) => ({ s, n: nivel(s) })).filter((x) => x.n < 3).sort((a, b) => a.n - b.n).slice(0, max).map((x) => x.s);
}

export function useMenuSkills(texto: string, cambiar: (v: string) => void) {
  const t = useTranslations("shady.compositor");
  const idioma = useLocale();
  const id = useId();
  const q = consultaSlash(texto);
  const [skills, setSkills] = useState<SkillCorta[] | null>(null);
  // La elegida vuelve a la primera cuando cambia lo escrito.
  const [eleccion, setEleccion] = useState({ q: "", i: 0 });
  const [cerrada, setCerrada] = useState<string | null>(null);
  useEffect(() => { if (q !== null && !skills) void cargarSkills().then(setSkills); }, [q, skills]);
  const lista = useMemo(() => (q === null || !skills ? [] : filtrarSkills(skills, q)), [q, skills]);
  const activa = eleccion.q === q ? eleccion.i : 0;
  const setActiva = (f: (a: number) => number) => setEleccion({ q: q ?? "", i: f(activa) });
  const abierto = q !== null && cerrada !== texto && (skills === null || lista.length > 0);
  const elegir = (s: SkillCorta) => cambiar(`/${s.nombre} `);

  /** true si la tecla fue del menú (y no hay que enviar el mensaje). */
  function alTeclear(e: React.KeyboardEvent<HTMLTextAreaElement>): boolean {
    if (!abierto || lista.length === 0) return false;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      setActiva((a) => (a + (e.key === "ArrowDown" ? 1 : lista.length - 1)) % lista.length);
      return true;
    }
    if ((e.key === "Enter" && !e.shiftKey) || e.key === "Tab") {
      e.preventDefault();
      elegir(lista[activa] ?? lista[0]!);
      return true;
    }
    if (e.key === "Escape") { e.preventDefault(); setCerrada(texto); return true; }
    return false;
  }

  const atributos = {
    role: "combobox" as const,
    "aria-expanded": abierto,
    "aria-controls": abierto ? id : undefined,
    "aria-autocomplete": "list" as const,
    "aria-activedescendant": abierto && lista[activa] ? `${id}-${activa}` : undefined,
  };

  const menu = abierto ? (
    <div className="absolute inset-x-0 bottom-full z-30 mb-2 overflow-hidden rounded-xl border border-borde bg-panel shadow-xl">
      <p className="border-b border-white/[.06] px-3 py-1.5 text-[11px] text-tenue">{skills ? t("skillsAyuda") : t("skillsCargando")}</p>
      {skills && (
        <ul id={id} role="listbox" aria-label={t("skillsEtiqueta")} className="max-h-72 overflow-y-auto py-1">
          {lista.map((s, i) => (
            <li
              key={s.nombre}
              id={`${id}-${i}`}
              role="option"
              aria-selected={i === activa}
              className={`flex min-h-11 cursor-pointer flex-col justify-center px-3 py-1.5 ${i === activa ? "bg-white/[.08]" : ""}`}
              onMouseDown={(e) => { e.preventDefault(); elegir(s); }}
              onMouseEnter={() => setActiva(() => i)}
            >
              <span className="flex items-baseline gap-2 text-sm">
                <span className="font-medium">/{s.nombre}</span>
                {s.manual && <span className="text-[11px] text-tenue">{t("skillsAPedido")}</span>}
              </span>
              <span className="truncate text-xs text-tenue">{(idioma.startsWith("es") && s.resumen) || s.descripcion}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  ) : null;

  return { menu, alTeclear, atributos };
}
