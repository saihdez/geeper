/**
 * Los números del negocio antes de gastar en anuncios: cuánto deja cada venta, desde cuántas ventas al día
 * se gana, cómo sale el primer año mes a mes y cuánto dinero hace falta. Es la calculadora de
 * `founder-cfo/unit_economics.py` (founder-skill, MIT, © Jake Schincariol) pasada a TypeScript para que
 * corra igual en la web, el escritorio y la PC, sin Python. Todo sale de lo que la persona escribe: lo que
 * falta es un error, nunca un número inventado.
 */
import { z } from "zod";

const Linea = z.object({ nombre: z.string().trim().min(1).max(80), costo: z.number().finite().min(0).max(1e9) });
export type Linea = z.infer<typeof Linea>;

export const Numeros = z
  .object({
    /** Lo que se vende, en singular: «taza», «pedido», «cliente al mes». */
    unidad: z.string().trim().min(1).max(40).default("venta"),
    precio: z.number().finite().gt(0).max(1e9),
    /** Lo que cuesta UNA venta: ingredientes, empaque, envío, comisión de la tarjeta. */
    variables: z.array(Linea).max(40).default([]),
    /** Lo que se paga cada mes se venda o no: renta, sueldos, programas. */
    fijosMensuales: z.array(Linea).max(40).default([]),
    /** Lo que se gasta una sola vez antes de abrir. */
    arranque: z.array(Linea).max(40).default([]),
    diasPorMes: z.number().finite().gt(0).max(31).default(30),
    /** Lo máximo que se puede vender al día. */
    capacidadPorDia: z.number().finite().gt(0).max(1e9).nullable().default(null),
    /** Las ventas al día cuando ya está andando. */
    planPorDia: z.number().finite().min(0).max(1e9).nullable().default(null),
    /** Ventas al día en cada uno de los 12 meses del primer año (opcional). */
    rampa: z.array(z.number().finite().min(0).max(1e9)).length(12).nullable().default(null),
  })
  .refine((n) => (n.planPorDia ?? 0) > 0 || n.rampa !== null, { message: "Escribe cuántas ventas al día esperas." });
export type Numeros = z.infer<typeof Numeros>;

export interface Mes {
  mes: number;
  porDia: number;
  ventas: number;
  ingresos: number;
  variables: number;
  fijos: number;
  ganancia: number;
  acumulado: number;
}

export interface Economia {
  unidad: string;
  precio: number;
  variablePorVenta: number;
  /** Lo que deja cada venta para pagar los costos fijos. */
  contribucion: number;
  contribucionPct: number;
  fijosMensuales: number;
  arranque: number;
  planPorDia: number;
  /** Ganancia sobre cada venta, con todos los costos, al ritmo del plan; null si no se vende nada. */
  margenAlPlan: number | null;
  /** Ventas al día para no perder; null si cada venta pierde dinero (nunca se alcanza). */
  equilibrioPorDia: number | null;
  capacidadPorDia: number | null;
  ingresosAnio1: number;
  gananciaAnio1: number;
  gananciaAnio1TrasArranque: number;
  /** Mes (1 a 12) en que se recupera lo del arranque; null si no pasa en el primer año. */
  mesRecuperacion: number | null;
  /** Dinero que hace falta tener antes de que el negocio se pague solo. */
  dineroNecesario: number;
  meses: Mes[];
  alertas: string[];
}

const suma = (ls: Linea[]) => ls.reduce((a, l) => a + l.costo, 0);

export const dinero = (v: number, decimales = 0) =>
  `${v < 0 ? "-" : ""}$${Math.abs(decimales ? v : Math.round(v)).toLocaleString("es-MX", { minimumFractionDigits: decimales, maximumFractionDigits: decimales })}`;

/** Calcula todo. `precio` y `volumen` sirven para los «¿y si…?» sin tocar lo escrito. */
export function calcular(n: Numeros, opc: { precio?: number; volumen?: number } = {}): Economia {
  const precio = opc.precio ?? n.precio;
  const volumen = opc.volumen ?? 1;
  if (!(precio > 0)) throw new Error("El precio tiene que ser mayor que cero.");
  const variable = suma(n.variables);
  const fijos = suma(n.fijosMensuales);
  const arranque = suma(n.arranque);
  const dias = n.diasPorMes;

  const rampa = n.rampa ? n.rampa.map((v) => v * volumen) : null;
  let plan = (n.planPorDia ?? 0) * volumen;
  const meses12 = rampa ?? Array<number>(12).fill(plan);
  if (!plan) plan = meses12[11]!;

  const contribucion = precio - variable;
  const equilibrio = contribucion <= 0 ? null : fijos / (contribucion * dias);
  const ventasMesPlan = plan * dias;
  const margen = ventasMesPlan > 0 ? (contribucion - fijos / ventasMesPlan) / precio : null;

  const meses: Mes[] = [];
  let acumulado = -arranque;
  let mesRecuperacion: number | null = null;
  meses12.forEach((porDia, i) => {
    const ventas = porDia * dias;
    const ingresos = ventas * precio;
    const variables = ventas * variable;
    const ganancia = ingresos - variables - fijos;
    acumulado += ganancia;
    if (mesRecuperacion === null && acumulado >= 0) mesRecuperacion = i + 1;
    meses.push({ mes: i + 1, porDia, ventas, ingresos, variables, fijos, ganancia, acumulado });
  });
  const gananciaAnio1 = meses.reduce((a, m) => a + m.ganancia, 0);
  const ingresosAnio1 = meses.reduce((a, m) => a + m.ingresos, 0);
  const dineroNecesario = -Math.min(-arranque, ...meses.map((m) => m.acumulado));

  const cap = n.capacidadPorDia;
  const u = n.unidad;
  const alertas: string[] = [];
  if (contribucion <= 0) alertas.push(`Cada ${u} pierde dinero antes de pagar renta y sueldos: el precio es menor que su costo.`);
  if (cap !== null && equilibrio !== null && equilibrio > cap) alertas.push(`Para no perder necesitas ${Math.ceil(equilibrio)} ventas al día y sólo caben ${cap}.`);
  if (cap !== null && plan > cap) alertas.push(`El plan (${Math.round(plan)} al día) es más de lo que cabe (${cap}).`);
  if (gananciaAnio1 < 0) alertas.push(`El primer año pierde dinero al operar (${dinero(gananciaAnio1)}).`);
  if (mesRecuperacion === null) alertas.push("Lo que se gasta para arrancar no se recupera en el primer año.");

  return {
    unidad: u, precio, variablePorVenta: variable, contribucion, contribucionPct: contribucion / precio,
    fijosMensuales: fijos, arranque, planPorDia: plan, margenAlPlan: margen, equilibrioPorDia: equilibrio,
    capacidadPorDia: cap, ingresosAnio1, gananciaAnio1, gananciaAnio1TrasArranque: gananciaAnio1 - arranque,
    mesRecuperacion, dineroNecesario, meses, alertas,
  };
}

export interface Escenario {
  nombre: string;
  e: Economia;
}

/** Los tres «¿y si…?» que todo plan debería aguantar. */
export function escenarios(n: Numeros): Escenario[] {
  const base = calcular(n);
  const peor: Numeros = { ...n, variables: n.variables.map((l) => ({ ...l, costo: l.costo * 1.15 })) };
  return [
    { nombre: "Tu plan", e: base },
    { nombre: "Precio 10 % más bajo", e: calcular(n, { precio: base.precio * 0.9 }) },
    { nombre: "20 % menos ventas", e: calcular(n, { volumen: 0.8 }) },
    { nombre: "Costos 15 % más altos", e: calcular(peor) },
  ];
}
