/** Measures the bridge's ambient shadowing off the main thread (aovolume.ts, aorays.ts): a second or two of arithmetic. */
import { openCells } from "./aorays";

const scope = self as unknown as {
  onmessage: ((e: MessageEvent<{ cells: ArrayBuffer; w: number; h: number; d: number }>) => void) | null;
  postMessage(message: { open: ArrayBuffer }, transfer: Transferable[]): void;
};
scope.onmessage = (e) => {
  const open = openCells(new Uint8Array(e.data.cells), e.data.w, e.data.h, e.data.d);
  scope.postMessage({ open: open.buffer }, [open.buffer]);
};
