# The paints every ship shares, so the fleet reads as one family: light-to-mid greys (never white, and never so
# dark they vanish against space), a darker belly, drive metal, cockpit glass, drive glow and gun metal.
from shiplib import paint

GLASS = dict(rough=0.15, emit=(0.5, 0.58, 0.7), emit_strength=0.14)
LIT = dict(rough=0.2, emit=(1.0, 0.82, 0.55), emit_strength=0.5)  # passenger windows, lit from inside


def base(hull=(0.64, 0.64, 0.65), belly=(0.41, 0.41, 0.42), stripe=(0.15, 0.27, 0.55), scale=0.16):
    """hull, belly, stripe, metal, glass, drive, gun: indexes 0 to 6."""
    return [
        paint("hull", hull, panels=0.3, panel_scale=scale),
        paint("belly", belly, panels=0.3, panel_scale=scale),
        paint("stripe", stripe),
        paint("metal", (0.22, 0.22, 0.23), rough=0.55),
        paint("glass", (0.02, 0.03, 0.05), **GLASS),
        paint("drive", (0.6, 0.8, 1.0), emit=(0.55, 0.75, 1.0), emit_strength=3.0),
        paint("gun", (0.12, 0.12, 0.13), rough=0.5),
    ]


def industrial():
    """The miners' paints, after base()'s seven: grimy ochre, rust, hazard black, and a mismatched replacement panel."""
    return [
        paint("ochre", (0.6, 0.47, 0.16), rough=0.85, panels=0.45, panel_scale=0.22),
        paint("rust", (0.42, 0.24, 0.14), rough=0.9, panels=0.4, panel_scale=0.3),
        paint("hazard", (0.08, 0.08, 0.08), rough=0.8),
        paint("patch", (0.5, 0.52, 0.47), rough=0.8, panels=0.2),
    ]
