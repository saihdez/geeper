/**
 * El ensayo de «Una escena de acción»: dónde está cada cosa, por dónde va el sujeto y qué hace la cámara en cada
 * toma, antes de filmar. Lo dibuja ensayo-dibujo.ts con formas simples. La cámara elegida aquí es la misma que se
 * le pide al modelo de video (`fraseCamara`). Idea de cpp-motion-guide (Chase AI, MIT).
 *
 * Metros. x: hacia dónde avanza la acción en pantalla; y: altura; z: hacia quien mira.
 */
import { z } from "zod";

export const FIGURAS = ["persona", "animal", "ave", "auto", "moto", "avion", "barco", "objeto"] as const;
export const COSAS = ["bloque", "agua", "arbol"] as const;
/** Lo que se le pide al modelo de video por cada opción. */
export const PLANOS_TOMA = { general: "wide shot with the surroundings visible", medio: "medium-wide shot, whole subject in frame", cerca: "close shot filling the frame with the subject" } as const;
export const ALTURAS_TOMA = { suelo: "low camera near the ground looking slightly up", ojos: "camera level with the subject", alta: "high camera looking down" } as const;
export const PERSECUCION = "rear three-quarter view from behind the subject, moving away from the lens";
export const MOVIMIENTOS_TOMA = {
  orbita: "it orbits half a turn at constant angular speed", baja: "it dives from above and levels out", persigue: `it follows and closes in, ${PERSECUCION}`,
  sigue: "it tracks alongside the subject at the same speed", fija: "it stays in one place on a tripod and turns to follow the subject", acerca: "it pushes in toward the subject",
  aleja: "it pulls back from the subject", rodea: "it arcs around the subject", sube: "it cranes up while looking at the subject",
} as const;

const claves = <T extends object>(o: T) => Object.keys(o) as [keyof T & string, ...(keyof T & string)[]];
const metros = z.number().min(-200).max(200);

export const Punto = z.object({ x: metros, y: metros, z: metros });
export type Punto = z.infer<typeof Punto>;
const medida = z.number().min(0).max(200).catch(1);
/** Un dato mal escrito por la IA se cambia por uno razonable: no se pierde el resto. */
export const Maqueta = z.object({
  figura: z.enum(FIGURAS).catch("objeto"),
  /** Su medida más larga. */
  largo: z.number().min(0.1).max(80).catch(1),
  /** Lo que no se mueve, igual en todas las tomas. `x` y `z` son su centro; todo apoya en el suelo. */
  cosas: z.array(z.object({ forma: z.enum(COSAS).catch("bloque"), x: metros.catch(0), z: metros.catch(0), ancho: medida, alto: medida, fondo: medida })).max(12).catch([]),
  /** Quien más se mueve por su cuenta: el que persigue, el rival, la pelota. */
  otros: z.array(z.object({ /** Qué es, en inglés. */ quien: z.string().max(300).catch(""), figura: z.enum(FIGURAS).catch("objeto"), largo: z.number().min(0.1).max(80).catch(1) })).max(2).catch([]),
});
export type Maqueta = z.infer<typeof Maqueta>;
export const CamaraToma = z.object({ plano: z.enum(claves(PLANOS_TOMA)), altura: z.enum(claves(ALTURAS_TOMA)), mueve: z.enum(claves(MOVIMIENTOS_TOMA)) });
export type CamaraToma = z.infer<typeof CamaraToma>;
/** Por dónde va el sujeto (sus pies o ruedas), a intervalos iguales de tiempo. */
export const Recorrido = z.array(Punto).min(2).max(6);

export interface TomaEnsayo { recorrido: Punto[]; /** El recorrido de cada uno de `maqueta.otros`, en su orden. */ otros: Punto[][]; camara: CamaraToma }
export interface Ensayo { maqueta: Maqueta; tomas: TomaEnsayo[] }

export const fraseCamara = (c: CamaraToma) => `Camera: ${PLANOS_TOMA[c.plano]}, ${ALTURAS_TOMA[c.altura]}; ${MOVIMIENTOS_TOMA[c.mueve]}`;

