"use client";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { enlaceWorkflows, type DestinoWorkflow } from "@/lib/destino-workflow";

/**
 * «Más formas con un workflow»: abre los workflows de ese tipo (video, imagen, audio, 3D…) y, si viene de
 * una escena, con el video y la escena ya elegidos para poner ahí lo que salga.
 */
export function EnlaceWorkflows({ texto, className = "", aparte = false, ...destino }: DestinoWorkflow & {
  texto?: string;
  className?: string;
  /** En otra pestaña: para cuando salir de la página perdería lo que la persona lleva escrito. */
  aparte?: boolean;
}) {
  const t = useTranslations("escenas.enlaceWorkflows");
  return (
    <Link href={enlaceWorkflows(destino)} className={`zona-toque inline-block text-xs text-acento underline ${className}`}
      {...(aparte ? { target: "_blank", rel: "noopener" } : {})}>
      {texto ?? t("texto")}
    </Link>
  );
}
