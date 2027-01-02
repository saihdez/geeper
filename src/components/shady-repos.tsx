"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { useFraseServidor } from "@/i18n/textos";
import { Aviso, Cargando, pedir, postJson } from "./comun";

/** Los repos que ShadyAI puede cambiar: quitar los que no quieras y sumar otros. Quitar no borra la carpeta. */
export function AdministrarRepos({ cerrar, alCambiar }: { cerrar: () => void; alCambiar: () => void }) {
  const t = useTranslations("shady.repos");
  const fr = useFraseServidor();
  type Repo = { nombre: string; ruta: string; manual?: boolean; bloqueo?: string | null };
  const [lista, setLista] = useState<{ activos: Repo[]; sugeridos: Repo[] } | null>(null);
  const [ruta, setRuta] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    void pedir<{ activos: Repo[]; sugeridos: Repo[] }>("/api/shady/repos").then(setLista, (e: unknown) => setError(e instanceof Error ? e.message : String(e)));
  }, []);
  async function hacer(url: string, cuerpo: object) {
    setOcupado(true);
    setError(null);
    try {
      setLista(await postJson<{ activos: Repo[]; sugeridos: Repo[] }>(url, cuerpo));
      alCambiar();
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      return false;
    } finally {
      setOcupado(false);
    }
  }
  return (
    <div className="tarjeta space-y-3 p-3 text-sm" role="region" aria-label={t("titulo")}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="font-semibold">{t("titulo")}</p>
          <p className="text-xs text-tenue">{t("ayuda")}</p>
        </div>
        <button type="button" className="boton px-3 py-1 text-sm" onClick={cerrar}>{t("listo")}</button>
      </div>
      {error && <Aviso tipo="error">{error}</Aviso>}
      {!lista ? !error && <Cargando>{t("cargando")}</Cargando> : (
        <>
          <ul className="max-h-56 space-y-1 overflow-y-auto pr-1">
            {lista.activos.map((r) => (
              <li key={r.nombre} className="flex items-center gap-2">
                <span className="min-w-0 flex-1 truncate"><span className="font-medium">{r.nombre}</span> <span className="text-xs text-tenue">{r.ruta}</span></span>
                {r.manual && <span className="text-xs text-tenue">{t("manual")}</span>}
                {r.bloqueo && <span className="flex-1 text-xs text-naranja">{fr(r.bloqueo)}</span>}
                <button type="button" className="boton px-2 py-0.5 text-xs" disabled={ocupado} onClick={() => void hacer("/api/shady/repos/quitar", { nombre: r.nombre })}>{t("quitar")}</button>
              </li>
            ))}
          </ul>
          {lista.sugeridos.length > 0 && (
            <div>
              <p className="mb-1 text-xs font-medium text-tenue">{t("sugeridos")}</p>
              <ul className="max-h-40 space-y-1 overflow-y-auto pr-1">
                {lista.sugeridos.map((r) => (
                  <li key={r.ruta} className="flex items-center gap-2">
                    <span className="min-w-0 flex-1 truncate"><span className="font-medium">{r.nombre}</span> <span className="text-xs text-tenue">{r.ruta}</span></span>
                    <button type="button" className="boton px-2 py-0.5 text-xs" disabled={ocupado} onClick={() => void hacer("/api/shady/repos", { ruta: r.ruta, nombre: r.nombre })}>{t("incluirMapas")}</button>
                  </li>
                ))}
              </ul>
            </div>
          )}
          <form className="flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); void hacer("/api/shady/repos", { ruta }).then((ok) => ok && setRuta("")); }}>
            <label className="sr-only" htmlFor="shady-repo-ruta">{t("otraCarpeta")}</label>
            <input id="shady-repo-ruta" className="campo min-w-0 flex-1 text-base sm:text-sm" value={ruta} onChange={(e) => setRuta(e.target.value)} placeholder={t("rutaPlaceholder")} />
            <button type="submit" className="boton" disabled={ocupado || ruta.trim().length < 2}>{t("agregar")}</button>
          </form>
        </>
      )}
    </div>
  );
}
