/**
 * Los modelos de la charla de ShadyAI por grupo de uso (rápidos, más capaces, sin censura) y, dentro de
 * cada uno, del más eficiente al menos. Nemotron entra con el orden de su nivel en la nube.
 */
import { agruparTexto } from "../modelos-ia";

interface Modelo { id: string; nombre: string; grupo?: string }

export function modelosEnGrupos(nube: boolean, otros: readonly Modelo[]): Modelo[] {
  if (otros.some((m) => m.grupo)) return [...otros];
  const alias: Record<string, string> = { "nube:rapido": "nemotron-lightning", "nube:pensar": "nemotron-ultra" };
  const nemotron = nube ? [{ id: "nube:rapido", nombre: "Nemotron Lightning (internet, gratis)" }, { id: "nube:pensar", nombre: "Nemotron Ultra (internet, gratis)" }] : [];
  return agruparTexto([...nemotron, ...otros]).map((o) => ({ ...o, id: alias[o.id] ?? o.id }));
}
