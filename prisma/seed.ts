import { db } from "../src/lib/db";
import { sembrarPlantillas } from "../src/lib/sembrar-plantillas";
import { existeClave, obtenerClave, rutaClave } from "../src/servicios/redes/cifrado";

async function main() {
  await sembrarPlantillas(db);
  // Clave de cifrado de los tokens de las redes (PUBLICAR.md §6): se crea una sola vez, fuera del repo.
  if (!existeClave()) {
    obtenerClave();
    console.log(`Clave de cifrado de tokens creada en ${rutaClave()} (permisos 600). Respáldala: sin ella hay que reconectar las cuentas.`);
  }
  console.log(`Plantillas: ${(await db.plantilla.findMany()).map((p) => p.nombre).join(", ")}`);
}

main().finally(() => db.$disconnect());
