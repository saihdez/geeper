"use client";
/**
 * Las entradas de «Editar» que terminan en otra app (/editar/foto, video, portada y textos): primero tu Biblioteca,
 * con lo que esa app sabe abrir. La app se abre sólo al tocar algo o al pedir empezar en blanco.
 */
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useRef, useState } from "react";
import type { ElementoBiblioteca } from "@/servicios/biblioteca";
import { ruta } from "@/lib/web";
import { editorDe, rutaEditarMedio } from "./abrir-editor";
import { sinAcentos, Tarjeta, type Datos } from "./biblioteca";
import { Aviso, pedir, useSondeo } from "./comun";
import { useDeNegocio } from "./de-negocio";
import { CabeceraEstudio } from "./estudio-comun";
import { usePaginado } from "./ventanas";

const APPS = {
  foto: { destino: "editarFoto", app: "photocraft", nombre: "PhotoCraft", sube: true },
  video: { destino: "editarVideo", app: "filmcraft", nombre: "FilmCraft", sube: false },
  portada: { destino: "portada", app: "avnac", nombre: "Avnac Studio", sube: false },
  textos: { destino: "animarTextos", app: "effectcraft", nombre: "EffectCraft", sube: true },
} as const;
export type QueEditar = keyof typeof APPS;

/** Dónde se abre `e` desde la página `que`; null si esa app no lo abre. */
export function abrirDesde(que: QueEditar, e: Pick<ElementoBiblioteca, "clave" | "categoria" | "titulo" | "miniatura">): string | null {
  const medio = e.clave.startsWith("medio:") ? e.clave.slice(6) : null;
  if (que === "textos") return medio && (e.categoria === "imagenes" || e.categoria === "videos") ? rutaEditarMedio(medio, e.titulo, que) : null;
  // Avnac no recibe archivos de afuera: la imagen se baja y se agrega adentro.
  if (que === "portada") return medio && e.categoria === "imagenes" ? `/api/biblioteca/${encodeURIComponent(medio)}` : null;
  const editor = editorDe(e);
  if (!editor || !("programa" in editor) || editor.programa !== APPS[que].nombre) return null;
  return medio ? rutaEditarMedio(medio, e.titulo, que) : editor.ruta;
}

export function EditarAMano({ que }: { que: QueEditar }) {
  const { destino, app, nombre, sube } = APPS[que];
  const t = useTranslations("media.editarAMano");
  const tb = useTranslations("media.biblioteca");
  const titulo = useTranslations("destinos")(`${destino}.titulo`);
  const router = useRouter();
  const { datos, error } = useSondeo<Datos>("/api/biblioteca/todo", 30_000, undefined, { recordar: true });
  const [busqueda, setBusqueda] = useState("");
  const [subiendo, setSubiendo] = useState(false);
  const [fallo, setFallo] = useState<string | null>(null);
  const selector = useRef<HTMLInputElement>(null);

  // Primero lo que esta app abre: los números por marca cuentan sólo eso.
  const { visibles: suyos, barra, vacio } = useDeNegocio(datos?.elementos.flatMap((e) => {
    const abrir = abrirDesde(que, e);
    return abrir ? [{ ...e, abrir }] : [];
  }));
  const suyas = suyos ?? [];
  const q = sinAcentos(busqueda.trim());
  const visibles = q ? suyas.filter((e) => sinAcentos(e.titulo).includes(q)) : suyas;
  const { pagina, botones } = usePaginado(visibles, [10, 4], q, undefined, "geeper:por-ventana:biblioteca");

  async function subir(archivo: File) {
    setSubiendo(true);
    setFallo(null);
    try {
      const f = new FormData();
      f.append("archivo", archivo);
      const { imagen } = await pedir<{ imagen: { token: string } }>("/api/biblioteca", { method: "POST", body: f });
      router.push(rutaEditarMedio(imagen.token, archivo.name.replace(/\.[^.]+$/, ""), que));
    } catch (e) {
      setFallo((e as Error).message);
      setSubiendo(false);
    }
  }

  return (
    <section className="space-y-4">
      <CabeceraEstudio titulo={titulo} texto={t(`texto.${que}`, { nombre })} />
      <div className="flex flex-wrap items-center gap-3">
        <Link href={`/media/${app}`} className="boton boton-primario">{t("enBlanco", { nombre })}</Link>
        {sube && (
          <>
            <button type="button" className="boton" disabled={subiendo} onClick={() => selector.current?.click()}>{subiendo ? t("subiendo") : t("subir")}</button>
            <input ref={selector} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" aria-label={t("subir")}
              onChange={(e) => { const a = e.target.files?.[0]; e.target.value = ""; if (a) void subir(a); }} />
          </>
        )}
        {barra}
        {suyas.length > 0 && <input type="search" value={busqueda} onChange={(e) => setBusqueda(e.target.value)} placeholder={t("buscar")} aria-label={t("buscar")} className="campo w-full text-base sm:max-w-xs sm:text-sm" />}
      </div>
      {fallo && <Aviso tipo="error">{fallo}</Aviso>}
      {error && <Aviso tipo="error">{tb("noPudeLeer", { error })}</Aviso>}
      <h2 className="titulo-grupo">{t(que === "portada" ? "bajar" : "elige", { nombre })}</h2>
      {!suyos && !error && (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5" aria-hidden="true">
          {Array.from({ length: 5 }, (_, i) => <li key={i} className="tarjeta aspect-[4/3] animate-pulse" />)}
        </ul>
      )}
      {suyos && !visibles.length && (vacio || <p className="tarjeta p-6 text-center text-tenue">{q ? tb("nadaConNombre") : t("vacio")}</p>)}
      <ul className="rejilla-tarjetas gap-3 [--min-tarjeta:12.5rem] max-sm:gap-2 max-sm:[--min-tarjeta:9.5rem]">
        {pagina.map((e) => (
          <Tarjeta key={e.clave} e={{ ...e, reproducir: undefined }} pie={que === "portada"
            ? <a href={ruta(e.abrir)} download={e.titulo} className="px-3 pb-3 text-xs text-acento underline max-sm:px-2">{t("descargar")}</a>
            : <span className="px-3 pb-3 text-xs text-tenue max-sm:px-2">{t("seAbreEn", { nombre })}</span>} />
        ))}
      </ul>
      {botones}
    </section>
  );
}
