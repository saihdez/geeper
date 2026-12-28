"use client";
/**
 * La portada muestra los accesos de Inicio y todas las herramientas de Crear, Editar y Publicar.
 */
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { palabrasBusqueda, coincideBusqueda, relevanciaTitulo } from "@/lib/busqueda-interfaz";
import { componiendo } from "@/lib/teclado";
import { useState } from "react";
import { AvisoEstudio, useEstudio } from "./aviso-estudio";
import { useSondeo } from "./comun";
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
  if (!h.app || !media) return null;
  const fila = media.find((m) => m.app === h.app);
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
        {falta && <span className="block text-xs text-tenue">{t("seInstala", { nombre: falta })}</span>}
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
  const estudio = useEstudio();
  const t = useTranslations("inicio");
  const tGrupo = useTranslations("grupos");
  const [busqueda, buscar] = useState("");
  const nombre = useNombreEnMenu();
  const texto = useTextoDestino();
  const router = useRouter();
  const descripcion = useTranslations("herramientas");
  const palabras = palabrasBusqueda(busqueda);
  const q = palabras.length > 0;
  const grupos = GRUPOS_HERRAMIENTAS.map((id) => ({
    id, titulo: tGrupo(id), herramientas: herramientasDe(id).filter(h =>
      !q || coincideBusqueda(palabras, nombre(h), texto(h).palabras, texto(h).titulo, descripcion(h.id), tGrupo(id))).sort((a,b) => q ? relevanciaTitulo(palabras, nombre(b)) - relevanciaTitulo(palabras, nombre(a)) : 0),
  })).filter((g) => g.herramientas.length);
  const resultados = grupos.flatMap(g => g.herramientas);

  function seccion(g: (typeof grupos)[number]) {
    return (
      <section key={g.id} aria-labelledby={`herramientas-${g.id}`} className="mt-5 max-lg:mt-0 lg:mt-2">
        <h2 id={`herramientas-${g.id}`} className={`mb-2 text-xl font-semibold tracking-[-.01em] lg:mb-1.5 lg:text-base${q ? "" : " max-lg:sr-only"}`}>{g.titulo}</h2>
        <ul className="rejilla-tarjetas gap-2.5 [--min-tarjeta:max(15.5rem,15%)] max-sm:gap-2 max-sm:[--min-tarjeta:9.5rem]">
          {g.herramientas.map((h) => {
            const falta = faltaInstalar(h, media);
            return (
              <li key={h.id} className="@container">
                <Link href={h.ruta} className={TARJETA}>
                  <Contenido h={h} falta={falta} />
                </Link>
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
        <input className="campo min-w-0 max-w-lg flex-[1_1_16rem]" type="search" aria-label={t("buscarHerramienta")} placeholder={t("buscarHerramienta")} value={busqueda}
          onKeyDown={e => {
            if (componiendo(e)) return;
            if (e.key === "Escape") buscar("");
            if (e.key === "Enter" && q && resultados.length === 1) router.push(resultados[0]!.ruta);
          }} onChange={(e) => buscar(e.target.value)} />
      </div>
      {q && <div className="mt-2 flex items-center gap-3 text-sm text-tenue">
        <span role="status">{resultados.length ? t("coincidencias", { n: resultados.length }) : t("sinHerramientas")}</span>
        <button type="button" className="boton" onClick={() => buscar("")}>{t("verTodas")}</button>
      </div>}
      {/* En el teléfono, un grupo a la vez; mientras se busca, todo junto. */}
      {q ? grupos.map(seccion) : (
        <div className="max-lg:mt-3">
          <PartesAngosta grupo="inicio" etiqueta={t("grupos")} items={grupos.map((g) => ({ id: g.id, titulo: g.titulo, contenido: seccion(g) }))} />
        </div>
      )}
    </div>
  );
}
