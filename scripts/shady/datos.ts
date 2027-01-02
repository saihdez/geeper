import os from "node:os";
import path from "node:path";

/** Donde ShadyAI guarda sus tareas, sus copias de los repos y lo que aprende. */
export const DATOS = path.join(os.homedir(), ".local", "share", "shady");
