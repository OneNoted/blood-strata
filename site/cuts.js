import { SECTOR, blank, saved } from "./ring.js";

const CUTS = 80;
const FULL = 16;

const measure = (count) => ({ sensor: 3, tick: count * 10, value: 3870 - count });

const bars = (kind, rows) => `<path class="${kind}" d="${rows.map(([column, row]) => `M${column} ${row + 0.12}h.8v.76h-.8z`).join("")}"/>`;

const range = (serials) => `#${serials[0]} to #${serials.at(-1)}`;

const describe = (cut, serials) => {
  if (cut === CUTS) return `Not cut at all: ${range(serials)} are saved.`;
  const start = `Power gone after ${cut} of 80 bytes: ${range(serials)} come back.`;
  if (cut < SECTOR) return `${start} The oldest sector was being erased to make room for #16.`;
  return `${start} #16 has ${cut - SECTOR} of its 16 bytes and does not count yet.`;
};

export const showEveryCut = (ring) => {
  let image = blank();
  for (let i = 0; i < FULL; i++) image = ring.write(image, measure(i)).image;
  const outcomes = ring.everyCut(image, measure(FULL)).map((after) => saved(ring.read(after)).map((slot) => slot.serial).sort((one, other) => one - other));

  const cells = { held: [], fresh: [], absent: [] };
  outcomes.forEach((serials, cut) => {
    for (let serial = 0; serial <= FULL; serial++) {
      const kind = !serials.includes(serial) ? "absent" : serial === FULL ? "fresh" : "held";
      cells[kind].push([cut, serial]);
    }
  });

  const plot = document.querySelector("#plot");
  plot.innerHTML = Object.entries(cells).map(([kind, rows]) => bars(kind, rows)).join("") + '<rect class="at" y="0" width="1" height="17"/>';
  const marker = plot.querySelector(".at");
  const slider = document.querySelector("#cut");
  const reading = document.querySelector("#reading");

  const show = () => {
    const cut = Number(slider.value);
    const text = describe(cut, outcomes[cut]);
    marker.setAttribute("x", cut - 0.1);
    slider.setAttribute("aria-valuetext", text);
    reading.textContent = text;
  };

  const point = (event) => {
    const { left, width } = plot.getBoundingClientRect();
    slider.value = Math.floor(((event.clientX - left) / width) * (CUTS + 1));
    show();
  };

  plot.addEventListener("pointerdown", (event) => {
    plot.setPointerCapture(event.pointerId);
    point(event);
  });
  plot.addEventListener("pointermove", (event) => {
    if (plot.hasPointerCapture(event.pointerId)) point(event);
  });
  slider.addEventListener("input", show);
  slider.disabled = false;
  show();
};
