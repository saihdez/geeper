#if WINDOWS
using System.Runtime.InteropServices;
using Islote.Nucleo;
using Microsoft.Win32;
using Windows.Media.Control;
using Windows.UI.Notifications;
using Windows.UI.Notifications.Management;
using Estado = Windows.Media.Control.GlobalSystemMediaTransportControlsSessionPlaybackStatus;

namespace Islote.Plataforma;

public sealed partial class Windows : Sistema
{
    public override TimeSpan Ritmo => TimeSpan.FromSeconds(1);
    public override TimeSpan RitmoDeVolumen => TimeSpan.FromSeconds(0.25);

    GlobalSystemMediaTransportControlsSessionManager? _musica;
    async Task<GlobalSystemMediaTransportControlsSession?> Sesion() =>
        (_musica ??= await GlobalSystemMediaTransportControlsSessionManager.RequestAsync()).GetCurrentSession();

    public override async Task<Musica?> LeerMusica(Musica? anterior)
    {
        try
        {
            if (await Sesion() is not { } s) return null;
            var datos = await s.TryGetMediaPropertiesAsync();
            var tiempo = s.GetTimelineProperties();
            var sonando = s.GetPlaybackInfo().PlaybackStatus == Estado.Playing;
            var leida = tiempo.LastUpdatedTime.Year < 2000 ? DateTime.UtcNow : tiempo.LastUpdatedTime.UtcDateTime;
            var m = new Musica(NombreDeApp(s.SourceAppUserModelId), datos.Title ?? "", datos.Artist ?? "", sonando,
                (tiempo.Position - tiempo.StartTime).TotalSeconds, (tiempo.EndTime - tiempo.StartTime).TotalSeconds, leida);
            if (m.Clave == anterior?.Clave && anterior.Portada is not null) return m with { Portada = anterior.Portada };
            if (datos.Thumbnail is null) return m;
            using var abierta = await datos.Thumbnail.OpenReadAsync();
            using var bytes = new MemoryStream();
            await abierta.AsStreamForRead().CopyToAsync(bytes);
            return m with { Portada = bytes.ToArray() };
        }
        // El reproductor se puede cerrar a mitad de la pregunta.
        catch (Exception e) when (e is COMException or InvalidOperationException or IOException or UnauthorizedAccessException) { return null; }
    }

    /// <summary>«Spotify.exe» o «SpotifyAB.SpotifyMusic_zpdnekdrzrea0!Spotify» → «Spotify».</summary>
    static string NombreDeApp(string id)
    {
        var n = id.Split('!')[^1].Split('\\')[^1];
        n = n.EndsWith(".exe", StringComparison.OrdinalIgnoreCase) ? n[..^4] : n;
        return n.ToLowerInvariant() switch { "msedge" => "Edge", "chrome" => "Chrome", "firefox" => "Firefox", "" or "app" => "Música", _ => char.ToUpper(n[0]) + n[1..] };
    }

    public override async Task Mandar(Orden orden, double segundos = 0)
    {
        try
        {
            if (await Sesion() is not { } s) return;
            _ = orden switch
            {
                Orden.PausarOSeguir => await s.TryTogglePlayPauseAsync(),
                Orden.Siguiente => await s.TrySkipNextAsync(),
                Orden.Anterior => await s.TrySkipPreviousAsync(),
                _ => await s.TryChangePlaybackPositionAsync(TimeSpan.FromSeconds(segundos).Ticks),
            };
        }
        catch (Exception e) when (e is COMException or InvalidOperationException) { }
    }

    // Volumen (Core Audio). Se pide la salida cada vez: cambia al conectar unos audífonos.
    static T? ConSalida<T>(Func<IVolumenDeSalida, T> usar) where T : class
    {
        object? lista = null, salida = null, control = null;
        try
        {
            lista = new ListaDeSalidas();
            Marshal.ThrowExceptionForHR(((IListaDeSalidas)lista).GetDefaultAudioEndpoint(0, 1, out var s));
            salida = s;
            var id = typeof(IVolumenDeSalida).GUID;
            Marshal.ThrowExceptionForHR(s.Activate(ref id, 1, 0, out control));
            return usar((IVolumenDeSalida)control);
        }
        catch (Exception e) when (e is COMException or InvalidCastException or FileNotFoundException) { return null; } // sin salida de sonido
        finally { foreach (var o in new[] { control, salida, lista }) if (o is not null) Marshal.ReleaseComObject(o); }
    }

