/**
 * Prueba de verdad, en este equipo, lo que Geeper instala fuera de su carpeta: la isla (se pone, se abre y se cierra) y
 * la tele (se baja de Google, enciende, instala Free My TV, se apaga y se borra). Baja 1,3 GB y no usa la tarjeta: la
 * tele va sin ventana. La corre .github/workflows/equipos.yml en Windows, Linux y Mac.
 *
 *   GEEPER_HERRAMIENTAS=<carpeta vacía> pnpm tsx scripts/escritorio/probar-equipo.ts isla|tele
 */
import { existsSync, readFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { estadoIslote, pedirIslote } from "@/lib/islote";
import { correr } from "@/lib/proceso";
import { ESTUDIO } from "@/lib/rutas";
import { abrirTele, borrarTele, CASA, type CasaTele, cerrarTele, estadoInstalacion, instalarTele, teleAbierta, teleInstalada } from "@/lib/tele-emulador";
import { CANAL, LectorScrcpy, Separador } from "@/lib/tele-flujo";
import { flujoTele, mandarATele } from "@/lib/tele-ver";

if (!process.env.GEEPER_HERRAMIENTAS) throw new Error("Falta GEEPER_HERRAMIENTAS: la prueba borra lo que instala, no puede ir en la carpeta de siempre.");
const inicio = Date.now();
const decir = (t: string) => console.log(`${((Date.now() - inicio) / 1000).toFixed(0).padStart(4)} s  ${t}`);
const exigir = (bien: boolean, que: string) => {
  if (!bien) throw new Error(`FALLÓ: ${que}`);
  decir(`bien: ${que}`);
};
const esperar = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function isla() {
  exigir((await estadoIslote()).instalado, "Geeper ofrece la isla");
  exigir((await pedirIslote("mostrar", 60_000)).abierto, "la isla se pone y se abre");
  await esperar(8000);
  exigir((await estadoIslote()).abierto, "la isla sigue abierta a los 8 segundos");
  exigir(!(await pedirIslote("apagar", 30_000)).abierto, "la isla se cierra");
}

/** Lo que recibe la página `/tv/tele`: una imagen entera y sonido. */
async function ver(casa: CasaTele) {
  const lector = flujoTele(casa).getReader();
  const separador = new Separador();
  const canales = [new LectorScrcpy(), new LectorScrcpy()];
  const llego = [false, false];
  const tope = setTimeout(() => void lector.cancel(), 90_000);
  while (!llego.every(Boolean)) {
    const { done, value } = await lector.read();
    if (done) break;
    for (const { canal, datos } of separador.leer(value)) if (canales[canal]?.leer(datos).some((p) => p.tipo === "cuadro" && (p.clave || canal === CANAL.sonido))) llego[canal] = true;
  }
  clearTimeout(tope);
  exigir(llego[0]!, "la imagen de la tele llega para verla en el navegador");
  exigir(llego[1]!, "el sonido de la tele llega también");
  exigir(mandarATele({ tipo: "tecla", tecla: "abajo", baja: true, repite: 0 }) && mandarATele({ tipo: "tecla", tecla: "abajo", baja: false, repite: 0 }), "el control de la tele responde");
  await lector.cancel();
}

async function encender(casa: CasaTele) {
  const motivo = await abrirTele(casa, 240_000);
  if (motivo) {
    const registro = readFileSync(path.join(CASA.dir, "tele.log"), "utf8");
    // Las máquinas de GitHub son virtuales: a veces dicen que pueden y al arrancar no. Fuera de ahí, es un fallo.
    if (process.env.GITHUB_ACTIONS && /HV_UNSUPPORTED|failed to initialize WHPX/.test(registro)) {
      if (process.platform === "win32") exigir(motivo === "virtualizacion", "Geeper explica que falta la virtualización");
      return decir("SIN COMPROBAR: esta máquina virtual carga Google TV, pero no la puede encender");
    }
    console.log(`${motivo}; memoria libre ${Math.round(os.freemem() / 1e9)} GB\n${registro.slice(-5000)}`);
  }
  exigir(motivo === null, "la tele enciende");
  for (let n = 0; n < 240 && !existsSync(path.join(CASA.dir, "inicio-listo")); n++) await esperar(1000);
  exigir(existsSync(path.join(CASA.dir, "inicio-listo")), "Android termina de arrancar y Free My TV queda de inicio");
  exigir(await teleAbierta(), "la tele sigue encendida");
  await ver(casa);
}

async function tele() {
  instalarTele();
  for (let dicho = ""; !teleInstalada(); await esperar(1000)) {
    const e = estadoInstalacion();
    if (e.fase === "error") throw new Error(`FALLÓ: instalar la tele (${e.motivo})`);
    const t = `${e.fase} ${Math.floor(e.progreso * 10) * 10}%`;
    if (t !== dicho) decir((dicho = t));
  }
  exigir(true, "la tele se baja, se comprueba y se instala");
  const emulador = path.join(CASA.dir, "sdk", "emulator", process.platform === "win32" ? "emulator.exe" : "emulator");
  const acelera = (await correr(emulador, ["-accel-check"], { permitirFallo: true, timeout: 60_000 })).codigo === 0;
  // Las máquinas de GitHub con Windows o Mac no dejan virtualizar: ahí se comprueba que el emulador arranque y lo diga.
  const casa = { ...CASA, extra: ["-no-window", "-gpu", "swiftshader"] };
  if (acelera) {
    await encender(casa);
  } else {
    decir("este equipo no tiene virtualización: la tele no se puede encender aquí");
    const version = await correr(emulador, ["-version"], { permitirFallo: true, timeout: 60_000 });
    exigir(/Android emulator version/i.test(version.stdout + version.stderr), `el emulador de Google corre en este sistema (${version.codigo}: ${(version.stdout + version.stderr).slice(0, 300)})`);
    if (process.platform !== "darwin") exigir((await abrirTele(casa, 60_000)) === "virtualizacion", "y Geeper lo explica");
  }
  exigir(await cerrarTele(casa), "la tele se apaga");
  exigir(await borrarTele(casa), "la tele se desinstala");
  exigir(!existsSync(path.join(ESTUDIO, "tele")), "no deja nada en el disco");
}

void (process.argv[2] === "isla" ? isla() : tele()).then(() => process.exit(0), (e) => { console.error(e); process.exit(1); });
