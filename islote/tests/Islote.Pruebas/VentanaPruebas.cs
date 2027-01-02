using Avalonia;
using Avalonia.Controls;
using Avalonia.Headless;
using Avalonia.Input;
using Avalonia.Threading;
using Avalonia.VisualTree;
using Islote.Nucleo;
using Islote.Plataforma;
using Islote.Vistas;
using Xunit;

namespace Islote.Pruebas;

public static class Arranque
{
    public static AppBuilder BuildAvaloniaApp() => AppBuilder.Configure<Aplicacion>().UseSkia().UseHeadless(new() { UseHeadlessDrawing = false });
}

sealed class SistemaFalso : Sistema
{
    public List<string> Pedidos { get; } = [];
    public override Task<Musica?> LeerMusica(Musica? anterior) => Task.FromResult<Musica?>(null);
    public override Task Mandar(Orden orden, double segundos = 0) { Pedidos.Add($"{orden} {segundos:0}"); return Task.CompletedTask; }
    public override Task<Volumen?> LeerVolumen() => Task.FromResult<Volumen?>(null);
    public override Task PonerVolumen(double nivel) { Pedidos.Add($"volumen {nivel:0.0}"); return Task.CompletedTask; }
    public Muesca? LaMuesca { get; set; }
    public override Muesca? LeerMuesca(double x, double ancho) => LaMuesca;
    public bool Teclado { get; set; } = true;
    public override bool TieneElTeclado(nint ventana) => Teclado;
    public HashSet<(char, bool)> Ocupados { get; init; } = [];
    protected override bool EmpezarAtajos(nint ventana) => true;
    protected override bool PonerAtajo(int id, char tecla, bool mayus) => !Ocupados.Contains((tecla, mayus));
    public override bool VeAvisos => true;
    public override void QuitarAviso(string id) => Pedidos.Add($"quitar {id}");
    public override Task<IReadOnlyList<Brillo>> LeerBrillos(bool soloPropia) => Task.FromResult<IReadOnlyList<Brillo>>([new("a", "Principal, 2560 × 1440", 0.7, false), new("b", "Pantalla de 3440 × 1440", 1, false)]);
    public override Task PonerBrillo(string id, double nivel) { Pedidos.Add($"brillo {id} {nivel:0.0}"); return Task.CompletedTask; }
    public override bool ArrancaConElSistema { get; set; }
}

/// <summary>La ventana de verdad, sin pantalla. Con ISLOTE_CAPTURAS=carpeta deja además una imagen de cada estado.</summary>
public class VentanaPruebas
{
    static readonly HeadlessUnitTestSession Sesion = HeadlessUnitTestSession.StartNew(typeof(Arranque));

    static Task En(Func<Isla, SistemaFalso, Ventana, Task> prueba) => Sesion.Dispatch(async () =>
    {
        Environment.SetEnvironmentVariable("ISLOTE_DATOS", Path.Combine(Path.GetTempPath(), "islote-pruebas"));
        var (isla, sistema) = (new Isla(), new SistemaFalso());
        var v = new Ventana(isla, sistema);
        v.Show();
        await prueba(isla, sistema, v);
        v.Close();
        return true;
    }, TestContext.Current.CancellationToken);

    static async Task Pasar(double segundos)
    {
        for (var fin = DateTime.UtcNow.AddSeconds(segundos); DateTime.UtcNow < fin;)
        {
            AvaloniaHeadlessPlatform.ForceRenderTimerTick();
            Dispatcher.UIThread.RunJobs();
            await Task.Delay(10);
        }
    }

    static async Task Foto(Ventana v, string nombre)
    {
        await Pasar(0.7);
        if (Environment.GetEnvironmentVariable("ISLOTE_CAPTURAS") is { } c) { Directory.CreateDirectory(c); v.CaptureRenderedFrame()!.Save(Path.Combine(c, nombre + ".png"), new Avalonia.Media.Imaging.PngBitmapEncoderOptions()); }
        foreach (var t in v.GetVisualDescendants().OfType<Control>().Where(t => t is Button or CheckBox or Slider && t.IsEffectivelyVisible && t.FindAncestorOfType<ScrollViewer>() is null))
        {
            var esquina = t.TranslatePoint(new(t.Bounds.Width, t.Bounds.Height), v)!.Value;
            Assert.True(esquina.X <= v.Width && esquina.Y <= v.Height, $"{nombre}: «{Avalonia.Automation.AutomationProperties.GetName(t)}» se sale ({esquina})");
        }
    }

    static Trabajo Tr(string id, string nombre, string estado, double n, string? video = "Receta de café") => new(id, "render", nombre, estado, n, video is null ? null : "v" + id, video);

