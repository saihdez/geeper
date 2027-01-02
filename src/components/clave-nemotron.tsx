"use client";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useState } from "react";
import { pedir, postJson } from "./comun";

interface Estado { configurada: boolean; origen: "variable" | "geeper" | "desarrollo" | null; modelos: { pensar: string; rapido: string } }
type AvisoNube = { tipo: "ok" | "error" | "alerta"; texto: string };

/** Estado y acciones de la clave de NVIDIA; lo usan Configuración y las Cuentas de ShadyAI. */
export function useClaveNemotron(alCambiar?: () => void) {
  const t = useTranslations("ajustes.iaNemotron");
  const [estado, setEstado] = useState<Estado | null>(null);
  const [clave, setClave] = useState("");
  const [cambiando, setCambiando] = useState(false);
  const [ocupado, setOcupado] = useState<"guardar" | "probar" | "quitar" | null>(null);
  const [aviso, setAviso] = useState<AvisoNube | null>(null);

  const cargar = useCallback(() => pedir<Estado>("/api/sistema/nemotron").then(setEstado, () => setEstado(null)), []);
  useEffect(() => void cargar(), [cargar]);

  async function guardar(e?: { preventDefault(): void }) {
    e?.preventDefault();
    setOcupado("guardar");
    setAviso(null);
    try {
      const r = await postJson<{ ok: boolean; aviso?: string }>("/api/sistema/nemotron", { clave });
      setClave("");
      setCambiando(false);
      setAviso(r.aviso ? { tipo: "alerta", texto: r.aviso } : { tipo: "ok", texto: t("guardada") });
      await cargar();
      alCambiar?.();
    } catch (err) {
      setAviso({ tipo: "error", texto: err instanceof Error ? err.message : String(err) });
    } finally {
      setOcupado(null);
    }
  }

  async function probar() {
    setOcupado("probar");
    setAviso(null);
    try {
      await postJson("/api/sistema/nemotron", { probar: true });
      setAviso({ tipo: "ok", texto: t("funciona") });
    } catch (err) {
      setAviso({ tipo: "error", texto: err instanceof Error ? err.message : String(err) });
    } finally {
      setOcupado(null);
    }
  }

  async function quitar() {
    setOcupado("quitar");
    setAviso(null);
    await pedir("/api/sistema/nemotron", { method: "DELETE" }).catch(() => {});
    await cargar();
    alCambiar?.();
    setAviso({ tipo: "ok", texto: t("quitada") });
    setOcupado(null);
  }

  return { estado, clave, setClave, cambiando, setCambiando, ocupado, aviso, setAviso, guardar, probar, quitar };
}

/** Pasos cortos para sacar la clave gratis. */
export function PasosClaveNvidia() {
  const t = useTranslations("ajustes.iaNemotron.pasos");
  return (
    <ol className="list-decimal space-y-0.5 pl-5 text-tenue">
      <li>
        {t.rich("uno", { enlace: (c) => <a href="https://build.nvidia.com/settings/api-keys" target="_blank" rel="noreferrer" className="underline">{c}</a> })}
      </li>
      <li>{t("dos")}</li>
      <li>{t("tres")}</li>
    </ol>
  );
}
