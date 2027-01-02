/**
 * Ajustes de una voz lista de ZONOS3 (voces-estudio.ts), sin nada de Node: los usan la página y el servidor.
 * Van dentro del nombre de la voz («Ximena_es_F_1~a1r-1»), así que la muestra, el audio y el video los llevan igual.
 * Cada control va de -2 a 2 pasos; lo que suma cada paso queda lejos de los topes del modelo, donde la voz se deforma.
 */
type Suma = Record<string, number>;
export const CONTROLES_VOZ = [
  { id: "animo", letra: "a", menos: { calm: 1.25 }, mas: { happy: 1 } },
  { id: "ritmo", letra: "r", menos: { pace: -0.5 }, mas: { pace: 0.5 } },
  { id: "energia", letra: "e", menos: { lively: -1.5, projection: -0.3 }, mas: { lively: 1.5, projection: 0.4 } },
  { id: "forma", letra: "l", menos: { chatty: -1 }, mas: { chatty: 1 } },
  { id: "tono", letra: "t", menos: { deep: 1, pitch: -0.3 }, mas: { pitch: 0.6 }, timbre: true },
  { id: "caracter", letra: "c", menos: { soft: 1 }, mas: { authority: 1 }, timbre: true },
  { id: "edad", letra: "d", menos: { age: -0.6 }, mas: { age: 0.6 }, timbre: true },
] as const satisfies readonly { id: string; letra: string; menos: Suma; mas: Suma; timbre?: boolean }[];

export type ControlVoz = (typeof CONTROLES_VOZ)[number]["id"];
export type AjustesVoz = Partial<Record<ControlVoz, number>>;
export const TOPE_AJUSTE = 2;

/** «Ximena_es_F_1» + { animo: 1 } → «Ximena_es_F_1~a1». Sin ajustes, la voz tal cual. */
export function ponerAjustes(voz: string, a: AjustesVoz): string {
  const pasos = CONTROLES_VOZ.filter((c) => a[c.id]).map((c) => `${c.letra}${a[c.id]}`).join("");
  return pasos ? `${voz}~${pasos}` : voz;
}

/** Al revés que `ponerAjustes`. Lanza si los ajustes no se entienden. */
export function leerAjustes(v: string): { voz: string; ajustes: AjustesVoz } {
  const [voz = "", pasos, ...sobra] = v.split("~");
  const ajustes: AjustesVoz = {};
  for (const [, letra, n] of (pasos ?? "").matchAll(/([a-z])(-?[12])/g)) {
    const c = CONTROLES_VOZ.find((x) => x.letra === letra);
    if (c) ajustes[c.id] = Number(n);
  }
  if (sobra.length || ponerAjustes(voz, ajustes) !== v) throw new Error("Los ajustes de esa voz no son válidos.");
  return { voz, ajustes };
}

/** Los «Voice Controls» de ZONOS3 para esos ajustes. Al cambiar el timbre se pide también la sala limpia de estudio. */
export function controlesZonos(a: AjustesVoz): string {
  const suma: Suma = {};
  for (const c of CONTROLES_VOZ) {
    const n = a[c.id];
    if (!n) continue;
    for (const [k, paso] of Object.entries(n < 0 ? c.menos : c.mas)) suma[k] = (suma[k] ?? 0) + paso * Math.abs(n);
    if ("timbre" in c) suma.room = 2;
  }
  return Object.entries(suma).map(([k, n]) => `${k}=${Number(n.toFixed(2))}`).join(", ");
}