    [Fact]
    public Task Cada_estado_entra_en_su_medida() => En(async (isla, sistema, v) =>
    {
        var ahora = DateTime.UtcNow;
        await Foto(v, "01-reposo");
        Assert.Equal((179, 32), (v.Width, v.Height));
        isla.PonerVolumen(new(0.3, false), ahora); isla.PonerVolumen(new(0.4, false), ahora);
        await Foto(v, "02-volumen");
        isla.Tic(ahora.AddSeconds(3));
        isla.PonerMusica(new("Spotify", "Una canción con un título larguísimo que no entra", "Ana y sus amigos", true, 42, 215, ahora), ahora);
        await Foto(v, "03-musica");
        isla.Abrir(); isla.Fijar(); await Foto(v, "10-abierta-musica");
        isla.Abrir(Pestana.Geepy); await Foto(v, "30-geepy-cerrado");
        isla.Abrir(Pestana.Geeper); await Foto(v, "11-geeper-cerrado");
        isla.PonerTrabajos([], ahora); await Foto(v, "12-geeper-vacio");
        isla.Abrir(Pestana.Geepy); await Foto(v, "31-geepy");
        isla.Abrir(Pestana.Geeper);
        isla.PonerTrabajos([Tr("a", "Video final", "corriendo", 0.43), Tr("b", "Voz", "pendiente", 0, "Un proyecto con un nombre realmente muy largo para ver qué pasa"), Tr("c", "Clip", "fallido", 0, null)], ahora);
        await Foto(v, "13-geeper");
        isla.Abrir(Pestana.Enfoque); await Foto(v, "14-enfoque");
        isla.Reloj.Empezar(TimeSpan.FromMinutes(25), ahora.AddMinutes(-4)); isla.Tocar(); await Foto(v, "15-enfoque-corriendo");
        isla.Abrir(Pestana.Archivos); await Foto(v, "16-archivos-vacio");
        isla.Bandeja.Dejar(Enumerable.Range(1, 9).Select(i => $"/tmp/Fotos del viaje número {i}.jpg")); isla.Tocar(); await Foto(v, "17-archivos");
        isla.Abrir(Pestana.Copiados); await Foto(v, "18-copiados-vacio");
        foreach (var t in new[] { "https://geeper.vercel.app", "Hola,\n  te paso la dirección", new string('a', 400), "corto", "otro más" }) isla.Copiados.Sumar(t, ahora = ahora.AddSeconds(1));
        isla.Copiados.Fijar(isla.Copiados.Lista[3]); isla.Tocar(); await Foto(v, "19-copiados");
        isla.Abrir(Pestana.Ajustes); await Foto(v, "20-ajustes");
        isla.Abrir(Pestana.Calendario); await Foto(v, "21-calendario-vacio");
        var hora = DateTime.UtcNow;
        isla.PonerAjustes(new Ajustes { Calendarios = ["https://x/a.ics"] });
        isla.PonerEventos([new("Llamada con el equipo de producto y todo el mundo que se quiera sumar", hora.AddMinutes(8), hora.AddMinutes(40), false, "https://meet.google.com/abc"), new("Cumpleaños de Ana", hora.AddDays(1), hora.AddDays(2), true, null), new("Dentista", hora.AddDays(4), hora.AddDays(4).AddHours(1), false, null)], hora);
        await Foto(v, "22-calendario");
        isla.Abrir(Pestana.Avisos); await Foto(v, "23-avisos-permiso");
        isla.PonerAvisos([new("1", "WhatsApp", "Ana", "¿Vienes a la cena?\nTrae postre", hora, "x"), new("2", "Una app con nombre larguísimo", "Actualización lista", new string('b', 300), hora, null)], hora);
        await Foto(v, "24-avisos");
        isla.PonerBateria(new(0.82, false, TimeSpan.FromMinutes(252)), hora);
        isla.Abrir(Pestana.Equipo); await Foto(v, "25-equipo");
        isla.PonerDispositivos([new("a", "AirPods Pro de Ana", Clase.Audifonos, 0.76, "izq. 82 %, der. 76 %, estuche 54 %"), new("b", "Un teclado con un nombre realmente largo", Clase.Teclado, 0.15), new("c", "Xbox Wireless Controller", Clase.Control, null)], hora);
        await Foto(v, "27-dispositivos");
        isla.Abrir(Pestana.Atajos); await Foto(v, "28-atajos-sin");
        sistema.PonerAtajos(1, _ => { }); isla.Tocar(); await Foto(v, "29-atajos");
        isla.Abrir(Pestana.Geepy); await Foto(v, "32-geepy-atajo");
        isla.Abrir(Pestana.Mascota); await Foto(v, "26-mascotas");
        isla.PonerEventos([], hora);
        isla.Cerrar(); await Foto(v, "04-trabajo");
        isla.PonerTrabajos([Tr("c", "Clip", "fallido", 0, null)], DateTime.UtcNow); await Foto(v, "05-aviso");
        Assert.Equal((388, 68), (v.Width, v.Height));
        isla.Tic(DateTime.UtcNow.AddSeconds(9)); await Foto(v, "06-reloj");
        isla.PonerAjustes(new Ajustes { Mascota = Especie.Gato });
        isla.Pasear(true); await Foto(v, "08-paseo");
        Assert.Equal((210, 58), (v.Width, v.Height));
        isla.Pasear(false); isla.Reloj.Quitar(); isla.PonerMusica(null, ahora); isla.Bandeja.Vaciar(); isla.PonerTrabajos([], ahora); isla.Tocar(); await Foto(v, "09-mascota");
        Assert.Equal((179, 32), (v.Width, v.Height));
        isla.CambiarPrivado(); await Foto(v, "07-privado");
    });

