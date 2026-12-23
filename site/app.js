import { Ring } from "./ring.js";
import { Bench } from "./bench.js";
import { showEveryCut } from "./cuts.js";

try {
  const ring = await Ring.load("strata.wasm");
  new Bench(ring).start();
  showEveryCut(ring);
} catch (cause) {
  document.querySelector("#now").textContent = "The chip did not start.";
  document.querySelector("#verdict").textContent = `Reload the page to try again. The browser said: ${cause.message}`;
}
