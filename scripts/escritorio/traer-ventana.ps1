# Trae al frente la ventana de Geeper en vivo (Edge la reabre minimizada si así se cerró).
# Sale con 0 si encontró una ventana y 1 si no hay ninguna.
Add-Type @"
using System; using System.Text; using System.Runtime.InteropServices;
public class GeeperVentana {
  public delegate bool CB(IntPtr h, IntPtr p);
  [DllImport("user32.dll")] static extern bool EnumWindows(CB cb, IntPtr p);
  [DllImport("user32.dll")] static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] static extern bool IsIconic(IntPtr h);
  [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr h, int c);
  [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr h);
  public static int Traer() {
    IntPtr hallada = IntPtr.Zero;
    EnumWindows((h, p) => {
      var s = new StringBuilder(300); GetWindowText(h, s, 300);
      if (IsWindowVisible(h) && s.ToString().EndsWith("Geeper")) { hallada = h; return false; }
      return true;
    }, IntPtr.Zero);
    if (hallada == IntPtr.Zero) return 1;
    if (IsIconic(hallada)) ShowWindow(hallada, 9);
    SetForegroundWindow(hallada);
    return 0;
  }
}
"@
exit [GeeperVentana]::Traer()
