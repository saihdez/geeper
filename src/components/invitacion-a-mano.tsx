"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import type { Invitacion } from "@/lib/invitaciones/esquema";
import { useAngosta } from "./ventanas";
import { Aviso, pedir, useSondeo } from "./comun";

type Mensaje = { geeper: "retoque"; clave: string; texto: string } | { geeper: "retoque"; seccion: string; oculta: boolean };

/**
 * «Corregir a mano»: la invitación terminada en un iframe aislado (srcDoc, sólo scripts) donde cada texto
 * se escribe en su lugar y cada parte se puede ocultar. El iframe avisa con postMessage; aquí se juntan los
 * cambios y se guardan de una vez.
 */
export function InvitacionAMano({ slug }: { slug: string }) {
  const t = useTranslations("invitaciones.aMano");
  const router = useRouter();
  const { datos, error } = useSondeo<{ invitacion: Invitacion }>(`/api/invitaciones/${slug}`, 3_600_000);
  const [html, setHtml] = useState<string | null>(null);
  const [falla, setFalla] = useState<string | null>(null);
  const [textos, setTextos] = useState<Record<string, string>>({});
  const [ocultas, setOcultas] = useState<string[] | null>(null);
  const [guardando, setGuardando] = useState(false);
  const marco = useRef<HTMLIFrameElement>(null);
  const inv = datos?.invitacion;
  const listas = ocultas ?? inv?.ocultas ?? [];
  const cambios = Object.keys(textos).length + (ocultas && ocultas.join() !== (inv?.ocultas ?? []).join() ? 1 : 0);
  const retocados = Object.keys(inv?.retoques ?? {}).length + (inv?.ocultas?.length ?? 0);

  useEffect(() => {
    let vivo = true;
    pedir<{ html: string }>(`/api/invitaciones/${slug}/a-mano`)
      .then((r) => vivo && setHtml(r.html))
      .catch((e: unknown) => vivo && setFalla(e instanceof Error ? e.message : String(e)));
    return () => {
      vivo = false;
    };
  }, [slug]);

  useEffect(() => {
    function alRecibir(e: MessageEvent) {
      if (e.source !== marco.current?.contentWindow) return;
      const m = e.data as Mensaje;
      if (!m || m.geeper !== "retoque") return;
      if ("clave" in m && typeof m.clave === "string" && typeof m.texto === "string") {
        setTextos((x) => ({ ...x, [m.clave]: m.texto.slice(0, 1200) }));
      } else if ("seccion" in m && typeof m.seccion === "string") {
        setOcultas((o) => {
          const base = new Set(o ?? inv?.ocultas ?? []);
          if (m.oculta) base.add(m.seccion);
          else base.delete(m.seccion);
          return [...base].sort();
        });
      }
    }
    window.addEventListener("message", alRecibir);
    return () => window.removeEventListener("message", alRecibir);
  }, [inv?.ocultas]);

  useEffect(() => {
    if (!cambios) return;
    const avisar = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", avisar);
    return () => window.removeEventListener("beforeunload", avisar);
  }, [cambios]);

  async function guardar(cuerpo: { textos: Record<string, string>; ocultas: string[] }) {
    setGuardando(true);
    setFalla(null);
    try {
      const r = await pedir<{ avisos: string[] }>(`/api/invitaciones/${slug}/a-mano`, { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify(cuerpo) });
      setTextos({});
      setOcultas(null);
      router.push(`/invitaciones/${slug}${r.avisos.length ? `?avisos=${encodeURIComponent(JSON.stringify(r.avisos))}` : ""}`);
    } catch (e) {
      setFalla(e instanceof Error ? e.message : String(e));
      setGuardando(false);
    }
  }

  function volverAlOriginal() {
    if (!inv || !confirm(t("confirmarOriginal"))) return;
    void guardar({ textos: Object.fromEntries(Object.keys(inv.retoques ?? {}).map((k) => [k, ""])), ocultas: [] });
  }

  const angosta = useAngosta();
  if (error) return <Aviso tipo="error">{error}</Aviso>;
  if (!inv) return <p className="text-sm text-tenue">{t("cargando")}</p>;

  return (
    <div className="grid gap-3 lg:grid-cols-[auto_1fr] lg:gap-8">
      <div className="min-w-0 max-lg:order-last lg:mx-auto">
        <div className="mx-auto h-[clamp(26rem,calc(100dvh_-_21rem),50rem)] w-[410px] max-w-full rounded-3xl border-4 border-neutral-800 bg-black shadow-2xl lg:h-[clamp(560px,calc(100dvh_-_7rem),800px)] lg:rounded-[2.6rem] lg:border-[10px]">
          {html ? (
            <iframe ref={marco} title={t("tituloMarco", { nombres: inv.nombres })} srcDoc={html} sandbox="allow-scripts" className="h-full w-full rounded-[1.25rem] bg-white lg:rounded-[2rem]" />
          ) : (
            <p className="p-6 text-sm text-tenue">{falla ? "" : t("abriendo")}</p>
          )}
        </div>
      </div>

      <div className="space-y-3 lg:space-y-5">
        <div>
          <Link href={`/invitaciones/${slug}`} className="text-xs text-tenue hover:text-white">{t("volver")}</Link>
          <h1 className="titulo-pagina">{t("titulo")}</h1>
          <p className="text-sm text-tenue">{inv.nombres}</p>
        </div>
        <details key={String(angosta)} open={!angosta} className="space-y-3 text-sm">
          <summary className="cursor-pointer font-medium lg:hidden">{t("comoSeHace")}</summary>
        <ol className="list-decimal space-y-2 pl-5">
          <li>{t("paso1")}</li>
          <li>{t.rich("paso2", { b: (c) => <b>{c}</b> })}</li>
          <li>{t.rich("paso3", { b: (c) => <b>{c}</b> })}</li>
        </ol>
        <p className="text-xs text-tenue">
          {t("avnac")}
        </p>
        <p className="text-xs text-tenue">
          {t("fechaNota")}
        </p>
        </details>
        {falla && <Aviso tipo="error">{falla}</Aviso>}
        <div className="flex flex-wrap gap-2">
          <button type="button" className="boton boton-primario" disabled={!cambios || guardando} onClick={() => guardar({ textos, ocultas: listas })}>
            {guardando ? t("guardando") : cambios ? t("guardarN", { n: cambios }) : t("guardar")}
          </button>
          <Link className="boton" href={`/invitaciones/${slug}`}>{cambios ? t("salirSinGuardar") : t("salir")}</Link>
          {retocados > 0 && <button type="button" className="boton" disabled={guardando} onClick={volverAlOriginal}>{t("volverOriginal")}</button>}
        </div>
        {retocados > 0 && !cambios && <p className="text-xs text-tenue">{t("yaTiene", { n: retocados })}</p>}
      </div>
    </div>
  );
}
