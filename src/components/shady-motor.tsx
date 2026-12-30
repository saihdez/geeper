"use client";
/**
 * Con qué modelos se puede cambiar un repo en ShadyAI: los grupos del menú y la espera mientras el servicio
 * se actualiza y todavía no ofrece el elegido.
 */
import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import type { useNombreMotor } from "@/i18n/shady";
import { CATALOGO_CLAUDE, CLAUDE_POR_DEFECTO, porCapacidad, presentar } from "@/servicios/shady/duenos";
import { esSinCensura } from "@/servicios/shady/enrutador";
import type { ResumenModelo } from "@/servicios/shady/rendimiento";
import { esModeloDeEstaPc, MODELOS_CLAUDE } from "@/servicios/shady/texto";

export interface Estado { version?: number; trabajando?: boolean; repos: string[]; nube: boolean; local: boolean; claude: boolean; codex?: boolean; modelos?: { id: string; nombre: string; grupo?: string; contexto?: number }[];
  /** Nemotron y los modelos de esta PC que sirven para cambiar código (hace falta Codex instalado, sin sesión). */
  codigo?: string[];
  /** Modelos nuevos (Claude, ChatGPT, NVIDIA, Hugging Face) que la persona todavía no vio. */
  nuevosModelos?: number;
  /** Reglas de «Lo aprendido» que esperan el «sí» de la persona. */
  porConfirmar?: number;
  /** Cómo ha rendido cada modelo (src/servicios/shady/rendimiento.ts). */
  rendimiento?: Record<string, ResumenModelo> }

/** Durante la actualización un servicio antiguo puede anunciar un GGUF sólo en charla.
 * Conserva el pedido en esta vista hasta que el servidor acepte el mismo modelo en Coding. */
export function useEsperaModelo(estado: Estado | null, modelo: string) {
  const t = useTranslations("shady.cambios");
  const cancelar = useTranslations("shady.charla");
  const pendiente = useRef<((listo: boolean) => void) | null>(null);
  const [esperando, setEsperando] = useState(false);
  const deCatalogo = modelo.startsWith("nvidia:") || (modelo.startsWith("claude-") && !(MODELOS_CLAUDE as readonly string[]).includes(modelo));
  const requiere = modelo.startsWith("gguf:") ? 46 : deCatalogo ? 52 : 0;
  // La v53 ofrece Ultra en el catálogo pero aún usa el conector que corta la espera.
  const esperaUltra = modelo === "nemotron-ultra" && !!estado && (estado.version ?? 0) < 54;
  const listo = !esperaUltra && ((estado?.version ?? 0) >= requiere || !!estado?.codigo?.includes(modelo));
  useEffect(() => {
    if (listo) pendiente.current?.(true);
  }, [listo]);
  useEffect(() => () => pendiente.current?.(false), [modelo]);
  async function esperarModelo() {
    if (listo) return true;
    if (pendiente.current) return false;
    setEsperando(true);
    const continuar = await new Promise<boolean>((resolver) => { pendiente.current = resolver; });
    pendiente.current = null;
    setEsperando(false);
    return continuar;
  }
  const espera = esperando && (
    <div role="status" className="px-2 py-1 text-xs text-tenue">
      {t(esperaUltra ? "ultraPendiente" : "modeloPendiente")}{" "}
      <button type="button" className="text-enlace" onClick={() => pendiente.current?.(false)}>{cancelar("cancelarEspera")}</button>
    </div>
  );
  return { esperarModelo, espera };
}

/** Nemotron y los modelos de esta PC que cambian código. */
export function gratisCambio(estado: Estado) {
  // El servicio 44 ya acepta LM Studio, pero aún no sabe cargar GGUF para código.
  const actualizando = (estado.version ?? 0) >= 44 && (estado.version ?? 0) < 46 && !!estado.codigo?.length;
  const disponibles = (estado.modelos ?? []).filter((m) => estado.codigo?.includes(m.id)
    || (estado.codigo?.includes("nemotron-ultra") && m.id.startsWith("nvidia:"))
    || (actualizando && /^(lms|gguf):/.test(m.id) && esSinCensura(m.id)));
  return disponibles;
}

/** Los modelos para cambiar un repo: Claude Code, Codex con los modelos de ChatGPT, Nemotron y los de esta PC. */
export function gruposCambio(estado: Estado, t: (k: "grupoClaude" | "grupoCodex" | "grupoNemotron" | "grupoPc") => string, nombreMotor: ReturnType<typeof useNombreMotor>, idioma: "es" | "en"): [string, { id: string; nombre: string }[]][] {
  const deChatgpt = estado.codex ? (estado.modelos ?? []).filter((m) => m.id.startsWith("chatgpt:")) : [];
  const gratis = porCapacidad(gratisCambio(estado)).map((m) => {
    const opcion = presentar(m, idioma);
    if (!m.id.startsWith("nvidia:")) return opcion;
    return { ...opcion, detalle: idioma === "es" ? "NVIDIA recibe el código" : "NVIDIA receives the code" };
  });
  const claude = ["auto", ...CATALOGO_CLAUDE.map(c => c.alias)].map(id => presentar({
    // El servicio manda la versión de cada uno («Claude Opus 5.6»); el automático usa la de Opus.
    id, nombre: estado.modelos?.find((m) => m.id === `claude:${id === "auto" ? CLAUDE_POR_DEFECTO : id}`)?.nombre ?? nombreMotor(`claude-${id as (typeof MODELOS_CLAUDE)[number]}`),
  }, idioma));
  for (const m of estado.modelos ?? []) {
    if (m.id.startsWith("claude:claude-") && !claude.some(c => c.id === m.id.slice(7))) {
      claude.push(presentar({ id: m.id.slice(7), nombre: m.nombre }, idioma));
    }
  }
  const grupo = (titulo: string, lista: typeof gratis): [string, { id: string; nombre: string }[]][] => (lista.length ? [[titulo, lista]] : []);
  return [
    ...(estado.claude ? grupo(t("grupoClaude"), claude) : []),
    ...(deChatgpt.length ? [[t("grupoCodex"), porCapacidad(deChatgpt).map((m) => presentar(m, idioma, undefined, deChatgpt))] as [string, { id: string; nombre: string }[]]] : []),
    ...grupo(t("grupoNemotron"), gratis.filter((m) => !esModeloDeEstaPc(m.id))),
    ...grupo(t("grupoPc"), gratis.filter((m) => esModeloDeEstaPc(m.id))),
  ];
}
