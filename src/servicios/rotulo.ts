/** El texto de una portada, un anuncio o una tarjeta, puesto por Geeper sobre la imagen: así sale escrito tal cual. */
import { comoDatos, conHoja, cssLetras, escHtml } from "@/lib/hoja-html";
import type { LugarRotulo } from "@/lib/acciones-foto";

const LETRA = { lado: "Archivo Black", abajo: "Montserrat" } as const satisfies Record<LugarRotulo, string>;

/** «lado»: título enorme en la mitad izquierda. «abajo»: la frase en el tercio de abajo. Se achica hasta que entre. */
export async function rotular(imagen: string, medidas: { ancho: number; alto: number }, texto: string, lugar: LugarRotulo, salida: string): Promise<void> {
  const { ancho: width, alto: height } = medidas;
  const lado = lugar === "lado";
  const caja = lado ? "left:4%;top:6%;width:46%;height:88%;align-items:center" : "left:6%;bottom:4%;width:88%;height:26%;align-items:center;justify-content:center;text-align:center";
  const sombra = lado ? "linear-gradient(90deg,rgba(0,0,0,.62),rgba(0,0,0,.34) 42%,transparent 62%)" : "linear-gradient(0deg,rgba(0,0,0,.72),rgba(0,0,0,.42) 24%,transparent 42%)";
  const html = `<!doctype html><html><head><style>${await cssLetras([LETRA[lugar]])}
*{margin:0;box-sizing:border-box}body{width:${width}px;height:${height}px;position:relative;overflow:hidden}
img,.sombra{position:absolute;inset:0;width:100%;height:100%}.sombra{background:${sombra}}
.caja{position:absolute;display:flex;${caja}}
p{max-width:100%;color:#fff;font-family:"${LETRA[lugar]}",sans-serif;font-weight:${lado ? 400 : 800};line-height:1.06;text-wrap:balance;text-shadow:0 .03em .12em rgba(0,0,0,.55)}
</style></head><body><img src="${await comoDatos(imagen)}"><div class="sombra"></div><div class="caja"><p dir="auto">${escHtml(texto)}</p></div></body></html>`;
  await conHoja(html, { width, height }, async (page) => {
    // Texto para el navegador: dentro de tsx, una función con nombre no se deja pasar.
    await page.evaluate(`(() => {
      const p = document.querySelector("p"), c = document.querySelector(".caja");
      let t = Math.round(innerHeight * ${lado ? 0.2 : 0.1});
      do { p.style.fontSize = t + "px"; t -= Math.max(1, Math.round(t * 0.05)); } while ((p.scrollWidth > c.clientWidth || p.scrollHeight > c.clientHeight) && t > 12);
      if (p.scrollWidth > c.clientWidth) p.style.overflowWrap = "anywhere";
    })()`);
    await page.screenshot({ path: salida });
  });
}
