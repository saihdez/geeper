export interface EntradaIndice {
  name: string;
  title?: string;
  description?: string;
  mediaType?: string;
  tags?: string[];
  models?: string[];
  size?: number;
  openSource?: boolean;
  requiresCustomNodes?: string[];
  io?: { inputs?: { nodeId: number; nodeType: string; file?: string; mediaType?: string }[] };
  thumbnail?: string[];
  date?: string;
  usage?: number;
  tutorialUrl?: string;
  minComfyUIVersion?: string;
  /** ["cloud"]: sólo en la nube de Comfy; ["local"]: sólo en ComfyUI local. */
  includeOnDistributions?: string[];
}
export interface CategoriaIndice {
  title?: string;
  moduleName?: string;
  category?: string;
  templates: EntradaIndice[];
}
