"use client";

/**
 * Configuración de todo Geeper, como la del ArtCraft Launcher: secciones a la izquierda, ajustes al centro y un
 * resumen a la derecha. Lo general, la IA y la privacidad son de Geeper; Apps, Actualizaciones, Apariencia,
 * Almacenamiento, Fuentes y Avanzado vienen de la configuración de las apps (media-ajustes.tsx).
 */
import { ActualizarApp } from "./actualizar-app";
import Link from "next/link";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { pedir, useSondeo } from "./comun";
import { AjustesOpiniones, abrirCuentanos } from "./dialogo-opinion";
import { FilaAvisarAfuera } from "./avisar-afuera";
import { FilaIslote } from "./islote";
import { FilaTele } from "./ver-tv";
import { AvisoPrivados } from "./aviso-privados";
import { PanelCuentas } from "./cuentas-ia";
import { ModelosIaBajar } from "./modelos-ia-bajar";
import { sinCraft, type FilaApp } from "./media";
import { AVISO_RECORDADO, useRecordar } from "./use-recordar";
import { AJUSTES_INICIALES, BOTON, Caja, ConfiguracionMedia, Dato, Fila, Lateral, type AjustesMedia } from "./media-ajustes";
import { TEXTO_PRUEBA, type AjustesFuentes } from "./media-fuentes";
import { ExploradorArchivos } from "./explorador-archivos";
import { FilaMiCarpeta } from "./mi-carpeta";
import { SelectorIdioma } from "./selector-idioma";
import { GrupoSelectores, SelectorModelo } from "./selector-modelo";
import { TAREAS_IA, type TareaIa } from "@/lib/modelos-ia-tareas";
import { ES_WEB } from "@/lib/web";
import { useEstilo, useTema } from "./tema";
import { GrupoVentanas, usePaginado } from "./ventanas";

/** Lo que se genera con IA, en palabras de la persona: «ajustes.configuracion.que.<tarea>». Las que no están ahí no se muestran. */
const CON_NOMBRE: ReadonlySet<TareaIa> = new Set<TareaIa>([
  "guion",
  "imagen-video",
  "ganchos",
  "segunda-mirada",
  "ideas-tema",
  "titulos",
  "publicacion",
  "traducir",
  "asistente",
  "invitacion",
  "anuncios",
  "lanzamiento",
  "escenas",
  "ideas-3d",
  "imagen-escena",
  "programas",
  "webs",
  "programa-chat",
  "retrato",
  "invitacion-foto",
  "invitacion-qr",
  "presentador",
  "musica",
  "efectos",
  "persona",
  "camara",
  "segunda-pasada",
  "editar-palabras",
  "voz-disenada",
]);

const tareas = Object.entries(TAREAS_IA) as [TareaIa, (typeof TAREAS_IA)[TareaIa]][];
const elegibles = tareas.filter(([t, d]) => d.tipo !== "fijo" && CON_NOMBRE.has(t));
const fijas = tareas.filter(([t, d]) => d.tipo === "fijo" && CON_NOMBRE.has(t));

