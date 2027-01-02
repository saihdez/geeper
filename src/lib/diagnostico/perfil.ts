/**
 * Revisa un perfil de red social con lo que la persona copia de él: las redes no dejan leerlos desde afuera y
 * Geeper no lo intenta. Puro.
 */
import type { Revision, Veredicto } from "./tipos";

export interface DatosPerfil {
  /** El nombre que se ve arriba (no el @). */
  nombre: string;
  bio: string;
  /** Qué vende o hace, con sus palabras. */
  oficio: string;
  /** El enlace de la bio. */
  enlaceBio: string;
  /** La primera línea de sus últimas publicaciones. */
  ganchos: string[];
  /** Los últimos 30 días, de la pantalla de estadísticas. */
  alcance?: number;
  visitas?: number;
  clics?: number;
}

const llano = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
/** Raíces de las palabras con contenido: «repostería» y «repostera» cuentan como la misma. */
const raices = (s: string) => new Set((llano(s).match(/[a-z0-9]{4,}/g) ?? []).filter((p) => !/^(para|como|desde|hasta|sobre|entre|todo|todos|with|from|your)$/.test(p)).map((p) => p.slice(0, 5)));
const comparten = (a: string, b: string) => { const x = raices(a); return [...raices(b)].some((p) => x.has(p)); };

const SALUDO = /^\W*(hola|buen[oa]s|qu[eé] tal|feliz|bienvenid|hello|hi|hey|good morning)\b/i;
/** Lo que en LinkedIn ocupa el lugar del saludo. */
const ANUNCIO = /^\W*(me complace|(muy )?emocionad[oa]|feliz de|(i'?m |i am )?(thrilled|excited|humbled|happy) to)\b/i;
const CURRICULO = /^\W*(soy|me llamo|mi nombre es|i am|i'm|my name is)\b|apasionad|proactiv|orientad[oa] a resultados|passionate|results[- ]driven/i;
const PARA_QUIEN = /\b(para|ayud\p{L}*|te|tu|tus|si (eres|tienes|quieres)|for|help|your?)\b/iu;
const PRUEBA = /\d|\b(clientes|casos|a[ñn]os|premio|certificad|alumn[oa]s|proyectos|clients|years|award|certified)\b/i;
const PRIVADO = /\b(info|informaci[oó]n|precios?)\b.{0,20}\b(privado|dm|inbox|interno)\b|\bdm (me|for)\b/i;
const PASO = /👇|⬇|\b(reserva|agenda|escr[ií]be(me|nos)?|compra|pide|descarga|cotiza|link|enlace|whatsapp|book|order|shop|call|dm)\b/i;

export function revisarPerfil(d: DatosPerfil, enlaceAbre: boolean | null, red = ""): Revision[] {
  const linkedin = red === "LinkedIn";
  const bio = d.bio.trim();
  const util = bio.replace(/[^\p{L}\p{N}\s]/gu, "").replace(/\s+/g, " ").trim().length;
  const saludan = d.ganchos.filter((g) => SALUDO.test(g) || (linkedin && ANUNCIO.test(g)));
  const pruebas = [bio, ...d.ganchos].filter((t) => PRUEBA.test(t));
  const privado = [bio, ...d.ganchos].filter((t) => PRIVADO.test(t));
  const conGanchos = (v: Veredicto): Veredicto => (d.ganchos.length ? v : "sinDatos");
  const intermedio = /linktr\.ee|beacons\.ai|linkin\.bio|lnk\.bio/i.test(d.enlaceBio);
  return [
    linkedin ? titular(d) : { id: "nombreBuscable", area: "encuentran", peso: 3, veredicto: !d.nombre ? "sinDatos" : comparten(d.nombre, d.oficio) ? "bien" : "mal", pruebas: [d.nombre].filter(Boolean) },
    { id: "ganchosSaludan", area: "encuentran", peso: 3, veredicto: conGanchos(!saludan.length ? "bien" : saludan.length * 2 <= d.ganchos.length ? "regular" : "mal"), valores: { n: saludan.length, total: d.ganchos.length }, pruebas: saludan.slice(0, 3) },
    { id: "bioDice", area: "entienden", peso: 3, veredicto: !bio ? "mal" : comparten(bio, d.oficio) ? "bien" : "mal", pruebas: [bio].filter(Boolean) },
    { id: "bioParaQuien", area: "entienden", peso: 2, veredicto: !bio ? "mal" : PARA_QUIEN.test(bio) ? "bien" : "regular" },
    ...(linkedin ? [abre(bio)] : []),
    { id: "bioUtil", area: "entienden", peso: 1, veredicto: util >= 40 ? "bien" : util >= 20 ? "regular" : "mal", valores: { n: util } },
    { id: "bioPrueba", area: "creen", peso: 3, veredicto: pruebas.length ? "bien" : "mal", pruebas: pruebas.slice(0, 1) },
    { id: "ganchosDelTema", area: "creen", peso: 2, veredicto: conGanchos(d.ganchos.some((g) => comparten(g, d.oficio)) ? "bien" : "mal"), valores: { oficio: d.oficio } },
    { id: "enlaceBio", area: "contratan", peso: 3, veredicto: !d.enlaceBio || enlaceAbre === false ? "mal" : enlaceAbre === null ? "sinDatos" : intermedio ? "regular" : "bien", pruebas: [d.enlaceBio].filter(Boolean) },
    { id: "infoPrivado", area: "contratan", peso: 2, veredicto: privado.length ? "mal" : "bien", pruebas: privado.slice(0, 2) },
    { id: "bioPaso", area: "contratan", peso: 2, veredicto: PASO.test(bio) ? "bien" : "mal" },
  ];
}

/** En LinkedIn se copia el titular: qué haces, para quién y una prueba, no sólo el cargo. */
function titular({ nombre, oficio }: DatosPerfil): Revision {
  const completo = PARA_QUIEN.test(nombre) || PRUEBA.test(nombre);
  return { id: "titular", area: "encuentran", peso: 3, veredicto: !nombre ? "sinDatos" : !comparten(nombre, oficio) ? "mal" : completo ? "bien" : "regular", pruebas: [nombre].filter(Boolean) };
}

/** Del «Acerca de» sólo se ven las dos primeras líneas antes de «ver más». */
function abre(bio: string): Revision {
  const inicio = bio.split("\n").filter((l) => l.trim()).slice(0, 2).join(" ").slice(0, 200);
  return { id: "acercaAbre", area: "entienden", peso: 3, veredicto: !inicio || CURRICULO.test(inicio) ? "mal" : "bien", pruebas: [inicio].filter(Boolean) };
}

/** Los tres números en cadena, si están y cuadran (cada uno cabe en el anterior). */
export function cadenaDe(d: DatosPerfil): { alcance: number; visitas: number; clics: number } | undefined {
  const { alcance, visitas, clics } = d;
  return alcance && visitas && clics !== undefined && alcance >= visitas && visitas >= clics ? { alcance, visitas, clics } : undefined;
}
