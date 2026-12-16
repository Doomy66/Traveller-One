/**
 * Sensors' Observation port tab.
 */
import { S } from "./session";
import { current, content } from "./shell";
import { V } from "./view";
import type { Universe } from "../shared/universe";

/**
 * The observation port (bridge/port.ts): its own small scene of what is outside, built when the tab is opened. Kept
 * over a redraw of the station (its canvas put back in the new view), thrown away when the tab or the station is left.
 */
let portUi: import("../bridge/port").PortView | null = null, portLoading: Promise<void> | null = null;

function dropPort(): void {
  portUi?.dispose();
  portUi = null;
}

/** The port's view in the plot's place while its tab is open, gone when another is; built the first time (Babylon loaded only then). */
export function showPort(view: HTMLElement, u: Universe): void {
  // Left while it was still opening: its note goes too.
  if (V.sensorsSheet !== "port") { dropPort(); view.querySelector(".port-wait")?.remove(); }
  else if (portUi) view.append(portUi.el);
  else if (!portLoading) {
    const wait = document.createElement("p");
    wait.className = "note port-wait";
    wait.textContent = "Opening the shutters…";
    view.append(wait);
    portLoading = import("../bridge/port").then((m) => m.mountPort(u, () => S.game!)).then((p) => {
      portLoading = null;
      // Left before it was ready: not wanted now.
      if (V.sensorsSheet !== "port" || current !== "sensors" || S.game?.ship.combat) { p.dispose(); content.querySelector(".port-wait")?.remove(); return; }
      portUi = p;
      const at = content.querySelector(".weapons-plot");
      content.querySelector(".port-wait")?.remove();
      at?.append(p.el);
    }, (err) => { portLoading = null; console.error("[port]", err); wait.textContent = "The observation port could not be shown."; });
  }
}

/** Redrawn in place, the port's canvas is back in the new view by now; otherwise the station was left. */
export function leavePort(): void {
  queueMicrotask(() => { if (portUi && !portUi.el.isConnected) dropPort(); });
}
