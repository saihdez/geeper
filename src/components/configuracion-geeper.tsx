"use client";

/**
 * Configuración de todo Geeper, como la del ArtCraft Launcher: secciones a la izquierda, ajustes al centro y un
 * resumen a la derecha. Lo general, la IA y la privacidad son de Geeper; Apps, Actualizaciones, Apariencia,
 * Almacenamiento, Fuentes y Avanzado vienen de la configuración de las apps (media-ajustes.tsx).
 */
import Link from "next/link";
import { useState } from "react";
import { pedir, useSondeo } from "./comun";
import { AjustesOpiniones, abrirCuentanos } from "./dialogo-opinion";
import { AvisoPrivados } from "./aviso-privados";
import { PanelCuentas } from "./cuentas-ia";
import { ModelosIaBajar } from "./modelos-ia-bajar";
import { AVISO_RECORDADO, sinCraft, useRecordar, type FilaApp } from "./media";
import { AJUSTES_INICIALES, BOTON, Caja, ConfiguracionMedia, Dato, Fila, Lateral, type AjustesMedia } from "./media-ajustes";
import { TEXTO_PRUEBA, type AjustesFuentes } from "./media-fuentes";
import { SelectorIdioma } from "./selector-idioma";
import { SelectorModelo } from "./selector-modelo";
import { CLAVE_POSICION_ASISTENTE } from "@/lib/posicion-flotante";
import { TAREAS_IA, type TareaIa } from "@/lib/modelos-ia-tareas";
import { ES_WEB } from "@/lib/web";
import { useTema } from "./tema";

/** Lo que se genera con IA, en palabras de la persona. Las que no están aquí no se muestran. */
const QUE_HACE: Partial<Record<TareaIa, string>> = {
  guion: "Escribir el guion de un video",
  "imagen-video": "Imágenes de los videos",
  ganchos: "Ganchos de los clips",
  "segunda-mirada": "Revisar un video antes de publicarlo",
  "ideas-tema": "Ideas de temas",
  titulos: "Títulos",
  publicacion: "Texto para publicar",
  traducir: "Traducir",
  asistente: "El asistente",
  invitacion: "Invitaciones",
  anuncios: "Anuncios",
  lanzamiento: "Antes de lanzar",
  escenas: "Escenas 3D",
  "imagen-escena": "Imagen de una escena",
  programas: "Programas",
  webs: "Diseñar tu web con la IA",
  "programa-chat": "Copiar una web o una app",
  retrato: "Retratos",
  "invitacion-foto": "Foto de una invitación",
  "invitacion-qr": "Código QR con dibujo",
  presentador: "Presentador",
  musica: "Música",
  efectos: "Efectos de sonido",
  persona: "Mover a una persona",
  camara: "Rehacer la toma",
  "segunda-pasada": "Mejorar un video",
  "editar-palabras": "Cambiar lo que se dice",
  "voz-disenada": "Diseñar una voz",
};

const tareas = Object.entries(TAREAS_IA) as [TareaIa, (typeof TAREAS_IA)[TareaIa]][];
const elegibles = tareas.filter(([t, d]) => d.tipo !== "fijo" && QUE_HACE[t]);
const fijas = tareas.filter(([t, d]) => d.tipo === "fijo" && QUE_HACE[t]);

