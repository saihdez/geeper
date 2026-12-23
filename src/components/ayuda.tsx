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
    <section className="space-y-10">
      <CabeceraEstudio titulo={t("titulo")} texto={t("texto")} />

      <nav aria-label={t("enEstaPagina")} className="flex flex-wrap gap-2">
        {(["tutoriales", "novedades", "preguntas", "soporte"] as const).map((s) => <a key={s} href={`#${s}`} className="boton">{t(`secciones.${s}`)}</a>)}
        <button type="button" className="boton boton-primario" onClick={() => abrirCuentanos()}>{t("contar")}</button>
      </nav>

      <div id="tutoriales" className="scroll-mt-24 space-y-4">
        <h2 className="titulo-grupo">{t("secciones.tutoriales")}</h2>
        <ul className="rejilla-tarjetas gap-3 [--min-tarjeta:16rem]">
          {PASOS.map((p) => (
            <li key={p.id} className="tarjeta flex flex-col gap-2 p-4">
              <h3 className="font-medium">{t(`pasos.${p.id}.titulo`)}</h3>
              <p className="flex-1 text-sm text-tenue">{t(`pasos.${p.id}.texto`)}</p>
              <Link href={p.ruta} className="text-sm text-enlace underline">{t("abrir")}</Link>
            </li>
          ))}
        </ul>
        <h3 className="pt-2 font-medium">{t("videosArtcraft")}</h3>
        <p className="text-sm text-tenue">{t("videosExplica")}</p>
        <ul className="divide-y divide-white/[.06]">
          {tutoriales.map((x) => (
            <li key={x.slug} className="py-3">
              <a href={x.video} target="_blank" rel="noreferrer" className="text-sm font-medium underline">{x.titulo}</a>
              <p className="text-sm text-tenue">{x.para}</p>
            </li>
          ))}
        </ul>
      </div>

      <div id="novedades" className="scroll-mt-24"><Novedades /></div>

      <div id="preguntas" className="scroll-mt-24 space-y-2">
        <h2 className="titulo-grupo">{t("secciones.preguntas")}</h2>
        {PREGUNTAS.map((p) => (
          <details key={p} className="tarjeta p-4">
            <summary className="cursor-pointer text-sm font-medium">{t(`preguntas.${p}.pregunta`)}</summary>
            <p className="mt-2 text-sm text-tenue">{t.rich(`preguntas.${p}.respuesta`, {
              sistema: (c) => <Link className="underline" href="/sistema">{c}</Link>,
              marcha: (c) => <Link className="underline" href="/trabajos">{c}</Link>,
              biblioteca: (c) => <Link className="underline" href="/biblioteca">{c}</Link>,
            })}</p>
          </details>
        ))}
      </div>

      <div id="soporte" className="scroll-mt-24 space-y-3">
        <h2 className="titulo-grupo">{t("secciones.soporte")}</h2>
        <p className="text-sm text-tenue">{t("soporteTexto")}</p>
        <button type="button" className="boton boton-primario" onClick={() => abrirCuentanos()}>{t("contar")}</button>
        <p className="text-sm text-tenue">{t.rich("discord", { enlace: (c) => <a className="underline" href="https://discord.gg/artcraft" target="_blank" rel="noreferrer">{c}</a> })}</p>
      </div>
    </section>
  );
}
