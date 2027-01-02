/** The mark of ruins on the maps and in the panels (shared/ruins.ts RUIN_MARK), with a line through it once they are empty (the user's, 1 January 2027: gold and dull were too alike at that size). */
import { RUIN_MARK } from "../shared/ruins";

/** And of a job to be done on foot. */
export const JOB_MARK = { glyph: "▣", ink: RUIN_MARK.ink } as const;

const LINE = "#fff3d6";
const ink = (got: boolean): string => (got ? RUIN_MARK.spent : RUIN_MARK.ink);

/** The line, corner to corner of the mark as it was just written at x, y in the context's own font and alignment; edged in black where the ground may be as pale as it is. */
export function strikeMark(c: CanvasRenderingContext2D, x: number, y: number, edged = false): void {
  const m = c.measureText(RUIN_MARK.glyph), high = m.actualBoundingBoxAscent + m.actualBoundingBoxDescent, out = high * 0.1;
  c.save(); c.lineCap = "round"; c.setLineDash([]);
  c.beginPath(); c.moveTo(x - m.actualBoundingBoxLeft - out, y + m.actualBoundingBoxDescent + out); c.lineTo(x + m.actualBoundingBoxRight + out, y - m.actualBoundingBoxAscent - out);
  const wide = Math.max(1.2, high * 0.1);
  if (edged) { c.strokeStyle = "rgba(0,0,0,0.8)"; c.lineWidth = wide * 2; c.stroke(); }
  c.strokeStyle = LINE; c.lineWidth = wide; c.stroke();
  c.restore();
}
/** The mark on a map. */
export function drawRuin(c: CanvasRenderingContext2D, x: number, y: number, got: boolean): void {
  c.fillStyle = ink(got); c.fillText(RUIN_MARK.glyph, x, y);
  if (got) strikeMark(c, x, y);
}
/** The mark as a picture, for the panels and the key. */
export const ruinSvg = (got: boolean, wide = 16): string => `<svg width="${wide}" height="16" viewBox="0 0 ${wide} 16" style="vertical-align:-3px" aria-hidden="true"><text x="${wide / 2}" y="13" font-size="13" font-weight="700" text-anchor="middle" fill="${ink(got)}">${RUIN_MARK.glyph}</text>${got ? `<path d="M${wide / 2 - 6} 14.5L${wide / 2 + 6} 2" stroke="${LINE}" stroke-width="1.2" stroke-linecap="round"/>` : ""}</svg>`;
