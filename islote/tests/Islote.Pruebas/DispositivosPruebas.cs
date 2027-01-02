using Islote.Nucleo;
using Islote.Plataforma;
using Xunit;

namespace Islote.Pruebas;

public class DispositivosPruebas
{
    static readonly DateTime T = new(2026, 12, 28, 10, 0, 0, DateTimeKind.Utc);

    [Theory]
    [InlineData("WH-1000XM4", "110b", Clase.Audifonos)]
    [InlineData("JBL Flip 6", "110b", Clase.Parlante)]
    [InlineData("AirPods Pro de Ana", "", Clase.Audifonos)]
    [InlineData("MX Keys", "1812", Clase.Teclado)]
    [InlineData("MX Master 3 Mouse", "1812", Clase.Raton)]
    [InlineData("Xbox Wireless Controller", "1812", Clase.Control)]
    [InlineData("Termómetro", "180f", Clase.Otro)]
    public void Reconoce_que_es(string nombre, string servicio, Clase clase) => Assert.Equal(clase, Dispositivo.QueEs(nombre, [servicio]));

    [Fact]
    public void Linux_lista_lo_conectado_con_su_bateria()
    {
        static string D(string nombre, string si, string mas = "") => """{"org.bluez.Device1":{"Alias":{"type":"s","data":"NOMBRE"},"Connected":{"type":"b","data":SI},"UUIDs":{"type":"as","data":["0000110b-0000-1000-8000-00805f9b34fb"]}}MAS}""".Replace("NOMBRE", nombre).Replace("SI", si).Replace("MAS", mas);
        var json = """{"type":"a{oa{sa{sv}}}","data":[{"/org/bluez":{"org.bluez.AgentManager1":{}},"/a":""" + D("Sony", "true", ""","org.bluez.Battery1":{"Percentage":{"type":"y","data":70}}""") + ""","/b":""" + D("Lejos", "false") + ""","/c":""" + D("Mudo", "true") + "}]}";
        Assert.Equal([new("/a", "Sony", Clase.Audifonos, 0.7), new("/c", "Mudo", Clase.Audifonos, null)], Linux.DeBluez(json));
    }

    [Fact]
    public void Mac_lee_cada_audifono_y_el_estuche()
    {
        const string json = """{"SPBluetoothDataType":[{"device_connected":[{"AirPods Pro de Ana":{"device_address":"AA","device_batteryLevelCase":"54%","device_batteryLevelLeft":"82%","device_batteryLevelRight":"76%","device_minorType":"Headphones"}},{"Magic Mouse":{"device_address":"BB","device_batteryLevelMain":"40%","device_minorType":"Mouse"}}],"device_not_connected":[{"Otro":{"device_address":"CC"}}]}]}""";
        Assert.Equal([new("AA", "AirPods Pro de Ana", Clase.Audifonos, 0.76, "izq. 82 %, der. 76 %, estuche 54 %"), new("BB", "Magic Mouse", Clase.Raton, 0.4)], Mac.DePerfil(json));
        Assert.Empty(Mac.DePerfil("""{"SPBluetoothDataType":[{"controller_properties":{}}]}"""));
    }

    [Fact]
    public void Avisa_al_conectarse_y_cuando_queda_poca_no_al_abrir()
    {
        var isla = new Isla();
        Dispositivo D(double? n) => new("a", "Sony", Clase.Audifonos, n);
        isla.PonerDispositivos([D(0.5)], T);
        Assert.Null(isla.Aviso);
        isla.PonerDispositivos([D(0.2)], T);
        Assert.Equal(("Queda poca batería", "Sony: 20 %", true), (isla.Aviso!.Titulo, isla.Aviso.Detalle, isla.Aviso.Error));
        isla.Callar();
        isla.PonerDispositivos([D(0.19)], T);
        Assert.Null(isla.Aviso);
        isla.PonerDispositivos([], T);
        Assert.Null(isla.Aviso);
        isla.PonerDispositivos([D(0.9)], T);
        Assert.Equal(("Sony", "Conectado · 90 % de batería"), (isla.Aviso!.Titulo, isla.Aviso.Detalle));
    }

    [Fact]
    public void Si_otra_app_usa_el_atajo_se_prueba_con_mayus()
    {
        var s = new SistemaFalso { Ocupados = [(' ', false), ('G', false), ('G', true)] };
        s.PonerAtajos(1, _ => { });
        Assert.Equal(Atajos.Escrito(' ', true, OperatingSystem.IsMacOS()), s.AtajosPuestos[Atajo.Mostrar]);
        Assert.Equal(Atajos.Escrito('V', false, OperatingSystem.IsMacOS()), s.AtajosPuestos[Atajo.Copiados]);
        Assert.False(s.AtajosPuestos.ContainsKey(Atajo.Geeper));
        s.QuitarAtajos();
        Assert.Empty(s.AtajosPuestos);
        Assert.Equal("Ctrl + Alt + Mayús + Espacio", Atajos.Escrito(' ', true, mac: false));
        Assert.Equal("⌃⌥P", Atajos.Escrito('P', false, mac: true));
    }

    [Fact]
    public void Cada_atajo_tiene_su_tecla_en_Mac() =>
        Assert.Equal(Atajos.Todos.Length, Atajos.Todos.Select(a => Mac.Codigo(a.Tecla)).Distinct().Count());
}
