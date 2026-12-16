/** The bridge window's own pieces of page (index.html). */
export const canvas = document.getElementById("view") as HTMLCanvasElement;
export const hud = document.getElementById("hud")!;
export const label = document.getElementById("label")!;
export const overlay = document.getElementById("overlay")!;
export const overlayFrame = document.getElementById("overlay-frame") as HTMLIFrameElement;
export const loading = document.getElementById("loading")!;
// Still powering up after 20 seconds: offer a way out.
setTimeout(() => {
  if (!loading.isConnected) return;
  const p = document.createElement("div");
  p.className = "loading-stuck";
  p.innerHTML = `This is taking a while. <button type="button">Reload</button> <span>(or press F5)</span>`;
  p.querySelector("button")!.addEventListener("click", () => location.reload());
  loading.append(p);
}, 20_000);
export const where = document.getElementById("where")!;
export const target = document.getElementById("target")!;