/** En los dos idiomas: la IA a veces contesta en español. */
const PALABRAS: Partial<Record<Maqueta["figura"], RegExp>> = {
  moto: /\b(motorcycles?|motorbikes?|scooters?|dirt bikes?|sport bikes?|motos?|motocicletas?)\b/i,
  auto: /\b(cars?|trucks?|pickups?|vans?|bus|suvs?|taxis?|jeeps?|autos?|coches?|carros?|camion(es)?|camionetas?)\b/i,
  avion: /\b(airplanes?|planes?|jets?|aircraft|avi[oó]n|aviones|avionetas?)\b/i,
  barco: /\b(boats?|ships?|sailboats?|yachts?|speedboats?|barcos?|lanchas?|veleros?|botes?)\b/i,
  ave: /\b(birds?|eagles?|hawks?|falcons?|seagulls?|parrots?|owls?|pigeons?|crows?|aves?|p[aá]jaros?|[aá]guilas?|halc[oó]n|gaviotas?|palomas?)\b/i,
  animal: /\b(cats?|tabby|kittens?|dogs?|pupp(y|ies)|horses?|lions?|tigers?|wol(f|ves)|fox(es)?|cows?|bulls?|bears?|deer|rabbits?|cheetahs?|leopards?|goats?|sheep|pigs?|gat[oa]s?|perr[oa]s?|caballos?|yeguas?|le[oó]n|leones|tigres?|lobos?|zorros?|vacas?|toros?|osos?|conejos?|cabras?)\b/i,
  persona: /\b(man|woman|men|women|boys?|girls?|child|kid|person|runner|athlete|dancer|skater|soldier|player|hombres?|mujer(es)?|niñ[oa]s?|chic[oa]s?|personas?|corredora?|atleta)\b/i,
};
/** La figura que dice la descripción si la que eligió la IA no aparece en ella: a un gato lo llamó «persona». Un vehículo va antes que quien lo maneja. */
export function figuraDe(texto: string, figura: Maqueta["figura"]): Maqueta["figura"] {
  if (PALABRAS[figura]?.test(texto)) return figura;
  return (Object.keys(PALABRAS) as Maqueta["figura"][]).find((f) => PALABRAS[f]!.test(texto)) ?? figura;
}

const mezclar = (a: number, b: number, u: number) => a + (b - a) * u;

/** Dónde está el sujeto en el momento `u` (0 a 1) de la toma: una curva suave que pasa por todos los puntos. */
export function posicion(r: Punto[], u: number): Punto {
  const t = Math.min(Math.max(u, 0), 1) * (r.length - 1);
  const i = Math.min(Math.floor(t), r.length - 2);
  const k = t - i;
  const [b, c] = [r[i]!, r[i + 1]!];
  const [a, d] = [r[i - 1] ?? b, r[i + 2] ?? c];
  const eje = (e: keyof Punto) => 0.5 * (2 * b[e] + (c[e] - a[e]) * k + (2 * a[e] - 5 * b[e] + 4 * c[e] - d[e]) * k * k + (3 * b[e] - a[e] - 3 * c[e] + d[e]) * k ** 3);
  return { x: eje("x"), y: eje("y"), z: eje("z") };
}

const encima = (c: Maqueta["cosas"][number], p: Punto) => Math.abs(p.x - c.x) <= c.ancho / 2 && Math.abs(p.z - c.z) <= c.fondo / 2;

/** La altura de lo que hay debajo del punto: el techo de un bloque o el suelo. */
export const apoyo = (m: Maqueta, p: Punto) => Math.max(0, ...m.cosas.filter((c) => c.forma === "bloque" && c.alto <= p.y + 0.05 && encima(c, p)).map((c) => c.alto));

/** Hacia qué lado de la pantalla avanza una toma: 1, -1 o 0 si casi no avanza. */
function sentido(r: Punto[], largo: number) {
  const dx = r.at(-1)!.x - r[0]!.x;
  return Math.abs(dx) < largo * 0.5 ? 0 : Math.sign(dx);
}

/** Las tomas (desde 0) que van hacia el lado contrario que la primera que avanza: al cortar, desorienta. */
export function tomasAlReves({ maqueta, tomas }: Ensayo): number[] {
  const lados = tomas.map((t) => sentido(t.recorrido, maqueta.largo));
  const lado = lados.find(Boolean);
  return lados.flatMap((l, i) => (l && l !== lado ? [i] : []));
}

const CAMARAS: CamaraToma[] = [
  { plano: "general", altura: "ojos", mueve: "sigue" },
  { plano: "medio", altura: "suelo", mueve: "sigue" },
  { plano: "general", altura: "alta", mueve: "aleja" },
];

/** El techo que la IA olvidó: si una toma empieza en alto y sigue a esa altura, algo tiene que haber debajo. */
function sosten(m: Maqueta, r: Punto[]): Maqueta["cosas"] {
  if (m.figura === "ave" || m.figura === "avion") return [];
  const alto = r[0]!.y;
  if (alto < m.largo * 0.5 || alto - apoyo(m, r[0]!) < alto * 0.25) return [];
  const baja = r.findIndex((p) => Math.abs(p.y - alto) > alto * 0.25);
  const arriba = baja < 0 ? r : r.slice(0, baja);
  const [xs, zs] = [arriba.map((p) => p.x), arriba.map((p) => p.z)];
  const [x0, x1, z0, z1] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)];
  // Se alarga hacia atrás, de donde viene, y no hacia adelante: ahí puede estar el salto.
  const atras = sentido(r, m.largo) < 0 ? 1 : -1;
  const [aire, borde] = [m.largo * 4, m.largo * 0.6];
  const [a, b] = atras < 0 ? [x0 - aire, x1 + borde] : [x0 - borde, x1 + aire];
  return [{ forma: "bloque", x: (a + b) / 2, z: (z0 + z1) / 2, ancho: b - a, alto: Math.min(...arriba.map((p) => p.y)), fondo: z1 - z0 + m.largo * 6 }];
}

