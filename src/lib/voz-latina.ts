/**
 * Las voces rápidas de «Música y voz» en español: Kokoro con pronunciación de Latinoamérica («gracias», no «graθias»),
 * una pausa entre frases y el volumen parejo de una locución. Los demás idiomas van como siempre (voz.ts). También la
 * usan los videos nuevos (`voz.acento` en esquema.ts); los de antes no, o una escena rehecha sonaría distinta.
 */
import { existsSync } from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import { correr, type Registro } from "./proceso";
import { CACHE_HF, FFMPEG, PYTHON_VOZ, RAIZ_REPO } from "./rutas";
import { sintetizar } from "./voz";

export const MODELO_KOKORO = path.join(CACHE_HF, "tts", "models", "kokoro-v1.0.onnx");
export const VOCES_KOKORO = path.join(CACHE_HF, "tts", "voices", "voices-v1.0.bin");
/** Un punto más despacio que Kokoro de fábrica, que corre un poco. Los videos no la suman: su estilo ya trae el ritmo. */
const CALMA = 0.95;
const ACABADO = "highpass=f=70,acompressor=threshold=0.125:ratio=2:attack=15:release=180:knee=2.828,loudnorm=I=-16:TP=-1.5:LRA=11";

export async function sintetizarLatina(texto: string, voz: string, velocidad: number, salida: string, log: Registro, calma = CALMA): Promise<void> {
  const lista = () => existsSync(MODELO_KOKORO) && existsSync(VOCES_KOKORO);
  // Las voces en español de Kokoro empiezan con «e». Sin los modelos (la primera vez), voz.ts los baja.
  if (!voz.startsWith("e") || !lista()) await sintetizar(texto, voz, velocidad, salida, log);
  if (!voz.startsWith("e") || !lista()) return;
  const cruda = `${salida}.cruda.wav`;
  try {
    await correr(PYTHON_VOZ, ["-I", path.join(RAIZ_REPO, "py", "voz_latina.py")], {
      entrada: JSON.stringify({ modelo: MODELO_KOKORO, voces: VOCES_KOKORO, voz, velocidad: velocidad * calma, texto, salida: cruda }), timeout: 600_000,
    });
    await correr(FFMPEG, ["-v", "error", "-y", "-i", cruda, "-af", ACABADO, "-ac", "1", "-ar", "48000", salida]);
  } finally {
    await fs.rm(cruda, { force: true });
  }
}
