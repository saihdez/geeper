"use client";
/** «Ayuda»: por dónde empezar, tutoriales en video, preguntas frecuentes y dónde contar un problema. */
import Link from "next/link";
import { useTranslations } from "next-intl";
import { abrirCuentanos } from "./dialogo-opinion";
import { CabeceraEstudio } from "./estudio-comun";
import { Novedades } from "./novedades";

const PASOS = [
  { id: "video", ruta: "/nuevo" }, { id: "clips", ruta: "/clips" }, { id: "imagen", ruta: "/imagen" },
  { id: "foto3d", ruta: "/foto-a-3d" }, { id: "fondo", ruta: "/fondo" }, { id: "publicar", ruta: "/cuentas" },
] as const;
const PREGUNTAS = ["cuesta", "internet", "lento", "tarjeta", "corto", "donde", "falta"] as const;

export interface TutorialAyuda { slug: string; titulo: string; para: string; video: string }

export function Ayuda({ tutoriales }: { tutoriales: TutorialAyuda[] }) {
  const t = useTranslations("media.ayuda");
  return (
    <section className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <CabeceraEstudio titulo={t("titulo")} texto={t("texto")} />
        <button type="button" className="boton boton-primario" onClick={() => abrirCuentanos()}>{t("contar")}</button>
      </div>

      <div className="grid items-start gap-x-8 gap-y-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <div className="space-y-5">
          <div className="space-y-2">
            <h2 className="titulo-grupo">{t("secciones.tutoriales")}</h2>
            <ul className="grid gap-3 sm:grid-cols-2 2xl:grid-cols-3">
              {PASOS.map((p) => (
                <li key={p.id}>
                  <Link href={p.ruta} className="tarjeta block h-full p-3.5 transition-colors [@media(hover:hover)_and_(pointer:fine)]:hover:bg-elevado">
                    <h3 className="text-sm font-medium">{t(`pasos.${p.id}.titulo`)}</h3>
                    <p className="mt-1 text-sm text-tenue">{t(`pasos.${p.id}.texto`)}</p>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
          <div className="space-y-2">
            <h2 className="titulo-grupo">{t("videosArtcraft")}</h2>
            <ul className="tarjeta divide-y divide-white/[.06]">
              {tutoriales.map((x) => (
                <li key={x.slug} className="px-3.5 py-2.5">
                  <a href={x.video} target="_blank" rel="noreferrer" className="text-sm font-medium underline">{x.titulo}</a>
                  <p className="text-xs text-tenue">{x.para}</p>
                </li>
              ))}
            </ul>
            <p className="text-xs text-tenue">{t.rich("videosExplica", { enlace: (c) => <a className="underline" href="https://discord.gg/artcraft" target="_blank" rel="noreferrer">{c}</a> })}</p>
          </div>
        </div>

        <div className="space-y-2">
          <h2 className="titulo-grupo">{t("secciones.preguntas")}</h2>
          <div className="tarjeta divide-y divide-white/[.06]">
            {PREGUNTAS.map((p) => (
              // El mismo `name`: al abrir una se cierra la otra, y la página no crece.
              <details key={p} name="preguntas-ayuda" className="px-3.5">
                <summary className="cursor-pointer py-3 text-sm font-medium">{t(`preguntas.${p}.pregunta`)}</summary>
                <p className="pb-3 text-sm text-tenue">{t.rich(`preguntas.${p}.respuesta`, {
                  sistema: (c) => <Link className="underline" href="/sistema">{c}</Link>,
                  marcha: (c) => <Link className="underline" href="/trabajos">{c}</Link>,
                  biblioteca: (c) => <Link className="underline" href="/biblioteca">{c}</Link>,
                })}</p>
              </details>
            ))}
          </div>
        </div>
      </div>

      <Novedades />
    </section>
  );
}
