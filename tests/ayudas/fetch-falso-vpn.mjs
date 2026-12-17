// Precarga para probar scripts/verificar-vpn.ts sin red: responde a los servicios de IP con lo que dicen las variables.
//   FALSO_PAIS (país de ipinfo.io, vacío = sin respuesta), FALSO_IP, FALSO_V6 (IP de api64.ipify.org, vacío = sin IPv6)
globalThis.fetch = async (entrada) => {
  const url = String(entrada instanceof Request ? entrada.url : entrada);
  const json = (x) => new Response(JSON.stringify(x), { status: 200, headers: { "content-type": "application/json" } });
  if (url.startsWith("https://ipinfo.io/")) {
    if (!process.env.FALSO_PAIS) return new Response("{}", { status: 500 });
    return json({ ip: process.env.FALSO_IP ?? "203.0.113.9", country: process.env.FALSO_PAIS });
  }
  if (url.startsWith("https://api64.ipify.org")) {
    if (!process.env.FALSO_V6) throw new TypeError("fetch failed");
    return json({ ip: process.env.FALSO_V6 });
  }
  throw new TypeError("fetch failed");
};
