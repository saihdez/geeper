"use client";
/**
 * Último recurso: falló hasta la barra (layout). Sin estilos de la app, por eso lleva los suyos; y sin el
 * proveedor de idiomas (vive en el layout), por eso lleva sus pocos textos y lee el idioma de la cookie.
 */
import { useEffect, useSyncExternalStore } from "react";
import { COOKIE_IDIOMA, esIdioma, IDIOMA_BASE, type Idioma } from "@/i18n/idiomas";
import { olvidarTodo } from "@/lib/recuerdo";

const TEXTOS: Record<Idioma, { pestana: string; titulo: string; texto: string; reintentar: string; inicio: string }> = {
  es: { pestana: "Algo falló · Geeper", titulo: "Algo falló al abrir Geeper.", texto: "Tus videos están a salvo. Prueba otra vez; si sigue pasando, cierra Geeper y ábrelo de nuevo.", reintentar: "Volver a intentar", inicio: "Ir al inicio" },
  en: { pestana: "Something went wrong · Geeper", titulo: "Something went wrong opening Geeper.", texto: "Your videos are safe. Try again; if it keeps happening, close Geeper and open it again.", reintentar: "Try again", inicio: "Go home" },
};

function idiomaGuardado(): Idioma {
  const v = new RegExp(`(?:^|; )${COOKIE_IDIOMA}=([^;]*)`).exec(document.cookie)?.[1];
  return esIdioma(v) ? v : IDIOMA_BASE;
}
const sinCambios = () => () => {};

export default function ErrorGlobal({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const idioma = useSyncExternalStore(sinCambios, idiomaGuardado, () => IDIOMA_BASE);
  const t = TEXTOS[idioma];
  useEffect(olvidarTodo, []);
  return (
    <html lang={idioma}>
      <head><title>{t.pestana}</title></head>
      <body style={{ background: "#0b0d12", color: "#e6e9ef", fontFamily: "system-ui, sans-serif", display: "grid", placeItems: "center", minHeight: "100dvh", margin: 0 }}>
        <main role="alert" style={{ maxWidth: "28rem", padding: "1rem", textAlign: "center" }}>
          <h1 style={{ fontSize: "1.25rem" }}>{t.titulo}</h1>
          <p style={{ color: "#8b93a7", fontSize: ".9rem" }}>{t.texto}</p>
          <p style={{ display: "flex", gap: ".5rem", justifyContent: "center" }}>
            <button type="button" onClick={reset} style={{ background: "#0e7490", color: "white", border: 0, borderRadius: 8, padding: ".5rem .9rem" }}>{t.reintentar}</button>
            {/* Un <a> normal: recarga todo, que es lo que hace falta si falló la estructura de la app. */}
            {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
            <a href="/" style={{ color: "#7dd3fc", padding: ".5rem .9rem" }}>{t.inicio}</a>
          </p>
        </main>
      </body>
    </html>
  );
}