    public override Task<Volumen?> LeerVolumen() => Task.Run(() => ConSalida(v =>
    {
        Marshal.ThrowExceptionForHR(v.GetMasterVolumeLevelScalar(out var nivel));
        Marshal.ThrowExceptionForHR(v.GetMute(out var mudo));
        return new Volumen(Math.Round(nivel, 2), mudo);
    }));

    public override Task PonerVolumen(double nivel) => Task.Run(() => ConSalida(v =>
    {
        var nada = Guid.Empty;
        v.SetMasterVolumeLevelScalar((float)Math.Clamp(nivel, 0, 1), ref nada);
        if (nivel > 0) v.SetMute(false, ref nada);
        return "";
    }));

    [ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")] class ListaDeSalidas;
    [ComImport, Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IListaDeSalidas
    {
        [PreserveSig] int EnumAudioEndpoints(int flujo, int estado, out nint lista);
        [PreserveSig] int GetDefaultAudioEndpoint(int flujo, int papel, out ISalida salida);
    }
    [ComImport, Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface ISalida { [PreserveSig] int Activate(ref Guid id, int contexto, nint parametros, [MarshalAs(UnmanagedType.IUnknown)] out object control); }
    [ComImport, Guid("5CDF2C82-841E-4546-9722-0CF74078229A"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IVolumenDeSalida
    {
        [PreserveSig] int RegisterControlChangeNotify(nint p);
        [PreserveSig] int UnregisterControlChangeNotify(nint p);
        [PreserveSig] int GetChannelCount(out int n);
        [PreserveSig] int SetMasterVolumeLevel(float db, ref Guid contexto);
        [PreserveSig] int SetMasterVolumeLevelScalar(float nivel, ref Guid contexto);
        [PreserveSig] int GetMasterVolumeLevel(out float db);
        [PreserveSig] int GetMasterVolumeLevelScalar(out float nivel);
        [PreserveSig] int SetChannelVolumeLevel(int canal, float db, ref Guid contexto);
        [PreserveSig] int SetChannelVolumeLevelScalar(int canal, float nivel, ref Guid contexto);
        [PreserveSig] int GetChannelVolumeLevel(int canal, out float db);
        [PreserveSig] int GetChannelVolumeLevelScalar(int canal, out float nivel);
        [PreserveSig] int SetMute([MarshalAs(UnmanagedType.Bool)] bool mudo, ref Guid contexto);
        [PreserveSig] int GetMute([MarshalAs(UnmanagedType.Bool)] out bool mudo);
    }

    [StructLayout(LayoutKind.Sequential)] struct Caja { public int Izq, Arriba, Der, Abajo; }
    [StructLayout(LayoutKind.Sequential)] struct DatosPantalla { public int Bytes; public Caja Toda, Util; public int Marcas; }
    [LibraryImport("user32.dll")] private static partial nint GetForegroundWindow();
    [LibraryImport("user32.dll")] [return: MarshalAs(UnmanagedType.Bool)] private static partial bool SetForegroundWindow(nint v);
    [LibraryImport("user32.dll")] private static partial nint GetShellWindow();
    [LibraryImport("user32.dll")] [return: MarshalAs(UnmanagedType.Bool)] private static partial bool IsZoomed(nint v);
    [LibraryImport("user32.dll")] [return: MarshalAs(UnmanagedType.Bool)] private static partial bool GetWindowRect(nint v, out Caja c);
    [LibraryImport("user32.dll")] private static partial nint MonitorFromWindow(nint v, int marcas);
    [LibraryImport("user32.dll", EntryPoint = "GetMonitorInfoW")] [return: MarshalAs(UnmanagedType.Bool)] private static partial bool GetMonitorInfo(nint m, ref DatosPantalla d);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(nint v, char[] nombre, int largo);
    [LibraryImport("user32.dll")] private static partial uint GetClipboardSequenceNumber();
    [LibraryImport("user32.dll", EntryPoint = "SystemParametersInfoW")] [return: MarshalAs(UnmanagedType.Bool)] private static partial bool SystemParametersInfo(int que, int p, out int valor, int marcas);

    public override Task<bool> PantallaCompleta(nint ventana)
    {
        var frente = GetForegroundWindow();
        if (frente == 0 || frente == ventana || frente == GetShellWindow() || IsZoomed(frente)) return Task.FromResult(false);
        var nombre = new char[32];
        var clase = new string(nombre, 0, GetClassName(frente, nombre, nombre.Length));
        if (clase is "WorkerW" or "Progman" or "XamlExplorerHostIslandWindow" or "ForegroundStaging") return Task.FromResult(false); // el escritorio y Alt+Tab
        var pantalla = MonitorFromWindow(frente, 2);
        var d = new DatosPantalla { Bytes = Marshal.SizeOf<DatosPantalla>() };
        return Task.FromResult(pantalla == MonitorFromWindow(ventana, 2) && GetWindowRect(frente, out var c) && GetMonitorInfo(pantalla, ref d)
            && c.Izq <= d.Toda.Izq && c.Arriba <= d.Toda.Arriba && c.Der >= d.Toda.Der && c.Abajo >= d.Toda.Abajo);
    }

    nint _foco;
    public override void RecordarFoco(nint ventana) { if (GetForegroundWindow() is var f && f != ventana) _foco = f; }
    public override void DevolverFoco() { if (_foco != 0) SetForegroundWindow(_foco); }

    public override bool TieneElTeclado(nint ventana) => GetForegroundWindow() == ventana;
    [LibraryImport("user32.dll")] [return: MarshalAs(UnmanagedType.Bool)] private static partial bool AllowSetForegroundWindow(int proceso);
    /// <summary>Quien la persona acaba de abrir puede pasarle el teclado a la isla que ya estaba.</summary>
    public static void CederElTeclado() => AllowSetForegroundWindow(-1);

    public override long? VueltaDelPortapapeles => GetClipboardSequenceNumber();

    // Se le pregunta a Windows directamente: son marcas sin contenido, y otra capa podría no traerlas.
    [LibraryImport("user32.dll", EntryPoint = "RegisterClipboardFormatW", StringMarshalling = StringMarshalling.Utf16)] private static partial uint RegisterClipboardFormat(string nombre);
    [LibraryImport("user32.dll")] [return: MarshalAs(UnmanagedType.Bool)] private static partial bool IsClipboardFormatAvailable(uint formato);
    static readonly uint[] Marcas = [.. MarcasPrivadas.Select(RegisterClipboardFormat)];
    public override bool CopiaPrivada(IEnumerable<string> formatos) => Marcas.Any(IsClipboardFormatAvailable);

    /// <summary>
    /// Ventana de herramienta (no sale en Alt+Tab) y sin marco ni alto mínimo: a las que tienen marco Windows les pone 39 px, y lo que sobra taparía clics sin verse.
    /// </summary>
    public override void PrepararVentana(Avalonia.Controls.Window v)
    {
        Avalonia.Controls.Win32Properties.AddWindowStylesCallback(v, (estilo, extra) => (estilo & ~0x00CF0000u | 0x80000000u, extra | 0x80));
        Avalonia.Controls.Win32Properties.AddWndProcHookCallback(v, (nint _, uint mensaje, nint cual, nint datos, ref bool atendido) =>
        {
            if (mensaje == 0x312) { AlTocarAtajo((Atajo)(int)cual); atendido = true; return 0; } // WM_HOTKEY
            if (mensaje != 0x24) return 0; // WM_GETMINMAXINFO: el mínimo está después de tres puntos
            Marshal.WriteInt64(datos, 24, 1L << 32 | 1);
            atendido = true;
            return 0;
        });
    }

    [LibraryImport("user32.dll")] [return: MarshalAs(UnmanagedType.Bool)] private static partial bool RegisterHotKey(nint v, int id, uint con, uint tecla);
    [LibraryImport("user32.dll")] [return: MarshalAs(UnmanagedType.Bool)] private static partial bool UnregisterHotKey(nint v, int id);
    nint _conAtajos;
    protected override bool EmpezarAtajos(nint ventana) => (_conAtajos = ventana) != 0;
    // Ctrl, Alt y que no se repita al mantenerla apretada.
    protected override bool PonerAtajo(int id, char tecla, bool mayus) => RegisterHotKey(_conAtajos, id, 0x4003u | (mayus ? 4u : 0), tecla);
    protected override void SoltarAtajos()
    {
        if (_conAtajos != 0) foreach (var a in Atajos.Todos) UnregisterHotKey(_conAtajos, (int)a.Cual);
    }

    public override Task<IReadOnlyList<Dispositivo>> LeerDispositivos() => Task.Run(() => BluetoothWindows.Leer());

    /// <summary>Configuración de Windows → Accesibilidad → Efectos de animación.</summary>
    public override bool MenosMovimiento => SystemParametersInfo(0x1042, 0, out var animaciones, 0) && animaciones == 0;

    // ── Brillo: la pantalla de una laptop por su controlador; los monitores, por el cable (DDC/CI) ──

    delegate bool PorMonitor(nint m, nint dc, nint caja, nint dato);
    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] struct MonitorFisico { public nint Manija; [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 128)] public string Nombre; }
    [DllImport("user32.dll")] static extern bool EnumDisplayMonitors(nint dc, nint caja, PorMonitor que, nint dato);
    [DllImport("dxva2.dll")] static extern bool GetNumberOfPhysicalMonitorsFromHMONITOR(nint m, out uint n);
    [DllImport("dxva2.dll", CharSet = CharSet.Unicode)] static extern bool GetPhysicalMonitorsFromHMONITOR(nint m, uint n, [Out] MonitorFisico[] lista);
    [DllImport("dxva2.dll")] static extern bool DestroyPhysicalMonitors(uint n, MonitorFisico[] lista);
    [DllImport("dxva2.dll")] static extern bool GetMonitorBrightness(nint m, out uint minimo, out uint actual, out uint maximo);
    [DllImport("dxva2.dll")] static extern bool SetMonitorBrightness(nint m, uint nivel);
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)] static extern Microsoft.Win32.SafeHandles.SafeFileHandle CreateFile(string nombre, uint acceso, uint comparte, nint seguridad, uint como, uint marcas, nint plantilla);
    [DllImport("kernel32.dll")] static extern bool DeviceIoControl(Microsoft.Win32.SafeHandles.SafeFileHandle h, uint codigo, byte[]? entra, int largoEntra, byte[]? sale, int largoSale, out int leidos, nint nada);

    readonly Lock _monitores = new(); // el cable atiende de a uno

    /// <param name="usar">Pantalla, su monitor, y si es la principal.</param>
    static void PorCadaMonitor(Action<string, DatosPantalla, nint> usar) => EnumDisplayMonitors(0, 0, (m, _, _, _) =>
    {
        var d = new DatosPantalla { Bytes = Marshal.SizeOf<DatosPantalla>() };
        if (!GetMonitorInfo(m, ref d) || !GetNumberOfPhysicalMonitorsFromHMONITOR(m, out var n) || n == 0) return true;
        var lista = new MonitorFisico[n];
        if (!GetPhysicalMonitorsFromHMONITOR(m, n, lista)) return true;
        try { for (var i = 0; i < n; i++) usar($"{d.Toda.Izq},{d.Toda.Arriba},{i}", d, lista[i].Manija); }
        finally { DestroyPhysicalMonitors(n, lista); }
        return true;
    }, 0);

    static T? Laptop<T>(Func<Microsoft.Win32.SafeHandles.SafeFileHandle, T?> usar) where T : class
    {
        using var h = CreateFile(@"\\.\LCD", 0x80000000, 3, 0, 3, 0, 0);
        return h.IsInvalid ? null : usar(h);
    }

    public override Task<IReadOnlyList<Brillo>> LeerBrillos(bool soloPropia) => Task.Run<IReadOnlyList<Brillo>>(() =>
    {
        var lista = new List<Brillo>();
        if (Laptop(h => { var b = new byte[3]; return DeviceIoControl(h, 0x230498, null, 0, b, 3, out var n, 0) && n == 3 ? b : null; }) is { } leido)
            lista.Add(new("laptop", "Esta pantalla", leido[GetSystemPowerStatus(out var e) && e.Enchufada == 1 ? 1 : 2] / 100.0, true));
        if (soloPropia) return lista;
        lock (_monitores)
            PorCadaMonitor((id, d, m) =>
            {
                if (!GetMonitorBrightness(m, out var min, out var actual, out var max) || max <= min) return;
                var medida = $"{d.Toda.Der - d.Toda.Izq} × {d.Toda.Abajo - d.Toda.Arriba}";
                lista.Add(new(id, (d.Marcas & 1) != 0 ? $"Principal, {medida}" : $"Pantalla de {medida}", (actual - min) / (double)(max - min), false));
            });
        return lista;
    });

    public override Task PonerBrillo(string id, double nivel) => Task.Run(() =>
    {
        nivel = Math.Clamp(nivel, 0, 1);
        if (id == "laptop") { var v = (byte)Math.Round(nivel * 100); Laptop(h => { DeviceIoControl(h, 0x23049C, [3, v, v], 3, null, 0, out _, 0); return ""; }); return; }
        lock (_monitores)
            PorCadaMonitor((este, datos, m) => { if (este == id && GetMonitorBrightness(m, out var min, out _, out var max)) SetMonitorBrightness(m, (uint)Math.Round(min + nivel * (max - min))); });
    });

    [StructLayout(LayoutKind.Sequential)] struct Energia { public byte Enchufada, Marcas, Porciento, Ahorro; public int Segundos, SegundosLlena; }
    [DllImport("kernel32.dll")] static extern bool GetSystemPowerStatus(out Energia e);
    public override Task<Bateria?> LeerBateria() => Task.FromResult(GetSystemPowerStatus(out var e) && (e.Marcas & 128) == 0 && e.Porciento <= 100
        ? new Bateria(e.Porciento / 100.0, e.Enchufada == 1, e.Segundos > 0 && e.Enchufada != 1 ? TimeSpan.FromSeconds(e.Segundos) : null) : null);

    [StructLayout(LayoutKind.Sequential)] struct UltimoUso { public int Bytes; public uint Cuando; }
    [DllImport("user32.dll")] static extern bool GetLastInputInfo(ref UltimoUso u);
    public override Task<double> SinUsar()
    {
        var u = new UltimoUso { Bytes = 8 };
        return Task.FromResult(GetLastInputInfo(ref u) ? unchecked((uint)Environment.TickCount - u.Cuando) / 1000.0 : 0);
    }

    // ── Avisos de otras apps ──

    public override bool VeAvisos => true;

    public override async Task<IReadOnlyList<AvisoDeApp>?> LeerAvisos()
    {
        var oyente = UserNotificationListener.Current;
        if (oyente.GetAccessStatus() != UserNotificationListenerAccessStatus.Allowed) return null;
        var lista = new List<AvisoDeApp>();
        foreach (var n in await oyente.GetNotificationsAsync(NotificationKinds.Toast))
        {
            try
            {
                var textos = n.Notification.Visual.GetBinding(KnownNotificationBindings.ToastGeneric)?.GetTextElements().Select(t => t.Text.Trim()).Where(t => t != "").ToList() ?? [];
                var (app, id) = (n.AppInfo.DisplayInfo.DisplayName, n.AppInfo.AppUserModelId);
                lista.Add(new($"{n.Id}", app, textos.FirstOrDefault() ?? "", string.Join(' ', textos.Skip(1)), n.CreationTime.UtcDateTime, id == "" ? null : $@"shell:AppsFolder\{id}"));
            }
            catch (Exception e) when (e is COMException or InvalidOperationException or FileNotFoundException) { } // la app ya no está instalada
        }
        return [.. lista.OrderByDescending(a => a.Cuando)];
    }

    public override void QuitarAviso(string id)
    {
        try { UserNotificationListener.Current.RemoveNotification(uint.Parse(id)); }
        catch (Exception e) when (e is COMException or ArgumentException) { } // ya no estaba
    }

    public override async Task PedirPermisoDeAvisos()
    {
        if (await UserNotificationListener.Current.RequestAccessAsync() != UserNotificationListenerAccessStatus.Allowed) AbrirFuera("ms-settings:privacy-notifications");
    }

    const string Arranque = @"Software\Microsoft\Windows\CurrentVersion\Run";
    public override bool ArrancaConElSistema
    {
        get { using var k = Registry.CurrentUser.OpenSubKey(Arranque); return k?.GetValue("Islote") is not null; }
        set
        {
            using var k = Registry.CurrentUser.CreateSubKey(Arranque);
            if (value) k.SetValue("Islote", $"\"{Programa}\""); else k.DeleteValue("Islote", throwOnMissingValue: false);
        }
    }
}
#endif
