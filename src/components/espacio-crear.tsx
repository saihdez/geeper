"use client";
/**
 * La portada muestra los accesos de Inicio y todas las herramientas de Crear, Editar y Publicar.
 * Las tarjetas que abren un programa aparte lo abren desde aquí y dicen qué elegir dentro.
 */
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { dondeAbrir } from "./abrir-apps";
import { AvisoEstudio, useEstudio } from "./aviso-estudio";
import { pedir, useSondeo } from "./comun";
import { Icono as IconoSeccion } from "./iconos-secciones";
import { AvisoMiCarpeta } from "./mi-carpeta";
import { CambiarNegocio } from "./selector-negocio";
import { useNegocios } from "./use-negocios";
import { PartesAngosta } from "./ventanas";
import { useNombreEnMenu, useTextoDestino } from "@/i18n/destinos";
import { destinosDe } from "@/lib/destinos";
import { GRUPOS_HERRAMIENTAS, herramientasDe, type Herramienta } from "@/lib/herramientas-inicio";
import { negocioActivo } from "@/lib/negocios";

interface FilaMedia { app: string; nombre: string; instalada: string | null }

const NOMBRE_PROGRAMA: Record<string, string> = { artcraft: "ArtCraft", avnac: "Avnac Studio" };
const ACCESOS = destinosDe("inicio").filter((d) => d.id !== "inicio");

function AccesoNegocio() {
  const t = useTranslations();
  const { lista, error } = useNegocios();
  const activo = lista && !error ? negocioActivo(lista) : null;
  const estado = error ? t("inicio.negocioNoDisponible") : lista ? t("ajustes.negocios.agregarUno") : t("comun.cargando");
  const titulo = (
    <>
      <IconoSeccion ruta="/negocios" className="size-5 text-enlace" />
      <span className="shrink-0">{t("destinos.negocio.titulo")}</span>
    </>
  );
  if (lista && activo && lista.negocios.length > 1) {
    return (
      <div className="grid min-w-0 grid-cols-[auto_minmax(0,1fr)] gap-2 max-sm:w-full">
        <Link href="/negocios" className="boton">{titulo}</Link>
        <CambiarNegocio lista={lista} enPortada />
      </div>
    );
  }
  return (
    <Link href="/negocios" className="boton min-w-0 max-sm:w-full sm:max-w-sm">
      {titulo}
      <span className="ml-1 min-w-0 border-l border-borde pl-3 text-left [overflow-wrap:anywhere]" aria-live="polite">
        {activo ? (
          <>
            <span className="sr-only">{t("ajustes.selectorNegocio.trabajandoCon")} </span>
            <bdi className="font-semibold text-enlace">{activo.nombre}</bdi>
          </>
        ) : <span className="text-tenue">{estado}</span>}
      </span>
    </Link>
  );
}

/** El programa que falta instalar para usar la herramienta: `null` si está lista (o si todavía no se sabe). */
export function faltaInstalar(h: Herramienta, media: FilaMedia[] | null): string | null {
  const app = h.escritorio?.app ?? h.app;
  if (!app || !media) return null;
  const fila = media.find((m) => m.app === app);
  if (!fila || fila.instalada) return null;
  return fila.nombre;
}

function Icono({ d, className = "size-5" }: { d: string; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <path d={d} />
    </svg>
  );
}

function Contenido({ h, falta }: { h: Herramienta; falta: string | null }) {
  const t = useTranslations("inicio");
  const th = useTranslations("herramientas");
  const nombre = useNombreEnMenu();
  const e = h.escritorio;
  return (
    <>
      <span className="grid size-9 shrink-0 place-items-center max-sm:size-8 rounded-[10px] text-white shadow-[inset_0_1px_0_rgb(255_255_255/.18)] @xs:size-10" style={{ background: `linear-gradient(180deg, ${h.color}, color-mix(in srgb, ${h.color} 72%, black))` }}>
        <Icono d={h.icono} />
      </span>
      <span className="min-w-0 flex-1 space-y-1 lg:space-y-0.5">
        <span className="flex items-start gap-2 max-sm:items-center">
          <span className="text-sm font-semibold leading-snug text-white @xs:text-[15px]">{nombre(h)}</span>
          {h.insignia && (
            <span className="shrink-0 rounded-full max-sm:hidden bg-acento/15 px-2 py-0.5 text-[11px] font-semibold tracking-normal text-enlace">
              {h.insignia === "nuevo" ? t("nuevo") : t("beta")}
            </span>
          )}
        </span>
        <span className="block text-[13px] leading-snug text-tenue max-sm:hidden @xs:text-sm">{th(h.id)}</span>
        {(falta || e) && (
          <span className={`block text-xs text-tenue${falta ? "" : " max-sm:hidden"}`}>
            {falta ? t("seInstala", { nombre: falta })
              : e!.donde ? t("seAbreEnElige", { programa: NOMBRE_PROGRAMA[e!.app]!, donde: e!.donde })
              : t("seAbreEn", { programa: NOMBRE_PROGRAMA[e!.app]! })}
          </span>
        )}
      </span>
      <span className="hidden self-center text-tenue/60 transition-colors group-hover:text-tenue @xs:block" aria-hidden="true">
        <Icono d="m9 6 6 6-6 6" className="size-4" />
      </span>
    </>
  );
}

