import { z } from "zod";

export const NombreRepo = z.string().regex(/^[a-z][a-z0-9-]{0,40}$/);
