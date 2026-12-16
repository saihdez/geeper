"use client";
/**
 * Los nombres del catálogo de Anuncios (src/lib/anuncios/catalogo.ts, que comparte el servidor y sigue en
 * español) en el idioma de la interfaz: «anuncios.catalogo.<grupo>.<id>».
 */
import { useLocale, useTranslations } from "next-intl";
import { useCallback } from "react";
import { CATEGORIAS_SENSIBLES } from "@/lib/anuncios/catalogo";
import { TIPOS_GANCHO } from "@/lib/anuncios/espia";
import { reconocerFrase } from "@/lib/frases-servidor";
import type { IdSeccion } from "@/lib/paquetes/secciones";
import frasesEs from "../../mensajes/es/frases/anuncios.json";
import servidorEs from "../../mensajes/es/servidor.json";

export type IdMarco = "aida" | "pas" | "bab" | "4p" | "fab" | "historia";

export type IdObjetivo = "reconocimiento" | "trafico" | "interaccion" | "clientes" | "ventas" | "app";
export type IdCategoria =
  | "ninguna" | "salud" | "finanzas" | "vivienda" | "empleo" | "alcohol" | "apuestas" | "politica" | "menores" | "citas" | "cripto" | "suscripciones" | "otra";
export type IdUbicacion =
  | "youtube-shorts" | "youtube-instream" | "tiktok-infeed" | "instagram-reels" | "instagram-stories" | "instagram-feed"
  | "facebook-reels" | "facebook-stories" | "facebook-feed" | "linkedin-video";
export type IdVariable = "gancho" | "oferta" | "cta" | "formato" | "voz" | "plantilla" | "otra";
export type IdUnidad = "usuario" | "geo" | "campana";
export type IdProducto = "farol" | "booka" | "delfin";

/** El botón del anuncio se guarda con su texto en español; este es su id en los mensajes. */
const ID_BOTON: Record<string, "masInfo" | "comprar" | "registrarte" | "descargar" | "reservar" | "contactar" | "verMas" | "suscribirte" | "instalar"> = {
  "Más información": "masInfo", Comprar: "comprar", Registrarte: "registrarte", Descargar: "descargar", Reservar: "reservar",
  Contactar: "contactar", "Ver más": "verMas", Suscribirte: "suscribirte", Instalar: "instalar",
};

export function useCatalogoAnuncios() {
  const t = useTranslations("anuncios.catalogo");
  /** Una clave que no está en el catálogo (datos viejos) se muestra tal cual. */
  const ubicacion = useCallback((id: string) => (t.has(`ubicaciones.${id}` as never) ? t(`ubicaciones.${id as IdUbicacion}`) : id), [t]);
  const marco = useCallback(
    (id: IdMarco, preguntas: number) => ({
      nombre: t(`marcos.${id}.nombre`),
      preguntas: Array.from({ length: preguntas }, (_, i) => t(`marcos.${id}.p${i + 1}` as never)),
      riesgos: t(`marcos.${id}.riesgos`),
    }),
    [t],
  );
  return {
    ubicacion,
    objetivo: (id: IdObjetivo) => t(`objetivos.${id}`),
    categoria: (id: IdCategoria) => t(`categorias.${id}`),
    producto: (id: IdProducto) => t(`productos.${id}`),
    variable: (id: IdVariable) => t(`variables.${id}`),
    unidad: (id: IdUnidad) => t(`unidades.${id}`),
    boton: (texto: string) => { const id = ID_BOTON[texto]; return id ? t(`botones.${id}`) : texto; },
    /** «Descubrimiento», «Lista»… (los tipos de gancho de «Qué le funciona a otros»); uno desconocido se deja igual. */
    tipoGancho: (texto: string) => { const i = TIPOS_GANCHO.indexOf(texto as never); return i >= 0 ? t(`tiposGancho.${ID_TIPO[i]!}`) : texto; },
    /** La métrica de una cuenta («vistas» o «me gusta»). */
    metrica: (texto: string) => (texto === "vistas" ? t("metricas.vistas") : texto === "me gusta" ? t("metricas.megusta") : texto),
    redOtra: () => t("redes.otra"),
    veredicto: (id: "listo" | "todavia-no" | "falta") => t(`veredictos.${id}`),
    lente: (id: "ofertas" | "monopolio" | "producto") => t(`lentes.${id}`),
    seccion: (id: IdSeccion) => ({ nombre: t(`secciones.${id}.nombre`), que: t(`secciones.${id}.que`) }),
    ninguno: t("marcos.ninguno.nombre"),
    marco,
  };
}

