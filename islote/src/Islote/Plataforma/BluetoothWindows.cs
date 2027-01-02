#if WINDOWS
using System.Runtime.InteropServices;
using System.Text;
using Islote.Nucleo;

namespace Islote.Plataforma;

/// <summary>Lo mismo que muestra Configuración → Bluetooth, leído del administrador de dispositivos.</summary>
static class BluetoothWindows
{
    [StructLayout(LayoutKind.Sequential)] readonly struct Llave(string grupo, uint numero) { readonly Guid _grupo = new(grupo); readonly uint _numero = numero; }
    static readonly Llave Contenedor = new("8c7ed206-3f8a-4827-b3ab-ae9e1faefc6c", 2), Nombre = new("a45c254e-df1c-4efd-8020-67d146a850e0", 14),
        Conectado = new("83da6326-97a6-4088-9453-a1923f573b29", 15), Nivel = new("104ea319-6ee2-4701-bd47-8ddbf425bbe5", 2);

    [DllImport("cfgmgr32.dll", CharSet = CharSet.Unicode)] static extern int CM_Get_Device_ID_List_SizeW(out uint largo, string filtro, uint marcas);
    [DllImport("cfgmgr32.dll", CharSet = CharSet.Unicode)] static extern int CM_Get_Device_ID_ListW(string filtro, [Out] char[] lista, uint largo, uint marcas);
    [DllImport("cfgmgr32.dll", CharSet = CharSet.Unicode)] static extern int CM_Locate_DevNodeW(out uint nodo, string id, uint marcas);
    [DllImport("cfgmgr32.dll", CharSet = CharSet.Unicode)] static extern int CM_Get_DevNode_PropertyW(uint nodo, in Llave llave, out uint tipo, [Out] byte[] dato, ref uint largo, uint marcas);

    static byte[]? Dato(uint nodo, in Llave llave)
    {
        var dato = new byte[512];
        var largo = (uint)dato.Length;
        return CM_Get_DevNode_PropertyW(nodo, llave, out _, dato, ref largo, 0) == 0 ? dato[..(int)largo] : null;
    }

    static string[] Ids(string bus)
    {
        const uint presentesDelBus = 0x101;
        if (CM_Get_Device_ID_List_SizeW(out var largo, bus, presentesDelBus) != 0 || largo < 2) return [];
        var lista = new char[largo];
        return CM_Get_Device_ID_ListW(bus, lista, largo, presentesDelBus) == 0 ? new string(lista).Split('\0', StringSplitOptions.RemoveEmptyEntries) : [];
    }

    /// <param name="todos">También los emparejados que ahora no están conectados.</param>
    public static IReadOnlyList<Dispositivo> Leer(bool todos = false)
    {
        // Cada dispositivo son varios nodos (él y sus servicios) que comparten contenedor. La batería puede estar en cualquiera.
        var nodos = new[] { "BTHENUM", "BTHLE", "BTHLEDEVICE", "BTHHFENUM" }.SelectMany(Ids)
            .Select(id => (Id: id, Nodo: CM_Locate_DevNodeW(out var n, id, 0) == 0 ? n : 0)).Where(x => x.Nodo != 0)
            .Select(x => (x.Id, x.Nodo, Grupo: Dato(x.Nodo, Contenedor) is { Length: 16 } g ? new Guid(g) : Guid.Empty)).Where(x => x.Grupo != Guid.Empty);
        var lista = new List<Dispositivo>();
        foreach (var g in nodos.GroupBy(x => x.Grupo))
        {
            var propios = g.Where(x => x.Id.Contains(@"\DEV_", StringComparison.OrdinalIgnoreCase)).ToList();
            if (propios.Count == 0 || !todos && !propios.Any(x => Dato(x.Nodo, Conectado) is [not 0, ..])) continue;
            var nombre = propios.Select(x => Dato(x.Nodo, Nombre)).FirstOrDefault(d => d is not null) is { } letras ? Encoding.Unicode.GetString(letras).TrimEnd('\0') : "Dispositivo Bluetooth";
            // «BTHENUM\{0000110B-0000-1000-…»: los servicios, por su número corto.
            var servicios = g.Select(x => x.Id.IndexOf(@"\{0000", StringComparison.Ordinal) is var i and >= 0 ? x.Id.Substring(i + 6, 4).ToLowerInvariant() : "").ToHashSet();
            var niveles = propios.Concat(g).Select(x => Dato(x.Nodo, Nivel)).FirstOrDefault(d => d is [<= 100, ..]);
            lista.Add(new($"{g.Key}", nombre, Dispositivo.QueEs(nombre, servicios), niveles is null ? null : niveles[0] / 100.0));
        }
        return lista;
    }
}
#endif
