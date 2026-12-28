"use client";

/** Sube un video como cuerpo del pedido (en flujo, con avance de 0 a 1) y devuelve lo que contesta la ruta. */
export function subirVideo<T extends object>(ruta: string, f: File, avance: (n: number) => void, fallos: Record<"recibir" | "corte", string>): Promise<T> {
  return new Promise((ok, mal) => {
    const x = new XMLHttpRequest();
    x.open("POST", ruta);
    x.upload.onprogress = (e) => { if (e.lengthComputable) avance(e.loaded / e.total); };
    x.onerror = () => mal(new Error(fallos.corte));
    x.onload = () => {
      let r: T & { error?: string } | null = null;
      try { r = JSON.parse(x.responseText) as T & { error?: string }; } catch { /* respuesta que no es de Geeper */ }
      if (r && x.status < 400) ok(r);
      else mal(new Error(r?.error ?? fallos.recibir));
    };
    x.send(f);
  });
}
