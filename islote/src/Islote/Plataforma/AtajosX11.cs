#if !WINDOWS
using System.Runtime.InteropServices;

namespace Islote.Plataforma;

/// <summary>Atajos en X11, con una conexión propia para no mezclarse con la de la ventana.</summary>
sealed partial class AtajosX11 : IDisposable
{
    const string X = "libX11.so.6";
    [LibraryImport(X, StringMarshalling = StringMarshalling.Utf8)] private static partial nint XOpenDisplay(string? cual);
    [LibraryImport(X)] private static partial int XCloseDisplay(nint d);
    [LibraryImport(X)] private static partial nint XDefaultRootWindow(nint d);
    [LibraryImport(X)] private static partial byte XKeysymToKeycode(nint d, nint tecla);
    [LibraryImport(X)] private static partial int XGrabKey(nint d, int tecla, uint con, nint ventana, int dueno, int raton, int teclado);
    [LibraryImport(X)] private static partial int XUngrabKey(nint d, int tecla, uint con, nint ventana);
    [LibraryImport(X)] private static partial int XSync(nint d, int tirar);
    [LibraryImport(X)] private static partial int XPending(nint d);
    [LibraryImport(X)] private static partial int XConnectionNumber(nint d);
    [LibraryImport(X)] private static partial int XNextEvent(nint d, nint evento);
    [LibraryImport(X)] private static partial int XkbSetDetectableAutoRepeat(nint d, int si, out int puede);
    [LibraryImport(X)] private static partial nint XSetErrorHandler(nint quien);
    [LibraryImport("libc")] private static partial int poll(ref Espera e, nuint cuantos, int ms);
    [StructLayout(LayoutKind.Sequential)] struct Espera { public int Archivo; public short Pide, Hay; }

    const uint Mayus = 1, Bloqueo = 2, Ctrl = 4, Alt = 8, Numeros = 16;
    static bool s_ocupada;
    [UnmanagedCallersOnly] static int Fallo(nint d, nint e) { s_ocupada = true; return 0; }

    readonly nint _d;
    readonly Dictionary<(int Tecla, uint Con), int> _ids = [];
    readonly Action<int> _alTocar;
    Thread? _hilo;
    volatile bool _fin;

    AtajosX11(nint d, Action<int> alTocar) => (_d, _alTocar) = (d, alTocar);

    public static AtajosX11? Abrir(Action<int> alTocar)
    {
        try { return XOpenDisplay(null) is var d and not 0 ? new(d, alTocar) : null; }
        catch (DllNotFoundException) { return null; }
    }

    /// <summary>Falso si otra app ya usa esa combinación.</summary>
    public unsafe bool Poner(int id, char tecla, bool mayus)
    {
        var codigo = XKeysymToKeycode(_d, char.ToLowerInvariant(tecla));
        if (codigo == 0) return false;
        var con = Ctrl | Alt | (mayus ? Mayus : 0);
        var raiz = XDefaultRootWindow(_d);
        // Bloq Mayús y Bloq Num cuentan como teclas apretadas: se piden las cuatro combinaciones.
        uint[] todas = [con, con | Bloqueo, con | Numeros, con | Bloqueo | Numeros];
        s_ocupada = false;
        var antes = XSetErrorHandler((nint)(delegate* unmanaged<nint, nint, int>)&Fallo);
        foreach (var c in todas) XGrabKey(_d, codigo, c, raiz, 0, 1, 1);
        XSync(_d, 0);
        if (s_ocupada) { foreach (var c in todas) XUngrabKey(_d, codigo, c, raiz); XSync(_d, 0); }
        XSetErrorHandler(antes);
        if (!s_ocupada) _ids[(codigo, con)] = id;
        return !s_ocupada;
    }

    public void Escuchar()
    {
        XkbSetDetectableAutoRepeat(_d, 1, out _); // mantenerla apretada no manda sueltas falsas
        _hilo = new(Oir) { IsBackground = true, Name = "atajos" };
        _hilo.Start();
    }

    void Oir()
    {
        var evento = Marshal.AllocHGlobal(192);
        var apretadas = new HashSet<int>();
        while (!_fin)
        {
            while (XPending(_d) > 0)
            {
                XNextEvent(_d, evento);
                var (tipo, con, tecla) = (Marshal.ReadInt32(evento), (uint)Marshal.ReadInt32(evento, 80), Marshal.ReadInt32(evento, 84));
                if (tipo == 3) apretadas.Remove(tecla);
                else if (tipo == 2 && apretadas.Add(tecla) && _ids.TryGetValue((tecla, con & (Mayus | Ctrl | Alt)), out var id)) _alTocar(id);
            }
            var e = new Espera { Archivo = XConnectionNumber(_d), Pide = 1 };
            poll(ref e, 1, 200);
        }
        Marshal.FreeHGlobal(evento);
        XCloseDisplay(_d); // suelta los atajos
    }

    public void Dispose()
    {
        _fin = true;
        if (_hilo is null) XCloseDisplay(_d); else _hilo.Join(1000);
    }
}
#endif
