param([string]$In, [string]$Out, [double]$Dark = 0.22, [double]$Light = 0.48, [double]$Specks = 0.035, [int]$Seed = 7)
# Fur recoloured mid to dark grey with white specks (the Vargr): each pixel's brightness kept as shading within
# Dark..Light, white specks of one to three pixels scattered over it. Strongly coloured pixels (the eyes) are left.
Add-Type -AssemblyName System.Drawing
Add-Type -ReferencedAssemblies System.Drawing -TypeDefinition @"
using System; using System.Drawing; using System.Drawing.Imaging; using System.Runtime.InteropServices;
public static class Fur {
  public static void Recolour(string inPath, string outPath, double dark, double light, double specks, int seed) {
    var src = new Bitmap(inPath);
    var bmp = new Bitmap(src.Width, src.Height, PixelFormat.Format24bppRgb);
    using (var g = Graphics.FromImage(bmp)) g.DrawImage(src, 0, 0, src.Width, src.Height);
    src.Dispose();
    var r = new Rectangle(0, 0, bmp.Width, bmp.Height);
    var d = bmp.LockBits(r, ImageLockMode.ReadWrite, PixelFormat.Format24bppRgb);
    int n = d.Stride * d.Height; var px = new byte[n]; Marshal.Copy(d.Scan0, px, 0, n);
    var keep = new double[bmp.Width * bmp.Height];
    for (int y = 0; y < d.Height; y++) for (int x = 0; x < d.Width; x++) {
      int i = y * d.Stride + x * 3; double b = px[i] / 255.0, gg = px[i + 1] / 255.0, rr = px[i + 2] / 255.0;
      double mx = Math.Max(rr, Math.Max(gg, b)), mn = Math.Min(rr, Math.Min(gg, b)), sat = mx > 0.05 ? (mx - mn) / mx : 0;
      double lum = 0.299 * rr + 0.587 * gg + 0.114 * b;
      // Keep the strongly coloured (the amber eyes), fading in between.
      double k = Math.Max(0, Math.Min(1, (sat - 0.35) / 0.2)); k = k * k * (3 - 2 * k);
      keep[y * d.Width + x] = k;
      double grey = dark + (light - dark) * lum;
      double v = grey * (1 - k);
      px[i] = (byte)Math.Round(255 * (v + b * k)); px[i + 1] = (byte)Math.Round(255 * (v + gg * k)); px[i + 2] = (byte)Math.Round(255 * (v + rr * k));
    }
    // White specks: small soft dots, never on what was kept.
    var rnd = new Random(seed); int count = (int)(specks * d.Width * d.Height / 4);
    for (int s = 0; s < count; s++) {
      int cx = rnd.Next(d.Width), cy = rnd.Next(d.Height); double rad = 0.8 + rnd.NextDouble() * 1.2, a = 0.55 + rnd.NextDouble() * 0.4;
      for (int dy = -2; dy <= 2; dy++) for (int dx = -2; dx <= 2; dx++) {
        int x = cx + dx, y = cy + dy; if (x < 0 || y < 0 || x >= d.Width || y >= d.Height) continue;
        double f = Math.Max(0, 1 - Math.Sqrt(dx * dx + dy * dy) / rad) * a * (1 - keep[y * d.Width + x]); if (f <= 0) continue;
        int i = y * d.Stride + x * 3; for (int c = 0; c < 3; c++) px[i + c] = (byte)Math.Round(px[i + c] + (235 - px[i + c]) * f);
      }
    }
    Marshal.Copy(px, 0, d.Scan0, n); bmp.UnlockBits(d);
    var codec = Array.Find(ImageCodecInfo.GetImageEncoders(), e => e.MimeType == "image/jpeg");
    var p = new EncoderParameters(1); p.Param[0] = new EncoderParameter(Encoder.Quality, 90L);
    bmp.Save(outPath, codec, p); bmp.Dispose();
  }
}
"@
[Fur]::Recolour($In, $Out, $Dark, $Light, $Specks, $Seed)
