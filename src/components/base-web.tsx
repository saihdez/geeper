"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { rutaEditor, rutaPagina } from "@/servicios/shady/sites";
import { Aviso, postJson } from "./comun";

export function BaseWeb({ web }: { web: { id: string; nombre: string; libre: boolean } }) {
  const t = useTranslations("shadySites");
  const router = useRouter();
  const [abierto, abrir] = useState(false);
  const [nombre, cambiar] = useState("");
  const [ocupado, esperar] = useState(false);
  const [fallo, error] = useState("");

  if (!abierto) return <button type="button" className="boton" onClick={() => abrir(true)}>{t("usarBase")}</button>;

  async function copiar(e: React.FormEvent) {
    e.preventDefault();
    if (ocupado || !nombre.trim()) return;
    esperar(true);
    error("");
    try {
      const { id } = await postJson<{ id: string }>("/api/webs", { baseId: web.id, nombre });
      router.push(web.libre ? rutaEditor(id) : rutaPagina(id));
    } catch (err) {
      error(err instanceof Error ? err.message : String(err));
      esperar(false);
    }
  }

  return (
    <form onSubmit={copiar} className="basis-full space-y-2 rounded-lg border border-borde p-3" aria-busy={ocupado}>
      <label className="block text-sm font-medium">{t("nuevaDesde", { nombre: web.nombre })}
        <input className="campo mt-1" required maxLength={80} value={nombre} disabled={ocupado}
          onChange={e => cambiar(e.target.value)} />
      </label>
      <p className="text-xs text-tenue">{t("baseAyuda")}</p>
      {fallo && <Aviso tipo="error">{fallo}</Aviso>}
      <div className="flex flex-wrap gap-2">
        <button className="boton boton-primario" disabled={ocupado || !nombre.trim()}>{ocupado ? t("creando") : t("crearCopia")}</button>
        <button type="button" className="boton" disabled={ocupado} onClick={() => { abrir(false); error(""); cambiar(""); }}>{t("cancelar")}</button>
      </div>
    </form>
  );
}
