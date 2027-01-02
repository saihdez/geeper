"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useTranslations } from "next-intl";
import type { OBJETIVOS } from "@/lib/anuncios/catalogo";
import { useCatalogoAnuncios, useFraseAnuncios } from "@/i18n/anuncios";
import { Aviso, Estado, postJson, useSondeo } from "../comun";
import { useDeNegocio } from "../de-negocio";
import { BarraResumen, Contadores, type Resumen } from "./ui";

interface CampanaV {
  id: string;
  nombre: string;
  estado: string;
  actualizado: string;
  marca: string;
  negocioId?: string | null;
  objetivo: keyof typeof OBJETIVOS;
  ubicaciones: string[];
  conceptos: number;
  conVideo: number;
  resumen: Resumen;
  invalida: boolean;
  siguiente: { titulo: string; etapa: number; listo?: boolean };
}

const PASOS = ["negocio", "ideas", "revision", "comparar"] as const;

export function ListaCampanas() {
  const t = useTranslations("anuncios.lista");
  const tc = useTranslations("anuncios.agenda");
  const { datos, error } = useSondeo<{ campanas: CampanaV[] }>("/api/anuncios", 10000);
  const [creando, setCreando] = useState(false);
  const [fallo, setFallo] = useState<string | null>(null);
  const router = useRouter();

  async function verEjemplo() {
    setCreando(true);
    setFallo(null);
    try {
      const r = await postJson<{ campana: { id: string } }>("/api/anuncios", { ejemplo: true });
      router.push(`/anuncios/${r.campana.id}`);
    } catch (err) {
      setFallo(err instanceof Error ? err.message : String(err));
      setCreando(false);
    }
  }

  const campanas = datos?.campanas ?? [];
  const { visibles = [], barra, vacio } = useDeNegocio(datos?.campanas);
  const activas = visibles.filter((c) => c.estado !== "archivada");
  const archivadas = visibles.filter((c) => c.estado === "archivada");

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="titulo-pagina">{t("titulo")}</h1>
          <p className="mt-1 max-w-2xl text-sm text-tenue">
            {t("intro")}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button className="boton" onClick={() => void verEjemplo()} disabled={creando}>{t("verEjemplo")}</button>
          <Link href="/anuncios/plantillas" className="boton boton-primario px-4">{t("crear")}</Link>
          <Link href="/anuncios/nueva" className="boton">{t("enBlanco")}</Link>
          <Link href="/anuncios/calendario" className="boton">{tc("verCalendario")}</Link>
          <Link href="/anuncios/semana" className="boton">{tc("verSemana")}</Link>
        </div>
      </div>
      {(error || fallo) && <Aviso tipo="error">{fallo ?? error}</Aviso>}
      {barra}
      {vacio}

      {datos && campanas.length === 0 && (
        <div className="tarjeta p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-semibold">{t("comoFunciona")}</h2>
            <div className="flex gap-2">
              <button className="boton" onClick={() => void verEjemplo()} disabled={creando}>{t("verEjemploPrimero")}</button>
              <Link href="/anuncios/plantillas" className="boton boton-primario">{t("crearPrimera")}</Link>
            </div>
          </div>
          <ol className="mt-4 rejilla-tarjetas gap-4">
            {PASOS.map((p, i) => (
              <li key={p} className="rounded-lg border border-borde bg-fondo p-4">
                <span className="text-xs font-semibold text-acento">{t("paso", { n: i + 1 })}</span>
                <p className="mt-1 font-medium">{t(`pasos.${p}.titulo`)}</p>
                <p className="mt-1 text-sm text-tenue">{t(`pasos.${p}.detalle`)}</p>
              </li>
            ))}
          </ol>
        </div>
      )}

      {activas.length > 0 && <Rejilla campanas={activas} />}
      {archivadas.length > 0 && (
        <details className="group">
          <summary className="cursor-pointer text-sm text-tenue hover:text-white">{t("archivadas", { n: archivadas.length })}</summary>
          <div className="mt-3 opacity-80"><Rejilla campanas={archivadas} /></div>
        </details>
      )}
      {!datos && !error && <p className="text-sm text-tenue">{t("cargando")}</p>}
    </div>
  );
}

function Rejilla({ campanas }: { campanas: CampanaV[] }) {
  const t = useTranslations("anuncios.lista");
  const cat = useCatalogoAnuncios();
  const fr = useFraseAnuncios();
  return (
    <ul className="rejilla-tarjetas gap-3">
      {campanas.map((c) => (
        <li key={c.id}>
          <Link href={`/anuncios/${c.id}`} className="tarjeta flex h-full flex-col gap-3 p-4 transition-colors hover:border-cyan-800">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="truncate font-semibold">{c.nombre}</p>
                <p className="truncate text-sm text-tenue">{[c.marca, cat.objetivo(c.objetivo)].filter(Boolean).join(" · ")}</p>
              </div>
              <Estado valor={c.estado} />
            </div>
            <p className="line-clamp-2 text-xs text-tenue">{c.ubicaciones.map((u) => cat.ubicacion(u)).join(" · ") || t("sinUbicaciones")}</p>
            <p className={`rounded-md px-2 py-1.5 text-sm ${c.siguiente.listo ? "bg-emerald-950/40 text-emerald-200" : "bg-cyan-950/40 text-cyan-100"}`}>
              <span className="text-xs text-tenue">{t("siguiente")} </span>{fr(c.siguiente.titulo)}
            </p>
            <div className="mt-auto space-y-2">
              <BarraResumen r={c.resumen} />
              <div className="flex items-center justify-between gap-2">
                <Contadores r={c.resumen} compacto />
                <span className="text-xs text-tenue tabular-nums">{t("conteo", { ideas: c.conceptos, conVideo: c.conVideo })}</span>
              </div>
            </div>
            {c.invalida && <Aviso tipo="alerta">{t("invalida")}</Aviso>}
          </Link>
        </li>
      ))}
    </ul>
  );
}
