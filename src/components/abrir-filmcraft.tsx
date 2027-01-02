"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { graficosNativos } from "@/lib/filmcraft-proyecto";
import { pedir } from "./comun";
import { FaltaApp, useAppCraft } from "./instalar-app";
import { ruta } from "@/lib/web";

interface Manifiesto {
  nombre: string; base: string; otio: string; srt: string | null; medios: { nombre: string; bytes: number; existe: boolean }[];
  avisos?: string[]; graficos?: number;
}

const MAX = 512 * 1024 * 1024;
const MB = (b: number) => `${Math.round(b / 1048576)} MB`;
/** Intentos de pasar los gráficos a nativos (cada uno pide a FilmCraft que guarde). */
const INTENTOS = 5;

/** Pulsa Ctrl+letra (⌘ en Mac) en el lienzo de una app de Media, que es del mismo origen. */
export function pulsarAtajo(w: Window & typeof globalThis, lienzo: HTMLCanvasElement, letra: string) {
  const mac = /Mac|iPhone|iPad/.test(navigator.platform);
  const codigo = letra.toUpperCase().charCodeAt(0);
  const o = { key: letra, code: `Key${letra.toUpperCase()}`, keyCode: codigo, which: codigo, ctrlKey: !mac, metaKey: mac, bubbles: true, cancelable: true };
  lienzo.dispatchEvent(new w.KeyboardEvent("keydown", o));
  lienzo.dispatchEvent(new w.KeyboardEvent("keyup", o));
}

/** Le pide a FilmCraft que guarde: no tiene otra forma de pedírselo. Lo que guarda llega por `filmcraft:save`. */
function pedirGuardado(marco: HTMLIFrameElement | null) {
  const w = marco?.contentWindow as (Window & typeof globalThis) | null | undefined;
  const lienzo = w?.document.querySelector("canvas");
  if (w && lienzo) pulsarAtajo(w, lienzo, "s");
}

/**
 * «Abrir en FilmCraft»: FilmCraft (la de Media) a pantalla completa con el proyecto ya cargado. Le manda
 * cada medio y después la línea de tiempo (filmcraft-host.ts), con cada texto, subtítulo, la marca y la
 * tarjeta final como gráficos aparte. FilmCraft sólo los dibuja como gráficos nativos, que su .otio no
 * crea: por eso, ya importado, se le pide que guarde, se pasan a nativos (filmcraft-proyecto.ts) y se abre
 * ese proyecto. Lo que guarda o exporta después queda en la carpeta del proyecto. Si FilmCraft no está, la
 * instala aquí mismo.
 */
