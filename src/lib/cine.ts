import type { PlanEnsayado } from "./accion";
import type { CamaraToma } from "./ensayo";

export const SEGUNDOS_TOMA = 5;
function plano(segundos: number, mueve: CamaraToma["mueve"], altura: CamaraToma["altura"], plano: CamaraToma["plano"], accion: string) {
  return { segundos, camara: { mueve, altura, plano }, accion };
}

export const CINE = {
  orbita: [
    plano(5,"orbita","ojos","medio","Circle the lead, approaching a foreground column"),
    plano(4,"sigue","suelo","general","Pass behind the column to hide a change of location"),
    plano(5,"orbita","ojos","medio","Continue circling at matching speed past a closing door"),
    plano(4,"acerca","ojos","cerca","Reveal the destination over the lead's shoulder"),
  ],
  flecha: [plano(5,"persigue","suelo","medio","Start behind the launch, chase a projectile and slow down at the target")],
  vuelo: [
    plano(5,"aleja","alta","general","Reveal the skyline"), plano(4,"baja","alta","medio","Dive through an arch"),
    plano(5,"sigue","suelo","general","Skim the floor of a hall"), plano(5,"baja","alta","general","Plunge into a ravine"),
    plano(5,"acerca","alta","medio","Find a light below"), plano(5,"orbita","ojos","cerca","Circle the awakening subject"),
    plano(5,"sube","suelo","medio","Rise through debris"), plano(5,"aleja","alta","general","Reveal the transformed landscape"),
  ],
  concierto: [
    plano(5,"acerca","suelo","medio","Push through a reflective object"),
    plano(5,"baja","alta","general","Dive over an audience to the stage"),
    plano(5,"sube","suelo","cerca","Follow the object as it flies upwards"),
    plano(5,"baja","alta","medio","Return to the initial pose and match the first frame"),
  ],
  calle: [
    plano(5,"acerca","ojos","cerca","Push into a phone screen"),
    plano(5,"baja","alta","general","Dive through the screen into an avenue"),
    plano(4,"sigue","suelo","medio","Track a passing car as it brakes"),
    plano(3,"aleja","ojos","general","Reveal the driver after the stop"),
  ],
  nieve: [
    plano(5,"acerca","ojos","medio","Enter a snow globe"), plano(5,"baja","alta","general","Dive between rooftops"),
    plano(5,"sigue","suelo","medio","Pass under a gift"), plano(5,"persigue","ojos","cerca","Follow a snowball"),
    plano(5,"acerca","ojos","medio","Fly through a window"), plano(5,"orbita","suelo","general","Circle a tree"),
    plano(5,"sube","ojos","medio","Ascend through the snow"), plano(5,"aleja","alta","general","Exit the globe and match the first frame"),
  ],
  portales: [
    plano(5,"aleja","ojos","medio","Back through a portal"), plano(5,"orbita","ojos","general","Reveal a hall"),
    plano(5,"acerca","ojos","cerca","Approach a companion"), plano(5,"baja","alta","medio","Dive through a floor portal"),
    plano(5,"sigue","suelo","general","Track through a corridor"), plano(5,"aleja","ojos","medio","Step back into the opening location"),
  ],
};
export type Cine = keyof typeof CINE;
export const secuencias = Object.keys(CINE) as [Cine, ...Cine[]];
export const duracionCine = (cine: Cine) => CINE[cine].reduce((s,t) => s + t.segundos, 0);
export const maxTomas = Math.max(...Object.values(CINE).map(s => s.length));

export function dirigir(plan: PlanEnsayado, cine: Cine): PlanEnsayado {
  return { ...plan, tomas: plan.tomas.map((t, i) => {
    const { segundos, camara } = CINE[cine][i]!;
    return { ...t, segundos, camara };
  }) };
}

export function tiempo(plan: PlanEnsayado, hasta: number) {
  return plan.tomas.slice(0, hasta).reduce((s,t) => s + (t.segundos ?? SEGUNDOS_TOMA), 0);
}
