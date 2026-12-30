"use client";

import { useTranslations } from "next-intl";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import type { OpcionModelo, TareaIa } from "@/lib/modelos-ia-tareas";

type Estado = { opciones: OpcionModelo[]; elegido: string; fija: boolean; sustituido?: boolean };

/** Las opciones en bloques seguidos del mismo grupo, en el orden en que llegan (las sin grupo, sueltas). */
export function gruposDe(opciones: readonly OpcionModelo[]): [string, OpcionModelo[]][] {
  const r: [string, OpcionModelo[]][] = [];
  for (const o of opciones) {
    const g = o.grupo ?? "";
    const ultimo = r.at(-1);
    if (ultimo && ultimo[0] === g) ultimo[1].push(o);
    else r.push([g, [o]]);
  }
  return r;
}

type Reintento = () => void;
const Fallos = createContext<React.Dispatch<React.SetStateAction<Reintento[]>> | null>(null);

function AvisoModelos({ reintentar }: { reintentar: Reintento }) {
  const t = useTranslations("modeloIa");
  const comun = useTranslations("comun");
  return <span role="alert" className="flex flex-wrap items-center gap-2 text-xs">
    {t("falloLectura")}
    <button type="button" className="boton" onClick={reintentar}>{comun("volverAIntentar")}</button>
  </span>;
}

/** Un solo aviso en Configuración. Cada fila fallida registra su propio reintento. */
export function GrupoSelectores({ children }: { children: ReactNode }) {
  const [fallos, registrar] = useState<Reintento[]>([]);
  return <Fallos.Provider value={registrar}>
    {fallos.length > 0 && <AvisoModelos reintentar={() => fallos.forEach(reintentar => reintentar())} />}
    {children}
  </Fallos.Provider>;
}

/** Con qué modelo de IA se va a generar, y cambiarlo. La elección queda guardada para esa sección. */
export function SelectorModelo(props: { tarea: TareaIa; className?: string; etiqueta?: string; pastilla?: boolean }) {
  return <SelectorPorTarea key={props.tarea} {...props} />;
}

function SelectorPorTarea({ tarea, className = "", etiqueta: propia, pastilla }: Parameters<typeof SelectorModelo>[0]) {
  const t = useTranslations("modeloIa");
  const comun = useTranslations("comun");
  const registrar = useContext(Fallos);
  const [intento, intentar] = useState(0);
  const [fallo, fallar] = useState(false);
  const etiqueta = propia ?? t("etiqueta");
  const [estado, setEstado] = useState<Estado | null>(null);
  const [guardando, guardar] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const control = new AbortController();
    fetch(`/api/modelos-ia?tarea=${tarea}`, { signal: control.signal })
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null)
      .then((d: Estado | null) => {
        if (control.signal.aborted) return;
        if (d?.opciones?.length) setEstado(d);
        else fallar(true);
      });
    return () => control.abort();
  }, [tarea, intento]);

  function reintentar() {
    fallar(false);
    intentar(n => n + 1);
  }

  useEffect(() => {
    if (!fallo || !registrar) return;
    registrar(lista => [...lista, reintentar]);
    return () => registrar(lista => lista.filter(fn => fn !== reintentar));
  }, [fallo, registrar]);

  if (fallo) return registrar ? <span className="text-xs">{t("sinLista")}</span> : <AvisoModelos reintentar={reintentar} />;
  if (!estado) return <span className="text-xs text-tenue">{comun("cargando")}</span>;
  if (estado.fija) return <p className={`text-xs opacity-70 ${className}`}>{etiqueta}: {estado.opciones[0]?.nombre}</p>;

  const cambiar = async (modelo: string) => {
    guardar(true);
    const antes = estado.elegido;
    setEstado({ ...estado, elegido: modelo, sustituido: false });
    setError("");
    const r = await fetch("/api/modelos-ia", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ tarea, modelo }),
    }).catch(() => null);
    guardar(false);
    if (!r?.ok) {
      setEstado({ ...estado, elegido: antes });
      setError(t("noGuardo"));
    }
  };

  return (
    <label className={`flex flex-wrap items-center gap-2 text-xs ${className}`}>
      <span className={pastilla ? "sr-only" : "opacity-70"}>{etiqueta}</span>
      <select disabled={guardando} className={pastilla ? "pastilla" : "campo w-auto max-w-full"} value={estado.elegido} onChange={(e) => void cambiar(e.target.value)}>
        {gruposDe(estado.opciones).map(([grupo, opciones]) => {
          const lista = opciones.map((o) => (
            <option key={o.id} value={o.id}>
              {o.nombre}
            </option>
          ));
          return grupo ? <optgroup key={grupo} label={grupo}>{lista}</optgroup> : lista;
        })}
      </select>
      {estado.sustituido && <span role="status" className="text-amber-300">{t("sustituido")}</span>}
      {error && <span role="alert">{error}</span>}
    </label>
  );
}
