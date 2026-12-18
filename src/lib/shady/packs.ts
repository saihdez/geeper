import type { Skill } from "./complementos";

export interface SkillPack extends Skill {
  origen: string | null;
  elegida: boolean;
}
export interface EstadoPacks {
  skills: SkillPack[];
  conectores: { nombre: string; de: string[] }[];
}

export const instalada = (s: SkillPack) => s.de.length > 0 || s.elegida;

export function menuPacks(datos: EstadoPacks) {
  return datos.skills.filter(instalada).sort((a, b) => Number(b.elegida) - Number(a.elegida));
}