/** El recorrido de otro que se mueve: sin uno propio va detrás del sujeto, y nunca pasa entre él y la cámara ni se esconde detrás. */
function acompanar(sujeto: Punto[], largo: number, suLargo: number, j: number, suyo?: Punto[]): Punto[] {
  const atras = (sentido(sujeto, largo) || 1) * (largo + suLargo) * (j + 1);
  let r = suyo ?? sujeto.map((p) => ({ ...p, x: p.x - atras }));
  const cerca = (largo + suLargo) / 2;
  const lados = Array.from({ length: 13 }, (_, k) => posicion(r, k / 12).x - posicion(sujeto, k / 12).x);
  // A la par todo el tiempo no se vería: queda un poco atrás.
  if (lados.every((d) => Math.abs(d) < cerca)) {
    const corre = Math.sign(atras) * cerca * 1.2 + lados.reduce((s, d) => s + d, 0) / lados.length;
    r = r.map((p) => ({ ...p, x: p.x - corre }));
  }
  const tapa = Math.max(...Array.from({ length: 13 }, (_, k) => {
    const [a, b] = [posicion(sujeto, k / 12), posicion(r, k / 12)];
    return Math.abs(a.x - b.x) < cerca * 1.5 ? b.z - a.z + cerca * 0.6 : 0;
  }));
  return tapa > 0.001 ? r.map((p) => ({ ...p, z: p.z - tapa })) : r;
}

/**
 * Completa y ordena lo que propuso la IA para que siempre se pueda ver: lo que falta sale de una propuesta fija,
 * nada tapa ni atraviesa al sujeto y dos tomas seguidas nunca tienen el mismo encuadre (el corte parecería un salto).
 */
export function completarEnsayo(maqueta: Maqueta | undefined, tomas: Partial<TomaEnsayo>[]): Ensayo {
  const base: Maqueta = maqueta ?? { figura: "objeto", largo: 1, cosas: [], otros: [] };
  const { largo } = base;
  const caminos = tomas.map((t, i) => t.recorrido ?? [{ x: i * 5 * largo, y: 0, z: 0 }, { x: (i + 1) * 5 * largo, y: 0, z: 0 }]);
  const ajenos = tomas.map((t, i) => base.otros.map((o, j) => acompanar(caminos[i]!, largo, o.largo, j, t.otros?.[j])));
  const pasos = [...caminos, ...ajenos.flat()].flatMap((r) => Array.from({ length: 13 }, (_, k) => posicion(r, k / 12)));
  const atras = Math.min(...pasos.map((p) => p.z));
  const puestas = base.cosas.map((c) => ({ ...c, ancho: Math.max(c.ancho, 0.5), fondo: Math.max(c.fondo, 0.5) }));
  for (const r of caminos) if (puestas.length < 12) puestas.push(...sosten({ ...base, cosas: puestas }, r));
  for (const rs of ajenos) for (const [j, r] of rs.entries()) if (puestas.length < 12) puestas.push(...sosten({ ...base, ...base.otros[j]!, cosas: puestas }, r));
  const cosas = puestas.map((c) => {
    if (c.forma === "agua") return c;
    const cruza = pasos.filter((p) => encima(c, p));
    const sobre = c.forma === "bloque" && cruza.length > 0 && cruza.every((p) => p.y >= c.alto / 2);
    return sobre || c.z + c.fondo / 2 < atras - largo / 2 ? c : { ...c, z: atras - largo - c.fondo / 2 };
  });
  const apoyar = (r: Punto[]) => r.map((p) => ({ ...p, y: Math.max(p.y, 0, ...cosas.filter((c) => c.forma === "bloque" && encima(c, p)).map((c) => c.alto)) }));
  const camaras: CamaraToma[] = [];
  for (const [i, t] of tomas.entries()) {
    const c = t.camara ?? CAMARAS[i % CAMARAS.length]!;
    const antes = camaras.at(-1);
    camaras.push(antes && antes.plano === c.plano && antes.altura === c.altura ? { ...c, plano: c.plano === "general" ? "medio" : "general" } : c);
  }
  return { maqueta: { ...base, cosas }, tomas: caminos.map((r, i) => ({ recorrido: apoyar(r), otros: ajenos[i]!.map(apoyar), camara: camaras[i]! })) };
}