export function AbrirEnFilmcraft({ proyectoId }: { proyectoId: string }) {
  const t = useTranslations("editor.abrirFilmcraft");
  const marco = useRef<HTMLIFrameElement>(null);
  const estadoApp = useAppCraft("filmcraft");
  const instalada = Boolean(estadoApp.app?.instalada);
  const [estado, setEstado] = useState(() => t("preparando"));
  const [avisos, setAvisos] = useState<string[]>([]);
  const [guardados, setGuardados] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const sucio = useRef(false);
  const enviado = useRef(false);
  /** Mientras se pasan los gráficos a nativos: lo que FilmCraft guarda es para eso, no para la carpeta. */
  const convirtiendo = useRef<{ m: Manifiesto; intentos: number; espera?: ReturnType<typeof setTimeout> } | null>(null);

  useEffect(() => {
    const salir = (e: BeforeUnloadEvent) => { if (sucio.current) e.preventDefault(); };
    addEventListener("beforeunload", salir);
    return () => removeEventListener("beforeunload", salir);
  }, []);

  useEffect(() => {
    if (!instalada) return;
    const mandar = (name: string, bytes: ArrayBuffer) =>
      marco.current?.contentWindow?.postMessage({ type: "filmcraft:open", name, bytes }, location.origin, [bytes]);

    async function cargar() {
      const m = await pedir<Manifiesto>(`/api/proyectos/${proyectoId}/filmcraft`);
      const faltan: string[] = [];
      const lista = m.medios.filter((x) => {
        if (!x.existe) faltan.push(t("faltaCarpeta", { nombre: x.nombre }));
        else if (x.bytes > MAX) faltan.push(t("pesaMucho", { nombre: x.nombre, mb: MB(x.bytes) }));
        return x.existe && x.bytes <= MAX;
      });
      for (const [i, x] of lista.entries()) {
        setEstado(t("mandando", { i: i + 1, total: lista.length, nombre: x.nombre }));
        const r = await fetch(`/api/proyectos/${proyectoId}/filmcraft/archivo?nombre=${encodeURIComponent(x.nombre)}`);
        if (!r.ok) { faltan.push(t("noSeLeyo", { nombre: x.nombre })); continue; }
        mandar(x.nombre, await r.arrayBuffer());
      }
      // La línea de tiempo va después de los medios: FilmCraft enlaza cada clip con el archivo de su nombre.
      mandar(`${m.base}.otio`, new TextEncoder().encode(m.otio).buffer as ArrayBuffer);
      if (m.srt) mandar(`${m.base}.srt`, new TextEncoder().encode(m.srt).buffer as ArrayBuffer);
      setAvisos([...faltan, ...(m.avisos ?? [])]);
      if (m.graficos) {
        setEstado(t("armando"));
        convirtiendo.current = { m, intentos: 0 };
        otroIntento();
      } else listo(m);
    }

    const listo = (m: Manifiesto) =>
      setEstado(t("abierto", { nombre: m.nombre }));

    /** Otro pedido de guardado, un poco después (la importación puede no haber terminado). */
    function otroIntento() {
      const c = convirtiendo.current;
      if (!c) return;
      clearTimeout(c.espera);
      if (c.intentos >= INTENTOS) {
        convirtiendo.current = null;
        setAvisos((a) => [...a, t("capas")]);
        listo(c.m);
        return;
      }
      c.intentos++;
      c.espera = setTimeout(() => {
        pedirGuardado(marco.current);
        // Si no contesta, se vuelve a pedir.
        c.espera = setTimeout(otroIntento, 6000);
      }, 1500 * c.intentos);
    }

    async function alMensaje(e: MessageEvent) {
      if (e.origin !== location.origin || e.source !== marco.current?.contentWindow) return;
      const d = (e.data ?? {}) as { type?: string; name?: string; bytes?: ArrayBuffer; dirty?: boolean; error?: string };
      if (d.type === "filmcraft:ready" && !enviado.current) {
        enviado.current = true;
        cargar().catch((x: Error) => setError(t("noSeAbrio", { mensaje: x.message })));
      } else if (d.type === "filmcraft:dirty") {
        sucio.current = Boolean(d.dirty);
      } else if (d.type === "filmcraft:failed") {
        setError(t("noArranco", { mensaje: d.error ?? t("errorDesconocido") }));
      } else if (d.type === "filmcraft:save" && d.bytes && convirtiendo.current) {
        const c = convirtiendo.current;
        clearTimeout(c.espera);
        try {
          const r = graficosNativos(new TextDecoder().decode(d.bytes), c.m.nombre);
          // Si todavía no estaban todos, la importación no había terminado: otra vuelta.
          if (r.graficos < (c.m.graficos ?? 0)) return otroIntento();
          // Algún video todavía sin leer: se espera otra vuelta (en la última, se abre igual).
          if (r.sinLeer > 0 && c.intentos < INTENTOS) return otroIntento();
          convirtiendo.current = null;
          mandar(`${c.m.base}.fcproj`, new TextEncoder().encode(r.proyecto).buffer as ArrayBuffer);
          listo(c.m);
        } catch {
          otroIntento();
        }
      } else if (d.type === "filmcraft:save" && d.name && d.bytes) {
        setEstado(t("guardando", { nombre: d.name }));
        try {
          const r = await pedir<{ ruta: string }>(`/api/proyectos/${proyectoId}/filmcraft?nombre=${encodeURIComponent(d.name)}`, { method: "POST", body: d.bytes });
          setGuardados((g) => [...g.filter((x) => x !== r.ruta), r.ruta]);
          setEstado(t("guardado", { ruta: r.ruta }));
        } catch (x) {
          setError(t("noSeGuardo", { nombre: d.name!, mensaje: (x as Error).message }));
        }
      }
    }
    addEventListener("message", alMensaje);
    return () => {
      removeEventListener("message", alMensaje);
      clearTimeout(convirtiendo.current?.espera);
    };
  }, [instalada, proyectoId, t]);

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-[#1b1b1b]">
      <div className="flex min-h-10 shrink-0 flex-wrap items-center gap-3 border-b border-borde bg-fondo px-3 py-1 text-sm">
        <Link href={`/proyectos/${proyectoId}`} className="text-tenue hover:text-white" onClick={(e) => {
          if (sucio.current && !confirm(t("confirmarSalir"))) e.preventDefault();
        }}>{t("volver")}</Link>
        <span className="font-medium">FilmCraft</span>
        <span className="text-xs text-tenue" role="status">{error ?? estado}</span>
        {guardados.length > 0 && <span className="ml-auto text-xs text-emerald-300">{t("guardadoCarpeta", { lista: guardados.map((g) => g.split("/").pop()).join(", ") })}</span>}
      </div>
      {avisos.length > 0 && (
        <div className="shrink-0 border-b border-amber-800 bg-amber-950/60 px-3 py-1 text-xs">{avisos.join(" · ")}</div>
      )}
      {instalada ? (
        <iframe ref={marco} title="FilmCraft" src={ruta("/craft/filmcraft/index.html?host=parent")} className="w-full flex-1 border-0"
          allow="clipboard-read; clipboard-write; fullscreen" />
      ) : <FaltaApp nombre="FilmCraft" estado={estadoApp} />}
    </div>
  );
}
