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
  thumbnail?: string[];
  io?: { inputs?: { nodeId: number; nodeType: string; file?: string; mediaType?: string }[] };
}

export interface CategoriaIndice {
  title?: string;
  moduleName?: string;
  category?: string;
  templates: EntradaIndice[];
}
