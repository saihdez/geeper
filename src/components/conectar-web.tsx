"use client";
/**
 * Sistema → Geeper en la web (docs/WEB.md): la persona aprueba aquí, en su PC, que la web use este Geeper.
 * Al conectar se crea una clave nueva (la anterior deja de valer) y se vuelve a la web con ella.
 */
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Aviso, postJson } from "./comun";
import { ES_WEB } from "@/lib/web";

interface Estado {
  vinculada: boolean;
  creada: string | null;
  origen: string;
}

export function ConectarWeb() {
  const [datos, setDatos] = useState<Estado | null>(null);
  const recargar = useCallback(async () => {
    const r = await fetch("/api/web", { cache: "no-store" });
    if (r.ok) setDatos((await r.json()) as Estado);
  }, []);
  useEffect(() => {
    if (ES_WEB) return;
    fetch("/api/web", { cache: "no-store" })
      .then((r) => (r.ok ? (r.json() as Promise<Estado>) : null))
      .then((d) => d && setDatos(d))
      .catch(() => {});
  }, []);
  const [enviando, setEnviando] = useState(false);
  const [fallo, setFallo] = useState<string | null>(null);
  if (ES_WEB) return <Aviso>Esto se hace en tu PC: abre Geeper ahí y entra a Sistema → Geeper en la web.</Aviso>;
  if (!datos) return null;

  async function conectar() {
    setFallo(null);
    setEnviando(true);
    try {
      const { volver } = await postJson<{ volver: string }>("/api/web", { accion: "vincular" });
      window.location.href = volver;
    } catch (e) {
      setFallo(e instanceof Error ? e.message : String(e));
      setEnviando(false);
    }
  }
  async function desconectar() {
    setFallo(null);
    try {
      await postJson("/api/web", { accion: "olvidar" });
      await recargar();
    } catch (e) {
      setFallo(e instanceof Error ? e.message : String(e));
    }
  }

  return (
    <div className="mx-auto max-w-xl space-y-4">
      <Link href="/sistema" className="text-xs text-tenue hover:text-white">← Sistema</Link>
      <h1 className="text-xl font-semibold">Geeper en la web</h1>
      <p className="text-sm">
        Puedes usar Geeper desde el navegador en <strong>{datos.origen}</strong>. Todo el trabajo se hace en esta PC: tu tarjeta de video,
        tus modelos y tus archivos no salen de aquí.
      </p>
      <p className="text-sm text-tenue">
        Sólo esa dirección puede usar este Geeper, y sólo después de conectarla aquí. Si te la pidió otra página o alguien más, no conectes.
      </p>
      {datos.vinculada && <Aviso tipo="ok">Ya está conectada{datos.creada ? ` desde el ${new Date(datos.creada).toLocaleDateString("es")}` : ""}. Si conectas de nuevo, la conexión anterior deja de valer.</Aviso>}
      <div className="flex flex-wrap gap-2">
        <button type="button" className="boton boton-primario" disabled={enviando} onClick={() => void conectar()}>
          {enviando ? "Conectando…" : "Conectar y volver a la web"}
        </button>
        {datos.vinculada && <button type="button" className="boton" onClick={() => void desconectar()}>Desconectar la web</button>}
      </div>
      {fallo && <Aviso tipo="error">{fallo}</Aviso>}
    </div>
  );
}
