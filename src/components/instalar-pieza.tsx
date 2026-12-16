"use client";
import { useEffect, useState } from "react";
import { pedir, postJson } from "./comun";
import { ruta } from "@/lib/web";
import { paquetesDeComando, type EstadoPaquetes } from "@/lib/paquetes-permitidos";

/**
 * Una pieza del sistema que falta: un botón que la instala sola (como administrador, sin terminal) y,
 * cuando termina, avisa con `alTerminar` para volver a revisar. Si esta computadora no deja instalarla
 * desde Geeper, o el comando no es de los conocidos, muestra el comando para correrlo a mano.
 */
export function InstalarPieza({ texto, comando, alTerminar, tono = "text-tenue" }: { texto: string; comando: string; alTerminar: () => void; tono?: string }) {
  const paquetes = paquetesDeComando(comando);
  const url = paquetes ? ruta(`/api/sistema/paquetes?paquetes=${encodeURIComponent(paquetes.join(","))}`) : null;
  const [puede, setPuede] = useState<boolean | null>(null);
  const [estado, setEstado] = useState<EstadoPaquetes>({ fase: "inactiva", detalle: "" });
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!url) return;
    let vivo = true;
    pedir<{ puede: boolean; estado: EstadoPaquetes }>(url)
      .then((d) => vivo && (setPuede(d.puede), setEstado(d.estado)))
      .catch(() => vivo && setPuede(false));
    return () => { vivo = false; };
  }, [url]);

  // Mientras instala, pregunta cada 2 s; al quedar lista, la tarjeta se vuelve a revisar.
  useEffect(() => {
    if (!url || estado.fase !== "instalando") return;
    const t = setInterval(() => {
      void pedir<{ estado: EstadoPaquetes }>(url).then((d) => {
        setEstado(d.estado);
        if (d.estado.fase === "lista") alTerminar();
      }).catch(() => {});
    }, 2000);
    return () => clearInterval(t);
  }, [url, estado.fase, alTerminar]);

  const instalar = async () => {
    setError(null);
    try {
      setEstado(await postJson<EstadoPaquetes>(ruta("/api/sistema/paquetes"), { paquetes }));
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo instalar la pieza.");
    }
  };

  const manual = <code className="block select-all rounded bg-black/40 px-2 py-1">{comando}</code>;
  if (!paquetes || puede === false) {
    return (
      <div className="space-y-1 text-xs">
        <p className={tono}>{texto} Pídele a quien administra el equipo que corra esto una vez en una terminal:</p>
        {manual}
      </div>
    );
  }
  const ocupada = estado.fase === "instalando";
  const fallo = error ?? (estado.fase === "error" ? estado.detalle : null);
  return (
    <div className="space-y-1.5 text-xs">
      <p className={tono}>{texto}</p>
      {estado.fase === "lista" ? (
        <p className="text-emerald-300" role="status">Listo: la pieza quedó instalada.</p>
      ) : (
        <button type="button" className="boton w-full" disabled={ocupada || puede === null} onClick={() => void instalar()} aria-busy={ocupada}>
          {ocupada ? (estado.detalle || "Instalando…") : fallo ? "Probar de nuevo" : "Instalarla ahora"}
        </button>
      )}
      {ocupada && <p className="text-tenue" role="status">Puede tardar un par de minutos. Puedes seguir usando Geeper.</p>}
      {fallo && (
        <div role="alert" className="space-y-1">
          <p className="text-red-300">{fallo}</p>
          <details>
            <summary className="cursor-pointer text-tenue">Hacerlo a mano</summary>
            <p className="mt-1 text-tenue">Corre esto una vez en una terminal:</p>
            {manual}
          </details>
        </div>
      )}
    </div>
  );
}
