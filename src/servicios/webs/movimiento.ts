import type { Page } from "playwright-core";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { ffmpeg } from "@/lib/media";
import type { RecursosWeb } from "./medios";

export type Movimiento = { src: string; movil?: string; tableta?: string; tipo: "lienzo" | "demo" | "video"; bucle: boolean; auto: boolean; recorrido?: number };
const limite = 48 * 1024 * 1024;

/** Solo la pista de imagen del archivo servido a la página. Sin listas de reproducción ni referencias de red. */
export async function imagenEnMovimiento(b: Buffer, ext: "mp4" | "webm") {
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(),"geeper-video-web-"));
  try {
    const origen = path.join(tmp,"origen." + ext);
    const destino = path.join(tmp,"video." + ext);
    await fs.writeFile(origen,b);
    await ffmpeg(["-v","error","-protocol_whitelist","file","-f",ext === "mp4" ? "mov" : "matroska","-i",origen,
      "-map","0:v:0","-an","-sn","-dn","-map_metadata","-1","-map_chapters","-1","-c:v","copy",destino]);
    return await fs.readFile(destino);
  } finally { await fs.rm(tmp,{recursive:true,force:true}); }
}

export async function cargarVideos(page: Page, urls: string[]) {
  // Pide los archivos completos una sola vez, incluso con preload=none o carga diferida.
  await page.evaluate(async lista => {
    for (const url of lista) {
      try {
        const r = await fetch(url,{credentials:"omit",signal:AbortSignal.timeout(12000)});
        if (r.ok && Number(r.headers.get("content-length")) <= 48*1024*1024) await r.arrayBuffer();
      } catch { /* La imagen de portada queda disponible. */ }
    }
  }, [...new Set(urls)].filter(u => /^https?:/i.test(u) && !/\.(mp3|wav|ogg|m4a|m3u8|mpd)(?:[?#]|$)/i.test(u)).slice(0,12));
}

/** En WebGL con renderizado por software, captureStream omite cuadros. Avanza
 * el reloj de la escena a pasos de 1/30 s y lee cada cuadro tras el render. */
export async function grabarFondo(page: Page, recursos: RecursosWeb) {
  const fondo = page.locator("canvas[data-engine]").first();
  if (!await fondo.isVisible()) return;
  const r = await fondo.boundingBox();
  if (!r || r.width < (page.viewportSize()?.width ?? 1440)*.86 || r.height < 760) return;
  const i = Number(await fondo.getAttribute("data-geeper-pieza"));
  await page.waitForTimeout(2100);
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(),"geeper-fondo-"));
  const estado = await fondo.evaluateHandle(elemento => {
    const c = elemento as HTMLCanvasElement;
    const raf = window.requestAnimationFrame;
    const reloj = performance.now;
    let tiempo = performance.now();
    const distancia = document.documentElement.scrollHeight - innerHeight;
    window.requestAnimationFrame = cb => raf.call(window, () => cb(tiempo));
    performance.now = () => tiempo;
    return {
      recorrido: distancia > innerHeight,
      async lote(inicio: number) {
        const cuadros: string[] = [];
        for (let j=inicio; j<inicio+5; j++) {
          const dato = await new Promise<string>((resolve,reject) => raf.call(window, () => {
            tiempo += 1000/30;
            try { resolve(c.toDataURL("image/jpeg",.95)); } catch (error) { reject(error); }
          }));
          if (dato.length > 1800000 || !dato.startsWith("data:image/jpeg;base64,")) throw Error();
          cuadros.push(dato.slice(23));
          if (j >= 210) window.scrollTo({top:distancia*(j-210)/179,behavior:"instant"});
        }
        return cuadros;
      },
      restaurar() {
        window.requestAnimationFrame = raf;
        performance.now = reloj;
        window.scrollTo({top:0,behavior:"instant"});
      }
    };
  });
  try {
    const recorrido = await estado.evaluate(e=>e.recorrido);
    const cantidad = recorrido ? 390 : 210;
    for (let j=0;j<cantidad;j+=5) {
      const lote = await estado.evaluate((e,j)=>e.lote(j),j);
      await Promise.all(lote.map((dato,k)=>fs.writeFile(path.join(tmp,(j+k)+".jpg"),Buffer.from(dato,"base64"))));
    }
    const archivo = path.join(tmp,"fondo.mp4");
    // Pocos cuadros entre puntos de acceso para poder buscar mientras se desplaza la página.
    await ffmpeg(["-v","error","-framerate","30","-i",path.join(tmp,"%d.jpg"),"-an","-vf","pad=ceil(iw/2)*2:ceil(ih/2)*2",
      "-c:v","libx264","-threads","3","-g","6","-bf","0","-pix_fmt","yuv420p","-crf","17","-preset","veryfast","-movflags","+faststart",archivo]);
    const src = recursos.pelicula(await fs.readFile(archivo),"mp4");
    if (src) return {i,movimiento:{src,tipo:"lienzo",bucle:true,auto:true,recorrido:recorrido ? 7 : 0} satisfies Movimiento};
  } finally {
    await estado.evaluate(e=>e.restaurar()).catch(()=>{});
    await estado.dispose().catch(()=>{});
    await fs.rm(tmp,{recursive:true,force:true});
  }
}

/** Captura el lienzo renderizado, sin ejecutar el código de la web en la réplica. */
export async function grabarLienzos(page: Page, recursos: RecursosWeb, portada: boolean) {
  const salida = new Map<number,Movimiento>();
  const preciso = portada && await grabarFondo(page,recursos).catch(()=>null);
  if (preciso) salida.set(preciso.i,preciso.movimiento);
  const videos = await page.evaluate(async ({principal,omitir}) => {
    // Métodos y no funciones con nombre: el ayudante que les pone el compilador no existe en el navegador.
    const grabar = {
      cabe(e: HTMLCanvasElement) {
        return e.getAttribute("data-geeper-pieza") !== omitir && e.width >= 120 && e.height >= 80 && e.clientWidth && e.clientHeight;
      },
      // El fondo de pantalla completa puede seguir el desplazamiento, además de animarse en reposo.
      esFondo(e: HTMLCanvasElement) {
        return e.clientWidth >= innerWidth*.9 && e.clientHeight >= innerHeight*.9
          && (getComputedStyle(e).position === "fixed" || getComputedStyle(e.parentElement!).position === "fixed" || e.hasAttribute("data-engine"));
      },
      async recorrer(distancia: number) {
        const inicio = performance.now();
        while (performance.now() - inicio < 12000) {
          window.scrollTo({top:distancia*(performance.now()-inicio)/12000,behavior:"instant"});
          await new Promise(r=>setTimeout(r,80));
        }
        window.scrollTo({top:0,behavior:"instant"});
      },
      async lienzo(lienzo: HTMLCanvasElement, recorrido: number, distancia: number) {
        const pista = lienzo.captureStream(24);
        const grabador = new MediaRecorder(pista,{mimeType:"video/webm;codecs=vp8",videoBitsPerSecond:3000000});
        const trozos: Blob[] = [];
        grabador.ondataavailable = e => trozos.push(e.data);
        const fin = new Promise<void>(r => { grabador.onstop = () => r(); });
        grabador.start(500);
        await new Promise(r=>setTimeout(r,principal ? 7000 : 3200));
        if (recorrido) await grabar.recorrer(distancia);
        grabador.stop();
        await fin;
        pista.getTracks().forEach(t=>t.stop());
        const datos = new Blob(trozos,{type:"video/webm"});
        if (datos.size < 800 || datos.size > 12000000) return null;
        const url = await new Promise<string>(r => {
          const lector = new FileReader();
          lector.onload = () => r(String(lector.result));
          lector.onerror = () => r("");
          lector.readAsDataURL(datos);
        });
        return {i:Number(lienzo.getAttribute("data-geeper-pieza")),url,recorrido};
      },
    };
    const elementos = Array.from(document.querySelectorAll<HTMLCanvasElement>("canvas[data-geeper-pieza]")).filter(e => grabar.cabe(e)).slice(0,3);
    if (!window.MediaRecorder || !MediaRecorder.isTypeSupported("video/webm;codecs=vp8")) return [];
    const fondo = principal && elementos.find(e => grabar.esFondo(e));
    const distancia = document.documentElement.scrollHeight - innerHeight;
    if (fondo) await new Promise(r=>setTimeout(r,2100));
    return Promise.all(elementos.map(lienzo => grabar.lienzo(lienzo, lienzo === fondo && distancia > innerHeight ? 7 : 0, distancia).catch(() => null)));
  },{principal:portada,omitir:preciso ? String(preciso.i) : ""});
  for (const v of videos) if (v?.url) {
    const bruto = Buffer.from(v.url.split(",")[1] ?? "", "base64");
    // MediaRecorder no incluye duración ni índice de búsqueda. Los añade el remux.
    const indexado = await imagenEnMovimiento(bruto,"webm").catch(()=>null);
    const src = recursos.pelicula(indexado ?? bruto, "webm");
    if (src) salida.set(v.i,{src,tipo:"lienzo",bucle:true,auto:true,recorrido:indexado ? v.recorrido : 0});
  }
  return salida;
}

/** Demos temporizadas de producto. Graba exclusivamente la región de demostración pública. */
export async function grabarDemo(page: Page, recursos: RecursosWeb, indice?: number) {
  const demo = page.locator('[aria-label^="Demo " i]').first();
  if (!await demo.isVisible() || !await demo.locator('button[aria-label*="paus" i]').count()) return;
  if (await demo.locator('input[type=password],textarea,video,iframe').count()) return;
  if (await demo.locator('input:not([type=hidden])').evaluateAll(inputs => inputs.some(e => (e as HTMLInputElement).value))) return;
  const i = indice ?? Number(await demo.getAttribute("data-geeper-pieza"));
  await demo.evaluate(e=>e.scrollIntoView({block:"center",behavior:"instant"}));
  await page.waitForTimeout(350);
  const r = await demo.boundingBox();
  if (!r || r.width < 300 || r.height < 100 || r.width*r.height > 1800000) return;
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(),"geeper-demo-web-"));
  try {
    const ini = Date.now();
    let cuadros = 0;
    while (Date.now()-ini < 13500 && cuadros < 405) {
      try {
        await page.screenshot({clip:r,path:path.join(tmp,"f"+cuadros+".jpg"),type:"jpeg",quality:92,timeout:5000});
        cuadros++;
      } catch {
        if (cuadros < 8) return;
        break;
      }
      await page.waitForTimeout(Math.max(0,ini + cuadros*1000/30 - Date.now()));
    }
    const archivo = path.join(tmp,"demo.mp4");
    const fps = (cuadros*1000/(Date.now()-ini)).toFixed(3);
    await ffmpeg(["-v","error","-framerate",fps,"-i",path.join(tmp,"f%d.jpg"),"-an","-vf","pad=ceil(iw/2)*2:ceil(ih/2)*2",
      "-c:v","libx264","-threads","2","-pix_fmt","yuv420p","-crf","16","-preset","veryfast","-movflags","+faststart",archivo]);
    const b = await fs.readFile(archivo);
    const src = b.length <= limite && recursos.pelicula(b,"mp4");
    if (src) return {i, movimiento: {src,tipo:"demo",bucle:true,auto:true} satisfies Movimiento};
  } finally {
    await fs.rm(tmp,{recursive:true,force:true});
    await page.evaluate(()=>window.scrollTo({top:0,behavior:"instant"})).catch(()=>{});
  }
}

