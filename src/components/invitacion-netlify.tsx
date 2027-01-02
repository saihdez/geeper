"use client";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { nombresEnlace, type Invitacion } from "@/lib/invitaciones/esquema";
import { Aviso, pedir, useSondeo } from "./comun";

interface EstadoNetlify {
  conectado: boolean;
  cuenta?: string;
  fija: boolean;
}

const URL_LLAVES = "https://app.netlify.com/user/applications#personal-access-tokens";

/**
 * Publicar en Netlify con un botón: conectar la cuenta una vez (llave personal), publicar la primera vez y
 * después «Actualizar» sube la versión nueva al mismo enlace. También cambia el nombre del enlace.
 */
export function PanelNetlify({ inv, alPublicar }: { inv: Invitacion; alPublicar: (avisos: string[]) => void }) {
  const t = useTranslations("invitaciones.netlify");
  const { datos: estado, recargar } = useSondeo<EstadoNetlify>("/api/invitaciones/netlify", 3_600_000);
  const [llave, setLlave] = useState("");
  const [ocupado, setOcupado] = useState<null | "conectar" | "publicar" | "quitar">(null);
  const [falla, setFalla] = useState<string | null>(null);
  const [listo, setListo] = useState<string | null>(null);
  const [nombre, setNombre] = useState("");

  async function hacer(que: "conectar" | "publicar" | "quitar", fn: () => Promise<void>) {
    setOcupado(que);
    setFalla(null);
    setListo(null);
    try {
      await fn();
    } catch (e) {
      setFalla(e instanceof Error ? e.message : String(e));
    } finally {
      setOcupado(null);
    }
  }

  const conectar = () => hacer("conectar", async () => {
    await pedir("/api/invitaciones/netlify", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ llave }) });
    setLlave("");
    await recargar();
  });
  const desconectar = () => hacer("quitar", async () => {
    await pedir("/api/invitaciones/netlify", { method: "DELETE" });
    await recargar();
  });
  const publicar = (op: { nuevo?: boolean; nombre?: string } = {}) => hacer("publicar", async () => {
    const r = await pedir<{ url: string; nueva: boolean; avisos: string[] }>(`/api/invitaciones/${inv.slug}/netlify`, {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(op),
    });
    setListo(r.url);
    setNombre("");
    alPublicar(r.avisos);
  });

  if (!estado) return null;
  const enNetlify = !!inv.netlify || /\.netlify\.app$/.test(inv.urlPublica ? new URL(inv.urlPublica).hostname : "");
  const pendiente = inv.netlify && inv.actualizada > inv.netlify.publicada;
  const actual = inv.urlPublica ? new URL(inv.urlPublica).hostname.replace(/\.netlify\.app$/, "") : null;
  const opciones = nombresEnlace(inv).filter((o) => o !== actual);

  if (!estado.conectado) {
    return (
      <div className="space-y-2 rounded-lg border border-cyan-700/40 bg-cyan-950/20 p-3 text-sm">
        <p className="font-medium">{t("conectarTitulo")}</p>
        <p className="text-tenue">{t("conectarIntro")}</p>
        <ol className="list-decimal space-y-1 pl-5">
          <li>{t.rich("paso1", { enlace: (c) => <a className="underline" href={URL_LLAVES} target="_blank" rel="noopener">{c}</a> })}</li>
          <li>{t.rich("paso2", { b: (c) => <b>{c}</b> })}</li>
          <li>{t("paso3")}</li>
        </ol>
        <div className="flex flex-wrap gap-2">
          <input type="password" autoComplete="off" aria-label={t("llave")} placeholder={t("llaveEjemplo")} className="campo flex-1" value={llave} onChange={(e) => setLlave(e.target.value)} />
          <button type="button" className="boton boton-primario" disabled={!!ocupado || llave.trim().length < 20} onClick={() => void conectar()}>
            {ocupado === "conectar" ? t("conectando") : t("conectar")}
          </button>
        </div>
        <p className="text-xs text-tenue">{t("llavePrivada")}</p>
        {falla && <Aviso tipo="error">{falla}</Aviso>}
      </div>
    );
  }

  return (
    <div className="space-y-2 rounded-lg border border-cyan-700/40 bg-cyan-950/20 p-3 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className="boton boton-primario" disabled={!!ocupado} onClick={() => void publicar()}>
          {ocupado === "publicar" ? t("publicando") : enNetlify ? t("actualizar") : t("publicar")}
        </button>
        <span className="text-xs text-tenue">
          {estado.fija ? t("conectadaFija") : t("conectadaComo", { cuenta: estado.cuenta ?? "Netlify" })}
          {!estado.fija && <> · <button type="button" className="underline" disabled={!!ocupado} onClick={() => void desconectar()}>{t("desconectar")}</button></>}
        </span>
      </div>
      <p className="text-xs text-tenue">
        {inv.netlify
          ? pendiente ? t("hayCambios") : t("alDia", { cuando: new Date(inv.netlify.publicada).toLocaleString() })
          : enNetlify ? t("adoptar") : t("primeraVez")}
      </p>
      {listo && <Aviso tipo="ok">{t.rich("listo", { enlace: () => <a className="underline" href={listo} target="_blank" rel="noopener">{listo}</a> })}</Aviso>}
      {falla && (
        <Aviso tipo="error">
          {falla}
          {/No encontré/.test(falla) && <button type="button" className="boton ml-2 mt-2" disabled={!!ocupado} onClick={() => void publicar({ nuevo: true })}>{t("enSitioNuevo")}</button>}
        </Aviso>
      )}
      {enNetlify && (
        <details className="pt-1">
          <summary className="cursor-pointer text-xs">{t("cambiarNombre")}</summary>
          <div className="mt-2 space-y-2">
            <p className="text-xs text-tenue">{t("cambiarNombreAyuda")}</p>
            <div className="flex flex-wrap gap-2">
              {opciones.map((o) => (
                <button key={o} type="button" className="boton text-xs" disabled={!!ocupado} onClick={() => void publicar({ nombre: o })}>{o}</button>
              ))}
            </div>
            <div className="flex flex-wrap gap-2">
              <input aria-label={t("otroNombre")} placeholder={t("otroNombre")} className="campo flex-1" value={nombre}
                onChange={(e) => setNombre(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "-").slice(0, 63))} />
              <button type="button" className="boton" disabled={!!ocupado || nombre.length < 3} onClick={() => void publicar({ nombre })}>{t("usarNombre")}</button>
            </div>
          </div>
        </details>
      )}
    </div>
  );
}