/** Media apertura del lado más corto de la imagen: un lente natural, de unos 35 mm. */
export const MEDIA_APERTURA = (20 * Math.PI) / 180;
/** Cuántas veces entra el sujeto en el lado corto de la imagen. */
const AIRE = { general: 4, medio: 2.3, cerca: 1.4 } as const;
const INCLINACION = { suelo: -0.1, ojos: 0.06, alta: 0.55 } as const;

/** De lejos entran también los demás: cuánto se corre el centro hacia ellos y cuánto más atrás va la cámara. */
function conLosDemas(e: Ensayo, i: number) {
  const { recorrido, otros, camara } = e.tomas[i]!;
  const { largo } = e.maqueta;
  if (camara.plano !== "general") return { corre: 0, aleja: 1 };
  const lados = [0, 0.25, 0.5, 0.75, 1].flatMap((u) => otros.map((r) => posicion(r, u).x - posicion(recorrido, u).x));
  const [a, b] = [Math.min(0, ...lados), Math.max(0, ...lados)];
  // Muy lejos no se persigue con la cámara: el sujeto quedaría diminuto.
  const ancho = Math.min(b - a, largo * 6);
  return { corre: ((a + b) / 2) * (ancho / (b - a || 1)), aleja: Math.max(1, (ancho + largo * 2) / (largo * AIRE.general)) };
}

/** Dónde está la cámara y a qué mira en el momento `u` de la toma. */
export function camaraEn(e: Ensayo, i: number, u: number): { ojo: Punto; mira: Punto } {
  const { recorrido, camara } = e.tomas[i]!;
  const { largo } = e.maqueta;
  const suave = u * u * (3 - 2 * u);
  const lejos = (veces: number) => (largo * veces) / 2 / Math.tan(MEDIA_APERTURA);
  const { corre, aleja } = conLosDemas(e, i);
  let distancia = lejos(AIRE[camara.plano]) * aleja;
  const p = posicion(recorrido, u);
  // Con aire por delante de hacia donde va.
  const mira: Punto = { x: p.x + sentido(recorrido, largo) * largo * 0.35 + corre, y: p.y + largo * 0.35, z: p.z };
  const puntos = Array.from({ length: 9 }, (_, k) => posicion(recorrido, k / 8));
  let giro = 0;
  let inclinacion: number = INCLINACION[camara.altura];
  // Nunca bajo el suelo ni bajo el techo por donde va: el borde lo taparía.
  const minimo = Math.max(...puntos.map((q) => apoyo(e.maqueta, q))) + largo * 0.12;
  if (camara.mueve === "fija") {
    // No cambia de lugar, sólo gira para seguirlo: a la mitad del recorrido, tan lejos como para no girar de golpe.
    const medio = (k: keyof Punto) => (Math.min(...puntos.map((q) => q[k])) + Math.max(...puntos.map((q) => q[k]))) / 2;
    const ancho = Math.max(...puntos.map((q) => q.x)) - Math.min(...puntos.map((q) => q.x));
    const d = Math.max(distancia, ancho * 0.6);
    const ojo = { x: medio("x"), y: Math.max(medio("y") + largo * 0.35 + Math.sin(inclinacion) * d, minimo), z: medio("z") + Math.cos(inclinacion) * d };
    return { ojo, mira };
  }
  if (camara.mueve === "acerca") distancia *= mezclar(1.5, 0.85, suave);
  if (camara.mueve === "aleja") distancia *= mezclar(0.85, 1.5, suave);
  if (camara.mueve === "rodea") giro = mezclar(-0.75, 0.75, suave);
  if (camara.mueve === "orbita") giro = Math.PI * (u - 0.5);
  if (camara.mueve === "baja") {
    inclinacion = mezclar(1.35, Math.max(0.05, inclinacion * 0.2), suave);
    distancia *= mezclar(1.25, 0.9, suave);
  }
  if (camara.mueve === "persigue") {
    giro = Math.atan2(recorrido[0]!.x - recorrido.at(-1)!.x, recorrido[0]!.z - recorrido.at(-1)!.z) + 0.32;
    distancia *= mezclar(1.4, 0.8, suave);
  }
  if (camara.mueve === "sube") inclinacion = mezclar(inclinacion, inclinacion + 0.6, suave);
  // Con un acompañante, evita que la cámara quede en línea con ambos.
  if (e.tomas[i]!.otros.length && (camara.mueve === "persigue" || camara.mueve === "orbita")) {
    giro *= 0.25;
    inclinacion = Math.max(0.3, inclinacion);
  }
  const plano = Math.cos(inclinacion) * distancia;
  const ojo = { x: mira.x + Math.sin(giro) * plano, y: mira.y + Math.sin(inclinacion) * distancia, z: mira.z + Math.cos(giro) * plano };
  return { ojo: { ...ojo, y: Math.max(ojo.y, minimo) }, mira };
}
