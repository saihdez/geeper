"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useFormatter, useTranslations } from "next-intl";
import { rutaEditor, rutaPagina } from "@/servicios/shady/sites";
import { Aviso, postJson } from "./comun";

type Base = { id: string; nombre: string; libre: boolean };
type Guardada = Base & { actualizada: string; cobertura?: { leidas: number; encontradas: number; omitidas: number } };

export function PuntoDePartida({ webs, ocupado, children }: {
  webs?: Guardada[]; ocupado: boolean; children: React.ReactNode;
}) {
  const t = useTranslations("shadySites");
  const formato = useFormatter();
  const [id, elegir] = useState("");
  const [copiando, marcar] = useState(false);
  const base = webs?.find(w => w.id === id);
  return (
    <>
      {!!webs?.length && (
        <label className="block space-y-1 text-sm font-medium">
          <span>{t("partida")}</span>
          <select className="campo" disabled={ocupado || copiando} value={base?.id ?? ""} onChange={e => elegir(e.target.value)}>
            <option value="">{t("desdeCero")}</option>
            <optgroup label={t("tus")}>
              {webs.map(w => <option key={w.id} value={w.id}>
                {w.nombre} · {formato.dateTime(new Date(w.actualizada), { dateStyle: "short", timeStyle: "short" })} · {w.id}
              </option>)}
            </optgroup>
          </select>
        </label>
      )}
      {base ? (
        <div className="space-y-2">
          {base.cobertura && <p className="text-xs text-tenue">{t("cobertura", base.cobertura)}</p>}
          <FormularioBase key={base.id} web={base} cancelar={() => elegir("")} alCopiar={marcar} />
        </div>
      ) : children}
    </>
  );
}

export function BaseWeb({ web }: { web: Base }) {
  const t = useTranslations("shadySites");
  const [abierto, abrir] = useState(false);
  return abierto ? <FormularioBase web={web} cancelar={() => abrir(false)} /> :
    <button type="button" className="boton" onClick={() => abrir(true)}>{t("usarBase")}</button>;
}

function FormularioBase({ web, cancelar, alCopiar }: { web: Base; cancelar: () => void; alCopiar?: (valor: boolean) => void }) {
  const t = useTranslations("shadySites");
  const router = useRouter();
  const [nombre, cambiar] = useState("");
  const [ocupado, esperar] = useState(false);
  const [fallo, error] = useState("");

  async function copiar(e: React.FormEvent) {
    e.preventDefault();
    if (ocupado || !nombre.trim()) return;
    esperar(true);
    alCopiar?.(true);
    error("");
    try {
      const { id } = await postJson<{ id: string }>("/api/webs", { baseId: web.id, nombre });
      router.push(web.libre ? rutaEditor(id) : rutaPagina(id));
    } catch (err) {
      error(err instanceof Error ? err.message : String(err));
      esperar(false);
      alCopiar?.(false);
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
        <button type="button" className="boton" disabled={ocupado} onClick={cancelar}>{t("cancelar")}</button>
      </div>
    </form>
  );
}
