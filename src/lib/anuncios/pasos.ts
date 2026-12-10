/**
 * Las siete pestañas de una campaña, juntadas en cuatro pasos para quien nunca hizo un anuncio (plan de
 * renovación, F3). Nada se pierde: dentro de un paso se elige la pestaña, y en «Modo avanzado» se ven las siete.
 */
export type Pestana = "brief" | "antes" | "conceptos" | "calendario" | "revision" | "prueba" | "exportar";

export interface PasoCampana {
  id: "negocio" | "videos" | "revisar" | "lanzar";
  nombre: string;
  pestanas: Pestana[];
}

export const PASOS_CAMPANA: PasoCampana[] = [
  { id: "negocio", nombre: "Tu negocio", pestanas: ["brief", "antes"] },
  { id: "videos", nombre: "Ideas y videos", pestanas: ["conceptos", "calendario"] },
  { id: "revisar", nombre: "Revisar", pestanas: ["revision"] },
  { id: "lanzar", nombre: "Lanzar y comparar", pestanas: ["exportar", "prueba"] },
];

export const pasoDe = (p: Pestana): PasoCampana => PASOS_CAMPANA.find((x) => x.pestanas.includes(p)) ?? PASOS_CAMPANA[0]!;