export function ConfiguracionGeeper({ inicial }: { inicial?: string }) {
  const [ajustesGuardados, setAjustes] = useRecordar<Partial<AjustesMedia>>("geeper:media:ajustes", {});
  const ajustes: AjustesMedia = { ...AJUSTES_INICIALES, ...ajustesGuardados };
  const { tema, elegir: elegirTema } = useTema();
  const [fuentesGuardadas, setFuentes] = useRecordar<Partial<AjustesFuentes>>("geeper:media:letras", {});
  const ajustesFuentes: AjustesFuentes = { sub: "todas", categoria: "todas", orden: "popular", soloVariables: false, variosEstilos: false, texto: TEXTO_PRUEBA, tamano: 36, ...fuentesGuardadas };
  const [vista, setVista] = useRecordar<"cuadricula" | "lista">("geeper:media:vista", "cuadricula");
  const { datos, recargar } = useSondeo<FilaApp[]>("/api/media", Infinity, undefined, { recordar: true });
  const [revisando, setRevisando] = useState(false);
  const [asistenteMovido, setAsistenteMovido] = useState(false);

  const apps = (datos ?? []).map((a) => ({ ...a, nombre: sinCraft(a.nombre) }));
  const comprobado = datos?.find((a) => a.comprobado)?.comprobado ?? null;

  async function revisarAhora() {
    setRevisando(true);
    try { await pedir("/api/media?revisar=1"); } catch { /* la lista lo avisa */ }
    await recargar();
    setRevisando(false);
  }

  function asistenteASuLugar() {
    try { localStorage.removeItem(CLAVE_POSICION_ASISTENTE); } catch { /* sin almacenamiento */ }
    // El asistente escucha este aviso (también llega cuando lo cambia otra ventana).
    window.dispatchEvent(new StorageEvent("storage", { key: CLAVE_POSICION_ASISTENTE }));
    setAsistenteMovido(true);
  }

  const extras = [
    {
      valor: "general",
      texto: "General",
      centro: (
        <>
          <AvisoPrivados />
          <Caja>
            {/* En la web el idioma todavía no se puede cambiar (src/i18n/request.ts). */}
            {!ES_WEB && <SelectorIdioma />}
            <Fila titulo="Modo" ayuda="Oscuro, claro o automático (sigue lo que use tu computadora). También se cambia con el sol o la luna de arriba.">
              <div role="radiogroup" aria-label="Modo" className="segmentado shrink-0">
                {([["oscuro", "Oscuro"], ["claro", "Claro"], ["automatico", "Automático"]] as const).map(([v, texto]) => (
                  <button key={v} type="button" role="radio" aria-checked={tema === v} className="segmento" onClick={() => elegirTema(v)}>{texto}</button>
                ))}
              </div>
            </Fila>
            <Fila titulo="El botón del asistente" ayuda="Lo puedes arrastrar a cualquier lugar de la pantalla. Aquí lo devuelves abajo a la izquierda.">
              <button type="button" className={BOTON} onClick={asistenteASuLugar}>{asistenteMovido ? "Listo" : "Volver a su lugar"}</button>
            </Fila>
          </Caja>
          <Caja titulo="Comunidad">
            <Fila titulo="Cuéntanos qué te falta" ayuda="Una idea, algo que no anda o algo que quieras ver en Geeper.">
              <button type="button" className={BOTON} onClick={() => abrirCuentanos()}>Cuéntanos</button>
            </Fila>
          </Caja>
          <AjustesOpiniones />
        </>
      ),
      lateral: (
        <Lateral titulo="Tu Geeper">
          <Dato k="Apps instaladas" v={datos ? `${apps.filter((a) => a.instalada).length} de ${apps.length}` : "…"} />
          <div className="space-y-2 border-t border-borde pt-3 text-sm">
            <p className="text-tenue">Todo se hace en esta computadora y gratis. La IA de internet sólo se usa si la eliges.</p>
            <Link className="underline" href="/sistema">Revisar el equipo</Link>
            {!ES_WEB && <><br /><Link className="underline" href="/sistema/web">Usar Geeper desde el navegador</Link></>}
          </div>
        </Lateral>
      ),
    },
    {
      valor: "ia",
      texto: "Inteligencia artificial",
      centro: (
        <>
          {!ES_WEB && (
            <Caja titulo="Tus cuentas de IA">
              <div className="px-4 py-3.5"><PanelCuentas /></div>
            </Caja>
          )}
          <Caja titulo="Qué modelo usa cada cosa">
            {elegibles.map(([t]) => (
              <Fila key={t} titulo={QUE_HACE[t]!}>
                <SelectorModelo tarea={t} etiqueta="Modelo" className="max-w-full sm:max-w-sm" />
              </Fila>
            ))}
          </Caja>
          {!ES_WEB && <ModelosIaBajar />}
        </>
      ),
      lateral: (
        <Lateral titulo="Siempre con el mismo modelo">
          <p className="text-sm text-tenue">Para esto hay un solo modelo instalado, así que no hay nada que elegir.</p>
          <ul className="space-y-2 text-sm">
            {fijas.map(([t, d]) => (
              <li key={t}><span className="font-medium">{QUE_HACE[t]}</span><br /><span className="text-tenue">{"nombre" in d ? d.nombre : ""}</span></li>
            ))}
          </ul>
        </Lateral>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      <div>
        <h1 className="titulo-pagina">Configuración</h1>
        <p className="mt-1 max-w-3xl text-sm text-tenue">
          Cómo se ve y cómo funciona Geeper: la IA, tus apps y letras, el espacio en el disco y lo avanzado. Todo se guarda en esta computadora.
        </p>
      </div>
      <ConfiguracionMedia ajustes={ajustes} cambiar={(a) => setAjustes({ ...ajustesGuardados, ...a })} fuentes={ajustesFuentes} cambiarFuentes={(a) => setFuentes({ ...fuentesGuardadas, ...a })}
        vista={vista} cambiarVista={setVista} apps={apps} comprobado={comprobado} revisarAhora={() => void revisarAhora()} revisando={revisando}
        extras={extras} inicial={inicial}
        restablecer={() => {
          for (const k of ["ajustes", "letras", "origen", "grupo", "orden", "vista", "fijadas", "vistos"]) {
            try { localStorage.removeItem(`geeper:media:${k}`); } catch { /* sin almacenamiento */ }
          }
          window.dispatchEvent(new Event(AVISO_RECORDADO));
        }} />
    </div>
  );
}
