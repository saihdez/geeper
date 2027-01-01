"use client";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { pedir, postJson } from "./comun";
import { IconoMusica } from "./musica-piezas";

const sinAcentos = (t: string) => t.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/** «Música» (viene con Geeper) y Spotify (el programa oficial) en Apps, con la misma forma que las demás. */
export function AppsDeMusica({ buscar }: { buscar: string }) {
  const t = useTranslations("musica.apps");
  const [spotify, setSpotify] = useState<{ instalado: boolean; pagina: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    const mirar = () => void pedir<{ instalado: boolean; pagina: string }>("/api/spotify").then(setSpotify, () => setSpotify(null));
    mirar();
    // Al volver de instalarlo, la tarjeta ya lo sabe.
    window.addEventListener("focus", mirar);
    return () => window.removeEventListener("focus", mirar);
  }, []);
  const va = (id: "musica" | "spotify") => sinAcentos(`${t(`${id}.nombre`)} ${t(`${id}.texto`)} ${t("palabras")}`).includes(sinAcentos(buscar.trim()));
  const tarjeta = "tarjeta flex min-w-0 items-center gap-3 p-4";
  const icono = "grid size-12 shrink-0 place-items-center rounded-xl text-white";
  if (!va("musica") && !va("spotify")) return null;
  return (
    <ul className="grid gap-4 max-sm:gap-2 lg:grid-cols-2">
      {va("musica") && (
        <li className={tarjeta}>
          <span className={`${icono} bg-gradient-to-br from-[#ff5c8a] to-[#6a5cff]`}><IconoMusica que="nota" className="size-6" /></span>
          <div className="min-w-0 flex-1"><h3 className="font-semibold">{t("musica.nombre")}</h3><p className="text-sm text-tenue">{t("musica.texto")}</p></div>
          <Link href="/musica" className="boton boton-primario">{t("abrir")}</Link>
        </li>
      )}
      {va("spotify") && (
        <li className={tarjeta}>
          <span className={`${icono} bg-elevado text-texto`}><IconoMusica que="volumen" className="size-6" /></span>
          <div className="min-w-0 flex-1"><h3 className="font-semibold">{t("spotify.nombre")}</h3><p className="text-sm text-tenue" role={error ? "alert" : undefined}>{error ?? t("spotify.texto")}</p></div>
          {spotify?.instalado
            ? <button type="button" className="boton" onClick={() => { setError(null); postJson("/api/spotify", {}).catch((e: unknown) => setError(e instanceof Error ? e.message : String(e))); }}>{t("abrir")}</button>
            : spotify && <a className="boton" href={spotify.pagina} target="_blank" rel="noreferrer">{t("bajar")}</a>}
        </li>
      )}
    </ul>
  );
}
