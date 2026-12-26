/** Una fila de avatares para elegir a uno, o a ninguno. */
export function ElegirPersona({ avatares, valor, elegir, ninguno }: {
  avatares: { id: string; nombre: string; retrato: string }[]; valor: string | null; elegir: (id: string | null) => void; ninguno: string;
}) {
  return (
    <div className="flex flex-wrap gap-2">
      <button type="button" aria-pressed={!valor} onClick={() => elegir(null)}
        className="opcion-tarjeta flex h-24 w-20 items-center justify-center text-center text-xs">{ninguno}</button>
      {avatares.map((a) => (
        <button key={a.id} type="button" aria-pressed={valor === a.id} onClick={() => elegir(a.id)}
          className="opcion-tarjeta w-20 overflow-hidden">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={a.retrato} alt="" className="h-[4.5rem] w-full object-cover" />
          <span className="block truncate px-1 text-xs">{a.nombre}</span>
        </button>
      ))}
    </div>
  );
}
