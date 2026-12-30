"use client";
/** «Abrir en…» de cada cosa de la Biblioteca: el editor para cambiarla a mano. */
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { useFraseServidor } from "@/i18n/textos";
import type { ElementoBiblioteca } from "@/servicios/biblioteca";
import { postJson } from "./comun";

type Editor = { programa: "SoundCraft" | "PhotoCraft" | "FilmCraft"; ruta: string } | { propio: "web" | "invitacion"; ruta: string } | { blender: string; cuerpo: Record<string, string>; pagina: string };

/** `desde`: la página de «Editar» (editar-a-mano.tsx) de donde sale; decide el editor si no es el de siempre, y a dónde se vuelve. */
export const rutaEditarMedio = (token: string, nombre: string, desde?: string) => `/biblioteca/editar?${new URLSearchParams({ m: token, n: nombre, ...(desde && { desde }) })}`;

/** Con qué se cambia a mano. Null: su tarjeta ya abre donde se edita (avatares, clips, tableros, juegos) o falta terminarlo. */
export function editorDe(e: Pick<ElementoBiblioteca, "clave" | "categoria" | "titulo" | "miniatura">): Editor | null {
  const [tipo, id] = [e.clave.slice(0, e.clave.indexOf(":")), e.clave.slice(e.clave.indexOf(":") + 1)];
  if (tipo === "videos") return e.miniatura ? { programa: "FilmCraft", ruta: `/proyectos/${id}/filmcraft` } : null;
  if (tipo === "webs") return { propio: "web", ruta: `/webs/${id}/disenar` };
  if (tipo === "invitaciones") return { propio: "invitacion", ruta: `/invitaciones/${id}/a-mano` };
  if (tipo === "3d") return { blender: "/api/blender/abrir", cuerpo: { corrida: id }, pagina: `/escenas-3d#escena-${id}` };
  if (tipo !== "medio") return null;
  if (e.categoria === "3d") return { blender: "/api/modelos-3d/abrir", cuerpo: { token: id }, pagina: `/modelos-3d?m=${id}` };
  const programa = e.categoria === "audio" ? "SoundCraft" : e.categoria === "imagenes" ? "PhotoCraft" : "FilmCraft";
  return { programa, ruta: rutaEditarMedio(id, e.titulo) };
}

const ESTILO = "text-xs text-acento underline";

export function AbrirEditor({ e }: { e: ElementoBiblioteca }) {
  const t = useTranslations("media.editarMedio");
  const editor = editorDe(e);
  if (!editor) return null;
  return (
    <div className="px-3 pb-3 max-sm:px-2">
      {"blender" in editor ? <AbrirBlender {...editor} /> : (
        <Link href={editor.ruta} className={ESTILO}>{"programa" in editor ? t("abrirEn", { programa: editor.programa }) : t(`propio.${editor.propio}`)}</Link>
      )}
    </div>
  );
}

/** Blender abre su ventana en esta PC: aquí sólo se avisa cómo siguió. */
function AbrirBlender({ blender, cuerpo, pagina }: { blender: string; cuerpo: Record<string, string>; pagina: string }) {
  const t = useTranslations("media.editarMedio");
  const frase = useFraseServidor();
  const [abriendo, setAbriendo] = useState(false);
  const [aviso, setAviso] = useState<{ texto: string; fallo?: true } | null>(null);
  async function abrir() {
    setAbriendo(true);
    setAviso(null);
    try {
      const { motivo } = await postJson<{ motivo?: string }>(blender, cuerpo);
      setAviso({ texto: motivo ? frase(motivo) : t("blenderAbierto") });
    } catch (x) {
      setAviso({ texto: (x as Error).message, fallo: true });
    }
    setAbriendo(false);
  }
  return (
    <>
      <button type="button" className={ESTILO} disabled={abriendo} onClick={() => void abrir()}>{abriendo ? t("abriendo") : t("abrirEn", { programa: "Blender" })}</button>
      {aviso && (
        <p className={`mt-1 text-xs ${aviso.fallo ? "text-amber-300" : "text-tenue"}`} role={aviso.fallo ? "alert" : "status"}>
          {aviso.texto} {!aviso.fallo && <Link href={pagina} className="underline">{t("verPagina")}</Link>}
        </p>
      )}
    </>
  );
}
