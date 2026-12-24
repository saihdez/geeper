"use client";
/**
 * La portada: «¿Qué vas a crear hoy?» y las herramientas de Geeper en tarjetas, por grupo (Crear, Editar,
 * Publicar), con un botón a «Mis videos» (/videos). Cada tarjeta lleva a algo que ya funciona (src/lib/herramientas-inicio.ts); las
 * que abren un programa aparte (ArtCraft, Avnac) lo abren desde aquí y dicen qué elegir dentro.
 */
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { dondeAbrir } from "./abrir-apps";
import { AvisoEstudio, useEstudio } from "./aviso-estudio";
import { pedir, useSondeo } from "./comun";
import { useNombreEnMenu, useTextoDestino } from "@/i18n/destinos";
import { GRUPOS_HERRAMIENTAS, herramientasDe, type Herramienta } from "@/lib/herramientas-inicio";

interface FilaMedia { app: string; nombre: string; instalada: string | null }

const NOMBRE_PROGRAMA: Record<string, string> = { artcraft: "ArtCraft", avnac: "Avnac Studio" };

/** El programa que falta instalar para usar la herramienta: `null` si está lista (o si todavía no se sabe). */
export function faltaInstalar(h: Herramienta, media: FilaMedia[] | null): string | null {
  const app = h.escritorio?.app ?? h.app;
  if (!app || !media) return null;
  const fila = media.find((m) => m.app === app);
  if (!fila || fila.instalada) return null;
  return fila.nombre;
}

function Icono({ d, className = "size-5" }: { d: string; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <path d={d} />
    </svg>
  );
}

function Contenido({ h, falta }: { h: Herramienta; falta: string | null }) {
  const t = useTranslations("inicio");
  const th = useTranslations("herramientas");
  const nombre = useNombreEnMenu();
  const e = h.escritorio;
  return (
    <>
      <span className="grid size-10 shrink-0 place-items-center rounded-[10px] text-white shadow-[inset_0_1px_0_rgb(255_255_255/.18)]" style={{ background: `linear-gradient(180deg, ${h.color}, color-mix(in srgb, ${h.color} 72%, black))` }}>
        <Icono d={h.icono} />
      </span>
      <span className="min-w-0 flex-1 space-y-1.5">
        <span className="flex flex-wrap items-center gap-2">
          <span className="text-[15px] font-semibold leading-snug text-white">{nombre(h)}</span>
          {h.insignia && (
            <span className="rounded-full bg-[#0a84ff]/15 px-2 py-0.5 text-[11px] font-semibold tracking-normal text-enlace">
              {h.insignia === "nuevo" ? t("nuevo") : t("beta")}
            </span>
          )}
        </span>
        <span className="block text-sm leading-relaxed text-tenue">{th(h.id)}</span>
        {(falta || e) && (
          <span className="block text-xs text-tenue/80">
            {falta ? t("seInstala", { nombre: falta })
              : e!.donde ? t("seAbreEnElige", { programa: NOMBRE_PROGRAMA[e!.app]!, donde: e!.donde })
              : t("seAbreEn", { programa: NOMBRE_PROGRAMA[e!.app]! })}
          </span>
        )}
      </span>
      <span className="self-center text-[#636366] transition-colors group-hover:text-tenue" aria-hidden="true">
        <Icono d="m9 6 6 6-6 6" className="size-4" />
      </span>
    </>
  );
}

const TARJETA = "group flex h-full w-full items-start gap-4 rounded-[var(--radius-tarjeta)] border border-white/[.06] bg-panel p-4 text-left transition-[background-color,transform] duration-150 ease-[var(--ease-out)] [@media(hover:hover)_and_(pointer:fine)]:hover:bg-elevado active:scale-[.99] motion-reduce:active:scale-100 disabled:cursor-wait disabled:opacity-60";

