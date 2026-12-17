import { demo, type Inventory } from "./domain.ts";
// Only this top-level document can supply its authenticated snapshot. The
// public bridge lives in its own document and always uses the public fixture.
let snapshot: Inventory | undefined;
export function setSnapshot(data: Inventory) {
  snapshot = data;
}
export function pageInventory() {
  if (
    typeof window === "undefined" ||
    !/^\/private(?:\/|$)/.test(location.pathname)
  )
    return demo;
  if (window.top !== window || !snapshot)
    throw Error("Private snapshot unavailable");
  return snapshot;
}