/** Una pestaña de vídeo o un diálogo puede no tener fuente hasta que se abre. */
export async function leerPestanas(page: Page) {
  return page.evaluate(async () => {
    const lista: { i:number; urls:string[]; poster:string; dialogo:boolean; descripcion:string }[] = [];
    for (const boton of Array.from(document.querySelectorAll<HTMLButtonElement>('button[type="button"][aria-controls],button[type="button"][aria-haspopup="dialog"]'))) {
      if (boton.form || boton.disabled || lista.length >= 16) continue;
      const panel = document.getElementById(boton.getAttribute("aria-controls") ?? "");
      const dialogo = boton.nextElementSibling instanceof HTMLDialogElement ? boton.nextElementSibling : null;
      const contenedor = panel ?? dialogo;
      if (!contenedor?.querySelector("video") || contenedor.querySelector("form")) continue;
      // Los reproductores insertan <source> al entrar en el área visible.
      panel?.scrollIntoView({block:"center",behavior:"instant"});
      boton.click();
      await new Promise(r=>setTimeout(r,280));
      const v = contenedor.querySelector("video");
      if (v && !v.currentSrc && !v.src && !v.querySelector("source[src]")) {
        await new Promise(r=>setTimeout(r,450));
      }
      if (v) {
        const urls = [v.currentSrc, v.src, ...Array.from(v.querySelectorAll("source"),x=>x.src)].filter(Boolean);
        if (urls.length) lista.push({i:Number(boton.getAttribute("data-geeper-pieza")),urls,poster:v.poster,dialogo:!!dialogo,
          descripcion:contenedor.querySelector("figcaption,p")?.textContent?.slice(0,600) ?? ""});
        v.pause();
      }
      dialogo?.close();
    }
    if (lista.length) window.scrollTo({top:0,behavior:"instant"});
    return lista;
  });
}