export function ConfiguracionGeeper({ inicial }: { inicial?: string }) {
  const t = useTranslations("ajustes.configuracion");
  const queHace = (tarea: TareaIa) => t(`que.${tarea}` as never);
  const [ajustesGuardados, setAjustes] = useRecordar<Partial<AjustesMedia>>("geeper:media:ajustes", {});
  const ajustes: AjustesMedia = { ...AJUSTES_INICIALES, ...ajustesGuardados };
  const { tema, elegir: elegirTema } = useTema();
  const { estilo, elegir: elegirEstilo } = useEstilo();
  const [fuentesGuardadas, setFuentes] = useRecordar<Partial<AjustesFuentes>>("geeper:media:letras", {});
  const ajustesFuentes: AjustesFuentes = { sub: "todas", categoria: "todas", orden: "popular", soloVariables: false, variosEstilos: false, texto: TEXTO_PRUEBA, tamano: 36, ...fuentesGuardadas };
  const [vista, setVista] = useRecordar<"cuadricula" | "lista">("geeper:media:vista", "cuadricula");
  const { datos, recargar } = useSondeo<FilaApp[]>("/api/media", Infinity, undefined, { recordar: true });
  const [revisando, setRevisando] = useState(false);

  const { pagina, botones } = usePaginado(elegibles, [8, 5]);

  const apps = (datos ?? []).map((a) => ({ ...a, nombre: sinCraft(a.nombre) }));
  const comprobado = datos?.find((a) => a.comprobado)?.comprobado ?? null;

  async function revisarAhora() {
    setRevisando(true);
    try { await pedir("/api/media?revisar=1"); } catch { /* la lista lo avisa */ }
    await recargar();
    setRevisando(false);
  }

  const modelos = (
    <div className="space-y-3">
      <p className="text-sm text-tenue">{t("alcanceModelo")}</p>
      <GrupoSelectores>
        <Caja titulo={t("queModelo")}>
          {pagina.map(([tarea]) => (
            <Fila key={tarea} titulo={queHace(tarea)}>
              <SelectorModelo tarea={tarea} etiqueta={t("modelo")} pastilla className="max-w-full" />
            </Fila>
          ))}
        </Caja>
      </GrupoSelectores>
      {botones}
      <Lateral titulo={t("mismoModelo.titulo")}>
        <p className="text-sm text-tenue">{t("mismoModelo.ayuda")}</p>
        <ul className="space-y-2 text-sm">
          {fijas.map(([tarea, d]) => (
            <li key={tarea}><span className="font-medium">{queHace(tarea)}</span><br /><span className="text-tenue">{"nombre" in d ? d.nombre : ""}</span></li>
          ))}
        </ul>
      </Lateral>
    </div>
  );

  const extras = [
    {
      valor: "general",
      texto: t("general"),
      centro: (
        <>
          <AvisoPrivados />
          <Caja>
            {/* En la web el idioma todavía no se puede cambiar (src/i18n/request.ts). */}
            {!ES_WEB && <SelectorIdioma />}
            <Fila titulo={t("modo.titulo")} ayuda={t("modo.ayuda")}>
              <div role="radiogroup" aria-label={t("modo.titulo")} className="segmentado shrink-0">
                {(["oscuro", "claro", "automatico"] as const).map((v) => (
                  <button key={v} type="button" role="radio" aria-checked={tema === v} className="segmento" onClick={() => elegirTema(v)}>{t(`modo.${v}`)}</button>
                ))}
              </div>
            </Fila>
            <Fila titulo={t("estilo.titulo")} ayuda={t("estilo.ayuda")}>
              <div role="radiogroup" aria-label={t("estilo.titulo")} className="segmentado shrink-0">
                {(["mystify", "clasico"] as const).map((v) => (
                  <button key={v} type="button" role="radio" aria-checked={estilo === v} className="segmento" onClick={() => elegirEstilo(v)}>{t(`estilo.${v}`)}</button>
                ))}
              </div>
            </Fila>
            <FilaAvisarAfuera />
            {!ES_WEB && <FilaIslote />}
            {!ES_WEB && <FilaTele />}
            {!ES_WEB && <ExploradorArchivos />}
            {!ES_WEB && <FilaMiCarpeta />}
          </Caja>
          <ActualizarApp />
        </>
      ),
      lateral: (
        <Lateral titulo={t("lateral.titulo")}>
          <Dato k={t("lateral.appsInstaladas")} v={datos ? t("lateral.appsDe", { n: apps.filter((a) => a.instalada).length, total: apps.length }) : "…"} />
          <div className="space-y-2 border-t border-borde pt-3 text-sm">
            <p className="text-tenue">{t("lateral.todoLocal")}</p>
            <Link className="underline" href="/sistema">{t("lateral.revisarEquipo")}</Link>
            {!ES_WEB && <><br /><Link className="underline" href="/sistema/web">{t("lateral.usarNavegador")}</Link></>}
          </div>
        </Lateral>
      ),
    },
    {
      valor: "opiniones",
      texto: t("opiniones"),
      centro: (
        <>
          <Caja titulo={t("comunidad")}>
            <Fila titulo={t("cuentanos.titulo")} ayuda={t("cuentanos.ayuda")}>
              <button type="button" className={BOTON} onClick={() => abrirCuentanos()}>{t("cuentanos.boton")}</button>
            </Fila>
          </Caja>
          <AjustesOpiniones />
        </>
      ),
    },
    {
      valor: ES_WEB ? "modelos" : "ia",
      texto: ES_WEB ? t("modelos") : t("ia"),
      centro: ES_WEB ? modelos : (
        <GrupoVentanas grupo="ajustes-ia" etiqueta={t("ia")} arriba
          porDefecto={inicial === "modelos" ? "modelos" : inicial === "bajar" ? "bajar" : "cuentas"} items={[
          { id: "cuentas", titulo: t("tusCuentas"), contenido: <Caja><div className="px-4 py-3.5"><PanelCuentas /></div></Caja> },
          { id: "bajar", titulo: t("descargasIa"), contenido: <ModelosIaBajar /> },
          { id: "modelos", titulo: t("modelos"), contenido: modelos },
        ]} />
      ),
    },
  ];

  return (
    <div className="space-y-3 lg:space-y-4">
      <div>
        <h1 className="titulo-pagina">{t("titulo")}</h1>
        <p className="mt-1 max-w-none! text-sm text-tenue max-sm:hidden">
          {t("intro")}
        </p>
      </div>
      <ConfiguracionMedia ajustes={ajustes} cambiar={(a) => setAjustes({ ...ajustesGuardados, ...a })} fuentes={ajustesFuentes} cambiarFuentes={(a) => setFuentes({ ...fuentesGuardadas, ...a })}
        vista={vista} cambiarVista={setVista} apps={apps} comprobado={comprobado} revisarAhora={() => void revisarAhora()} revisando={revisando}
        extras={extras} inicial={!ES_WEB && (inicial === "modelos" || inicial === "bajar") ? "ia" : inicial}
        restablecer={() => {
          for (const k of ["ajustes", "letras", "origen", "grupo", "orden", "vista", "fijadas", "vistos"]) {
            try { localStorage.removeItem(`geeper:media:${k}`); } catch { /* sin almacenamiento */ }
          }
          window.dispatchEvent(new Event(AVISO_RECORDADO));
        }} />
    </div>
  );
}