    [Fact]
    public Task Con_muesca_la_cubre_y_lo_que_se_ve_mide_lo_mismo() => En(async (isla, sistema, v) =>
    {
        var centro = v.Position.X + v.Width / 2;
        sistema.LaMuesca = new(centro - 89.5, 179, 32);
        isla.Tocar(); await Foto(v, "40-muesca-reposo");
        // La isla es la muesca, ni un punto más, aunque empiece en medio punto.
        var pastilla = (Control)v.Content!;
        Assert.Equal((179, 32), (pastilla.Bounds.Width, pastilla.Bounds.Height));
        Assert.Equal(centro - 89.5, v.Position.X + pastilla.Bounds.X);
        Assert.Equal(0, v.Position.Y);
        isla.Abrir(); await Foto(v, "41-muesca-abierta");
        Assert.Equal((500, 32 + 214), (pastilla.Bounds.Width, pastilla.Bounds.Height));
        isla.Cerrar();
        // «Más espacio»: la misma cámara ocupa más puntos.
        sistema.LaMuesca = new(centro - 110, 220, 38);
        isla.Tocar(); await Foto(v, "42-muesca-ancha");
        Assert.Equal((220, 38), (pastilla.Bounds.Width, pastilla.Bounds.Height));
        sistema.LaMuesca = null;
        isla.Tocar(); await Foto(v, "43-sin-muesca");
        Assert.Equal((179, 32), (v.Width, v.Height));
    });

    [Fact]
    public Task El_puntero_la_abre_si_se_queda_y_la_cierra_al_salir() => En(async (isla, _, v) =>
    {
        v.MouseMove(new(50, 1)); await Pasar(0.5);
        Assert.True(isla.Abierta);
        await Pasar(1);
        Assert.Equal((500, 214), (v.Width, v.Height));
        v.MouseMove(new(250, 100)); await Pasar(0.6);
        Assert.True(isla.Abierta);
        isla.Fijar();
        Assert.True(isla.Fijada);
        v.KeyPressQwerty(PhysicalKey.Escape, RawInputModifiers.None);
        await Pasar(1);
        Assert.False(isla.Abierta);
        Assert.Equal((179, 32), (v.Width, v.Height));
    });

    [Fact]
    public Task El_atajo_abre_espera_a_la_persona_y_cierra() => En(async (isla, _, v) =>
    {
        isla.Copiados.Sumar("hola", DateTime.UtcNow);
        v.Alternar(Pestana.Copiados); await Pasar(1);
        Assert.Equal((true, Pestana.Copiados), (isla.Abierta, isla.Pestana));
        Assert.Equal("Copiar otra vez: hola", Avalonia.Automation.AutomationProperties.GetName((Control)v.FocusManager!.GetFocusedElement()!));
        v.Alternar(Pestana.Enfoque); await Pasar(0.3);
        Assert.Equal((true, Pestana.Enfoque), (isla.Abierta, isla.Pestana));
        v.Alternar(Pestana.Enfoque); await Pasar(0.3);
        Assert.False(isla.Abierta);
        v.Alternar(null); await Pasar(0.3);
        Assert.True(isla.Abierta);
        v.Alternar(null);
        Assert.False(isla.Abierta);
    });

    [Fact]
    public Task Si_el_sistema_no_le_da_el_teclado_igual_se_cierra_sola() => En(async (isla, sistema, v) =>
    {
        sistema.Teclado = false;
        v.Abrir(conTeclado: true);
        await Pasar(3);
        Assert.True(isla.Abierta); // da tiempo a llegar
        await Pasar(4);
        Assert.False(isla.Abierta);
    });

    [Fact]
    public Task Los_controles_mandan_y_leer_no_manda() => En(async (isla, sistema, v) =>
    {
        var ahora = DateTime.UtcNow;
        isla.PonerVolumen(new(0.3, false), ahora);
        isla.PonerMusica(new("Spotify", "Una", "Ana", true, 42, 200, ahora), ahora);
        isla.Abrir(Pestana.Musica);
        isla.Fijar();
        await Pasar(0.8);
        isla.PonerVolumen(new(0.6, false), ahora);
        await Pasar(0.4);
        Assert.Empty(sistema.Pedidos);
        var volumen = v.GetVisualDescendants().OfType<Slider>().Last();
        Assert.Equal(0.6, volumen.Value);
        volumen.Value = 0.8;
        await Pasar(0.3);
        Assert.Equal(["volumen 0.8"], sistema.Pedidos.Select(p => p.Replace(',', '.')));
    });
}