const TARJETA = "group flex h-full w-full items-start gap-2.5 rounded-[var(--radius-tarjeta)] border border-white/[.06] bg-panel p-3 text-left max-sm:items-center max-sm:p-2 lg:py-2 transition-[background-color,transform] duration-150 ease-[var(--ease-out)] [@media(hover:hover)_and_(pointer:fine)]:hover:bg-elevado active:scale-[.99] motion-reduce:active:scale-100 disabled:cursor-wait disabled:opacity-60";

export function EspacioCrear() {
  const { datos: media } = useSondeo<FilaMedia[]>("/api/media", 60_000, undefined, { recordar: true });
  const [abriendo, setAbriendo] = useState<string | null>(null);
  const estudio = useEstudio();
  const [aviso, setAviso] = useState<{ tipo: "ok" | "error"; texto: string } | null>(null);
  const router = useRouter();
  const t = useTranslations("inicio");
  const tGrupo = useTranslations("grupos");
  const [busqueda, buscar] = useState("");
  const nombre = useNombreEnMenu();
  const texto = useTextoDestino();
  const normalizar = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
  const q = normalizar(busqueda);
  const grupos = GRUPOS_HERRAMIENTAS.map((id) => ({
    id, titulo: tGrupo(id), herramientas: herramientasDe(id).filter((h) => !q || normalizar(Object.values(texto(h)).join(" ")).includes(q)),
  })).filter((g) => g.herramientas.length);

  async function abrir(h: Herramienta) {
    const e = h.escritorio!;
    // Dentro de Geeper: a la pantalla del programa, que lo abre ahí mismo.
    if (dondeAbrir() === "dentro") {
      router.push(`/media/${e.app}${e.donde ? `?elige=${encodeURIComponent(e.donde)}` : ""}`);
      return;
    }
    setAbriendo(h.id);
    setAviso(null);
    try {
      await pedir(`/api/media/${e.app}/escritorio`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ accion: "abrir", donde: "ventana" }) });
      const programa = NOMBRE_PROGRAMA[e.app]!;
      setAviso({ tipo: "ok", texto: e.donde ? t("abriendoElige", { programa, donde: e.donde }) : t("abriendo", { programa }) });
    } catch (err) {
      setAviso({ tipo: "error", texto: t("noSePudoAbrir", { error: (err as Error).message }) });
    } finally {
      setAbriendo(null);
    }
  }

  function seccion(g: (typeof grupos)[number]) {
    return (
      <section key={g.id} aria-labelledby={`herramientas-${g.id}`} className="mt-5 max-lg:mt-0 lg:mt-2">
        <h2 id={`herramientas-${g.id}`} className={`mb-2 text-xl font-semibold tracking-[-.01em] lg:mb-1.5 lg:text-base${q ? "" : " max-lg:sr-only"}`}>{g.titulo}</h2>
        <ul className="rejilla-tarjetas gap-2.5 [--min-tarjeta:max(15.5rem,15%)] max-sm:gap-2 max-sm:[--min-tarjeta:9.5rem]">
          {g.herramientas.map((h) => {
            const falta = faltaInstalar(h, media);
            return (
              <li key={h.id} className="@container">
                {h.escritorio && !falta ? (
                  <button type="button" className={TARJETA} disabled={abriendo !== null} aria-busy={abriendo === h.id || undefined} onClick={() => void abrir(h)}>
                    <Contenido h={h} falta={falta} />
                  </button>
                ) : (
                  <Link href={falta && h.escritorio ? "/media" : h.ruta} className={TARJETA}>
                    <Contenido h={h} falta={falta} />
                  </Link>
                )}
              </li>
            );
          })}
        </ul>
      </section>
    );
  }

  return (
    <div className="max-lg:pb-2">
      {estudio.listo && <AvisoEstudio e={estudio.datos} />}
      <AvisoMiCarpeta>
        <header>
          <h1 className="titulo-pagina">{t("titulo")}</h1>
          <p>{t("subtitulo")}</p>
        </header>
      </AvisoMiCarpeta>
      {aviso && (
        <p role={aviso.tipo === "error" ? "alert" : "status"}
          className={`mt-6 rounded-[var(--radius-control)] border px-3 py-2 text-sm ${aviso.tipo === "ok" ? "border-emerald-800 bg-emerald-950/50" : "border-red-800 bg-red-950/50"}`}>
          {aviso.texto}
        </p>
      )}
      <div className="mt-4 flex flex-wrap items-center gap-2 lg:mt-3">
        <AccesoNegocio />
        <div className="flex w-full gap-2 sm:w-auto">
          {ACCESOS.map((d) => (
            <Link key={d.id} href={d.ruta} className="boton max-sm:flex-1 max-sm:px-1!">
              <IconoSeccion ruta={d.ruta} className="size-5 text-enlace" />
              {nombre(d)}
            </Link>
          ))}
        </div>
        <input className="campo min-w-0 max-w-lg flex-[1_1_16rem]" type="search" aria-label={t("buscarHerramienta")} placeholder={t("buscarHerramienta")} value={busqueda} onChange={(e) => buscar(e.target.value)} />
      </div>
      {!grupos.length && <p className="mt-4 text-tenue" role="status">{t("sinHerramientas")}</p>}
      {/* En el teléfono, un grupo a la vez; mientras se busca, todo junto. */}
      {q ? grupos.map(seccion) : (
        <div className="max-lg:mt-3">
          <PartesAngosta grupo="inicio" etiqueta={t("grupos")} items={grupos.map((g) => ({ id: g.id, titulo: g.titulo, contenido: seccion(g) }))} />
        </div>
      )}
    </div>
  );
}