const ID_TIPO = ["descubrimiento", "reemplazo", "llamado", "tutorial", "metodo", "contrario", "comparacion", "advertencia", "noticia", "lista", "pov", "energia", "exageracion", "pregunta", "historia", "otro"] as const;

/** Las etiquetas de las categorías delicadas, en minúscula, para encontrar su id aunque el texto venga en minúscula. */
const ID_CATEGORIA = new Map((Object.entries(CATEGORIAS_SENSIBLES) as [IdCategoria, string][]).map(([id, nombre]) => [nombre.toLowerCase(), id]));
const ID_BOTON_BAJO = new Map(Object.entries(ID_BOTON).map(([b, id]) => [b.toLowerCase(), id]));

let bajas: Map<string, string> | null = null;
/** Las frases sin variables, por su texto en minúscula (un título que armó `toLowerCase()` sobre el nombre de un chequeo). */
function indiceBajas(): Map<string, string> {
  bajas ??= new Map([...Object.values(servidorEs.frases), ...Object.values(frasesEs)].filter((f) => !f.includes("{")).map((f) => [f.toLowerCase(), f]));
  return bajas;
}

/** «Idea distinta» → «idea distinta»; una sigla («IA»…) se queda como está. */
const bajarInicial = (s: string) => (/^\p{Lu}\p{Ll}/u.test(s) ? s.charAt(0).toLowerCase() + s.slice(1) : s);
const subirInicial = (s: string) => s.charAt(0).toLocaleUpperCase("es") + s.slice(1);

/**
 * Los textos que arman las librerías de Anuncios en español (chequeos de la revisión, siguiente paso, lectura
 * de la prueba, «Antes de lanzar», plantillas, errores de la búsqueda…), dichos en el idioma de la interfaz.
 * Como `useFraseServidor`, pero las partes variables que son otra frase también se dicen (el nombre de un
 * chequeo dentro de un título, un botón dentro de una evidencia) y entiende lo que armó `toLowerCase()`
 * o una lista separada por « · » o «, ». Lo que no se conoce (nombres de la persona, lo que escribió la IA) se deja.
 */
export function useFraseAnuncios() {
  const t = useTranslations("servidor.frases");
  const tc = useTranslations("anuncios.catalogo");
  const idioma = useLocale();
  return useCallback((texto: string): string => {
    if (idioma === "es" || !texto) return texto;
    const decir = (s: string, nivel: number): string => {
      if (!s || nivel > 5) return s;
      const siguiente = (v: string) => decir(v, nivel + 1);
      const frase = (x: string) => {
        const r = reconocerFrase(x);
        return r ? t(r.clave as never, Object.fromEntries(Object.entries(r.valores).map(([k, v]) => [k, siguiente(v)])) as never) : null;
      };
      const exacta = frase(s);
      if (exacta !== null) return exacta;
      const boton = ID_BOTON_BAJO.get(s.toLowerCase());
      if (boton) return tc(`botones.${boton}`);
      const categoria = ID_CATEGORIA.get(s.toLowerCase());
      if (categoria) return tc(`categorias.${categoria}`);
      // Un nombre que pasó por `toLowerCase()`: se busca con la inicial en mayúscula o por el texto entero en minúscula.
      if (/^\p{Ll}/u.test(s)) {
        const grande = frase(subirInicial(s));
        if (grande !== null) return bajarInicial(grande);
        const baja = indiceBajas().get(s);
        if (baja) return bajarInicial(siguiente(baja));
      }
      for (const sep of [" · ", ", "]) {
        if (!s.includes(sep)) continue;
        const partes = s.split(sep);
        const dichas = partes.map(siguiente);
        if (dichas.some((d, i) => d !== partes[i])) return dichas.join(sep);
      }
      return s;
    };
    return decir(texto, 0);
  }, [t, tc, idioma]);
}
