"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { useFraseServidor } from "@/i18n/textos";
import { dondeAbrir, inicioDe, enEstaComputadora, useVistaLista, type Apertura } from "./abrir-apps";
import { Aviso, pedir } from "./comun";

type Estado =
  | { fase: "abriendo" }
  | { fase: "dentro"; puerto: number }
  | { fase: "ventana"; motivo?: string }
  | { fase: "lejos" }
  | { fase: "error"; texto: string };

/**
 * Un programa instalado (ArtCraft, Avnac Studio, Craft Anything, AniCraft…) abierto dentro de Geeper, a
 * pantalla completa. Se abre en su propia ventana sólo si la persona lo eligió en Apps → Ajustes, o con el
 * botón de arriba; si el programa no puede mostrarse dentro, se abre en su ventana y se avisa.
 */
export function ProgramaIntegrado({ app, nombre, importar, elige }: { app: string; nombre: string; importar?: string; elige?: string }) {
  const t = useTranslations("shady.integrado");
  const fr = useFraseServidor();
  const router = useRouter();
  const [estado, setEstado] = useState<Estado>({ fase: "abriendo" });
  const vista = useVistaLista(estado.fase === "dentro" ? estado.puerto : null);

  // A pantalla completa: sin la barra de desplazamiento de la página de atrás.
  useEffect(() => {
    const html = document.documentElement.style;
    const { overflow, scrollbarGutter } = html;
    html.overflow = "hidden";
    html.scrollbarGutter = "auto";
    return () => {
      html.overflow = overflow;
      html.scrollbarGutter = scrollbarGutter;
    };
  }, []);

  async function abrir(donde: "dentro" | "ventana") {
    try {
      const a = await pedir<Apertura>(`/api/media/${app}/escritorio`, {
        method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ accion: "abrir", donde, ...(inicioDe(app).compatible ? { compatible: true } : {}) }),
      });
      setEstado(a.donde === "dentro" ? { fase: "dentro", puerto: a.puerto } : { fase: "ventana", motivo: a.motivo });
    } catch (e) {
      setEstado({ fase: "error", texto: e instanceof Error ? e.message : String(e) });
    }
  }

  useEffect(() => {
    // El programa corre en esta computadora: desde otra (la web, el teléfono) no se puede mostrar dentro.
    void Promise.resolve().then(() => (enEstaComputadora() ? abrir(dondeAbrir(app)) : setEstado({ fase: "lejos" })));
    // Se abre una vez al entrar; abrir() no cambia entre renders en lo que importa.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [app]);

  async function cerrar(volver: boolean) {
    await pedir(`/api/media/${app}/escritorio`, {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ accion: "cerrar" }),
    }).catch(() => undefined);
    if (volver) router.push("/media");
  }

  async function aSuVentana() {
    setEstado({ fase: "abriendo" });
    await cerrar(false);
    await abrir("ventana");
  }

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-[#1b1b1b]">
      <div className="flex h-10 shrink-0 items-center gap-3 border-b border-borde bg-fondo px-3 text-sm">
        <Link href="/media" className="text-tenue hover:text-white">{t("apps")}</Link>
        <span className="font-medium">{nombre}</span>
        {estado.fase === "dentro" && (
          <span className="ml-auto flex items-center gap-3">
            <button type="button" className="text-xs text-tenue underline" onClick={() => void aSuVentana()}>{t("ventanaPropia")}</button>
            <button type="button" className="text-xs text-tenue underline" onClick={() => void cerrar(true)}>{t("cerrar", { nombre })}</button>
          </span>
        )}
      </div>
      {elige && !importar && estado.fase === "dentro" && (
        <p className="shrink-0 border-b border-borde bg-fondo px-3 py-1.5 text-xs text-tenue">
          {t.rich("elige", { nombre, opcion: elige, b: (c) => <b>{c}</b> })}
        </p>
      )}
      {importar && estado.fase === "dentro" && (
        <p className="shrink-0 border-b border-borde bg-fondo px-3 py-1.5 text-xs text-tenue">
          {t.rich("importar", { nombre, archivo: importar, b: (c) => <b>{c}</b> })}
        </p>
      )}
      {estado.fase === "dentro" && vista ? (
        <iframe title={nombre} src={`http://127.0.0.1:${vista}/`} className="w-full flex-1 border-0 bg-[#1b1b1b]"
          allow="clipboard-read; clipboard-write; fullscreen" />
      ) : (
        <div className="m-auto max-w-md space-y-3 p-6 text-center text-sm">
          {(estado.fase === "abriendo" || estado.fase === "dentro") && <p role="status">{t("abriendo", { nombre })}</p>}
          {estado.fase === "ventana" && (
            <>
              <p>{t("seAbrio", { nombre })}</p>
              {estado.motivo && <p className="text-tenue">{fr(estado.motivo)}</p>}
              <Link href="/media" className="boton inline-block">{t("volverApps")}</Link>
            </>
          )}
          {estado.fase === "lejos" && (
            <Aviso tipo="info">{t("lejos", { nombre })}</Aviso>
          )}
          {estado.fase === "error" && (
            <>
              <Aviso tipo="error">{fr(estado.texto, true)}</Aviso>
              <Link href="/media" className="boton inline-block">{t("irApps")}</Link>
            </>
          )}
        </div>
      )}
    </div>
  );
}
