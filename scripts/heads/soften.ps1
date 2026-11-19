param([string]$In, [string]$Out, [int]$Small = 256, [int]$Size = 1024)
# A painted look: the image taken down to Small pixels (losing the fur's fine detail, keeping its colours and
# markings), then smoothly back up to Size, a touch more saturated. Saved as JPEG.
Add-Type -AssemblyName System.Drawing
$src = [System.Drawing.Image]::FromFile($In)
$sm = New-Object System.Drawing.Bitmap $Small, $Small
$g = [System.Drawing.Graphics]::FromImage($sm)
$g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
$g.DrawImage($src, 0, 0, $Small, $Small); $g.Dispose(); $src.Dispose()
$dst = New-Object System.Drawing.Bitmap $Size, $Size
$g = [System.Drawing.Graphics]::FromImage($dst)
$g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
$g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
# Saturation up a little (a colour matrix mixing each channel away from grey).
$k = 1.2; $lr = 0.3086; $lg = 0.6094; $lb = 0.0820
$m = New-Object System.Drawing.Imaging.ColorMatrix
$m.Matrix00 = (1 - $k) * $lr + $k; $m.Matrix01 = (1 - $k) * $lr; $m.Matrix02 = (1 - $k) * $lr
$m.Matrix10 = (1 - $k) * $lg; $m.Matrix11 = (1 - $k) * $lg + $k; $m.Matrix12 = (1 - $k) * $lg
$m.Matrix20 = (1 - $k) * $lb; $m.Matrix21 = (1 - $k) * $lb; $m.Matrix22 = (1 - $k) * $lb + $k
$m.Matrix33 = 1; $m.Matrix44 = 1
$ia = New-Object System.Drawing.Imaging.ImageAttributes
$ia.SetColorMatrix($m)
$ia.SetWrapMode([System.Drawing.Drawing2D.WrapMode]::TileFlipXY)
$g.DrawImage($sm, (New-Object System.Drawing.Rectangle 0, 0, $Size, $Size), 0, 0, $Small, $Small, [System.Drawing.GraphicsUnit]::Pixel, $ia)
$g.Dispose(); $sm.Dispose()
$codec = [System.Drawing.Imaging.ImageCodecInfo]::GetImageEncoders() | Where-Object { $_.MimeType -eq "image/jpeg" }
$p = New-Object System.Drawing.Imaging.EncoderParameters 1
$p.Param[0] = New-Object System.Drawing.Imaging.EncoderParameter ([System.Drawing.Imaging.Encoder]::Quality), 88L
$dst.Save($Out, $codec, $p)
$dst.Dispose()