export function EspacioCrear() {
  const { datos: media } = useSondeo<FilaMedia[]>("/api/media", 60_000, undefined, { recordar: true });
  const [abriendo, setAbriendo] = useState<string | null>(null);
  const estudio = useEstudio();
  const [aviso, setAviso] = useState<{ tipo: "ok" | "error"; texto: string } | null>(null);
  const router = useRouter();
  const t = useTranslations("inicio");
  const tGrupo = useTranslations("grupos");
  const [busqueda, buscar] = useState("");
  const [abiertos, ampliar] = useState<Record<string, boolean>>({});
  const texto = useTextoDestino();
  const normalizar = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
  const q = normalizar(busqueda);
  const grupos = GRUPOS_HERRAMIENTAS.map((id) => ({
    id, titulo: tGrupo(id), herramientas: herramientasDe(id).filter((h) => !q || normalizar(Object.values(texto(h)).join(" ")).includes(q)),
  })).filter((g) => g.herramientas.length);

  async function abrir(h: Herramienta) {
    const e = h.escritorio!;
    // Dentro de Geeper: a la pantalla del programa, que lo abre ahí mismo.
    if (dondeAbrir() === "dentro") {
      router.push(`/media/${e.app}${e.donde ? `?elige=${encodeURIComponent(e.donde)}` : ""}`);
      return;
    }
    setAbriendo(h.id);
    setAviso(null);
    try {
      await pedir(`/api/media/${e.app}/escritorio`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ accion: "abrir", donde: "ventana" }) });
      const programa = NOMBRE_PROGRAMA[e.app]!;
      setAviso({ tipo: "ok", texto: e.donde ? t("abriendoElige", { programa, donde: e.donde }) : t("abriendo", { programa }) });
    } catch (err) {
      setAviso({ tipo: "error", texto: t("noSePudoAbrir", { error: (err as Error).message }) });
    } finally {
      setAbriendo(null);
    }
  }

  return (
    <div className="mb-10">
      {estudio.listo && <AvisoEstudio e={estudio.datos} />}
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <h1 className="titulo-pagina">{t("titulo")}</h1>
          <p>{t("subtitulo")}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href="/videos" className="boton">{t("misVideos")}</Link>
          <Link href="/trabajos" className="boton">{t("revisarTrabajos")}</Link>
        </div>
      </header>
      {aviso && (
        <p role={aviso.tipo === "error" ? "alert" : "status"}
          className={`mt-6 rounded-[var(--radius-control)] border px-3 py-2 text-sm ${aviso.tipo === "ok" ? "border-emerald-800 bg-emerald-950/50" : "border-red-800 bg-red-950/50"}`}>
          {aviso.texto}
        </p>
      )}
      <input className="campo mt-5 w-full max-w-lg" type="search" aria-label={t("buscarHerramienta")} placeholder={t("buscarHerramienta")} value={busqueda} onChange={(e) => buscar(e.target.value)} />
      {!grupos.length && <p className="mt-4 text-tenue" role="status">{t("sinHerramientas")}</p>}
      {grupos.map((g, i) => (
        <section key={g.id} aria-labelledby={`herramientas-${g.id}`} className={i > 0 ? "mt-10" : "mt-8"}>
          <h2 id={`herramientas-${g.id}`} className="mb-3 text-xl font-semibold tracking-[-.01em]">{g.titulo}</h2>
          <ul id={`lista-${g.id}`} className="rejilla-tarjetas gap-3">
            {g.herramientas.slice(0, q || abiertos[g.id] ? undefined : 3).map((h) => {
              const falta = faltaInstalar(h, media);
              return (
                <li key={h.id}>
                  {h.escritorio && !falta ? (
                    <button type="button" className={TARJETA} disabled={abriendo !== null} aria-busy={abriendo === h.id || undefined} onClick={() => void abrir(h)}>
                      <Contenido h={h} falta={falta} />
                    </button>
                  ) : (
                    <Link href={falta && h.escritorio ? "/media" : h.ruta} className={TARJETA}>
                      <Contenido h={h} falta={falta} />
                    </Link>
                  )}
                </li>
              );
            })}
          </ul>
          {!q && g.herramientas.length > 3 && (
            <button type="button" className="boton mt-3" aria-controls={`lista-${g.id}`} aria-expanded={!!abiertos[g.id]}
              onClick={() => ampliar((a) => ({ ...a, [g.id]: !a[g.id] }))}>
              {abiertos[g.id] ? t("menosHerramientas") : t("masHerramientas", { n: g.herramientas.length - 3 })}
            </button>
          )}
        </section>
      ))}
    </div>
  );
}
