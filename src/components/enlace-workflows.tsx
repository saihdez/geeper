"use client";
import Link from "next/link";
import { enlaceWorkflows, type DestinoWorkflow } from "@/lib/destino-workflow";

/**
 * «Más formas con un workflow»: abre los workflows de ese tipo (video, imagen, audio, 3D…) y, si viene de
 * una escena, con el video y la escena ya elegidos para poner ahí lo que salga.
 */
export function EnlaceWorkflows({ texto, className = "", ...destino }: DestinoWorkflow & { texto?: string; className?: string }) {
  return (
    <Link href={enlaceWorkflows(destino)} className={`inline-block text-xs text-acento underline ${className}`}>
      {texto ?? "Más formas de hacerlo: con un workflow"}
    </Link>
  );
}
