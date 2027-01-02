using Islote.Nucleo;
using Islote.Plataforma;
using Xunit;

namespace Islote.Pruebas;

public class PlataformaPruebas
{
    static readonly DateTime T = new(2026, 12, 28, 10, 0, 0, DateTimeKind.Utc);

    [Fact]
    public void Linux_entiende_la_respuesta_de_un_reproductor()
    {
        const string json = """{"type":"a{sv}","data":[{"PlaybackStatus":{"type":"s","data":"Playing"},"Position":{"type":"x","data":12000000},"Metadata":{"type":"a{sv}","data":{"mpris:trackid":{"type":"o","data":"/t/1"},"mpris:length":{"type":"x","data":200000000},"xesam:title":{"type":"s","data":"Café"},"xesam:artist":{"type":"as","data":["Ana","Luis"]}}}}]}""";
        var r = Linux.Interpretar("org.mpris.MediaPlayer2.firefox.instance_1", json, T)!.Value;
        Assert.Equal(new Musica("Firefox", "Café", "Ana, Luis", true, 12, 200, T), r.M);
        Assert.Equal((null, "/t/1"), (r.Portada, r.Pista));
        Assert.Null(Linux.Interpretar("org.mpris.MediaPlayer2.x", json.Replace("Playing", "Stopped"), T));
        Assert.Equal(["org.mpris.MediaPlayer2.vlc"], Linux.Reproductores("""[{"name":":1.2"},{"name":"org.mpris.MediaPlayer2.vlc"},{"name":"org.mpris.MediaPlayer2.playerctld"}]"""));
    }

    [Fact]
    public void Linux_entiende_el_volumen_de_los_dos_sistemas()
    {
        Assert.Equal(new Volumen(0.4, false), Linux.DeWpctl("Volume: 0.40\n"));
        Assert.Equal(new Volumen(0.4, true), Linux.DeWpctl("Volume: 0.40 [MUTED]\n"));
        Assert.Equal(new Volumen(0.55, false), Linux.DePactl("Volume: front-left: 36044 /  55% / -15.58 dB", "Mute: no\n"));
        Assert.True(Linux.DePactl("Volume: 55%", "Mute: yes\n")!.Mudo);
    }

    [Fact]
    public void Mac_mide_la_muesca_por_lo_que_queda_libre_a_los_lados()
    {
        Assert.Equal(new Muesca(645.5, 179, 32), Mac.DeLados(32, 645.5, 824.5));
        Assert.Null(Mac.DeLados(0, 0, 0)); // un monitor
    }

    [Fact]
    public void Mac_entiende_la_musica_y_el_volumen()
    {
        var r = Mac.Interpretar("Spotify\u001fCafé\u001fAna\u001fplaying\u001f12000\u001f200000\u001fhttps://x/y\n", T)!.Value;
        Assert.Equal(new Musica("Spotify", "Café", "Ana", true, 12, 200, T), r.M);
        Assert.Null(Mac.Interpretar("\n", T));
        Assert.Equal(new Volumen(0.4, false), Mac.DeVolumen("40 false\n"));
        Assert.Null(Mac.DeVolumen("missing value false"));
    }

    [Fact]
    public void La_posicion_avanza_solo_si_suena()
    {
        var m = new Musica("x", "y", "z", true, 10, 15, T);
        Assert.Equal(13, m.PosicionEn(T.AddSeconds(3)));
        Assert.Equal(15, m.PosicionEn(T.AddMinutes(3)));
        Assert.Equal(10, (m with { Sonando = false }).PosicionEn(T.AddSeconds(3)));
    }
}
