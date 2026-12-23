import { SECTOR, SLOT, blank, saved } from "./ring.js";
import { EVERY_CELL, byteColumn, programmed } from "./bits.js";

const ERASE_BYTE = 28;
const DATA_BYTE = 95;
const BEFORE_COMMIT = 450;
const REST = 800;
const SCAN_SLOT = 45;
const READ_THE_VERDICT = 2600;
const STILL_CUTS = [9, 15, 4, 12, 1, 14];
const ALREADY_SAVED = 12;
const FILM = { on: "#f5bcc9", off: "#000000" };

const element = (id) => document.getElementById(id);
const still = matchMedia("(prefers-reduced-motion: reduce)");

const measure = (count) => ({
  sensor: 3,
  tick: (count * 10) % 65536,
  value: Math.round(1930 + 260 * Math.sin(count / 7) + 45 * Math.sin(count * 2.3)),
});

const degrees = ({ value }) => `${(value / 100).toFixed(1)} °C`;
const plural = (count, noun) => `${count} ${noun}${count === 1 ? "" : "s"}`;
const alike = (one, other) => one.serial === other.serial && one.value === other.value && one.tick === other.tick;

class Pace {
  #task;
  #timer;
  #awake = true;

  after(delay, run) {
    this.cancel();
    this.#task = { delay, run };
    if (this.#awake) this.#arm();
  }

  cancel() {
    clearTimeout(this.#timer);
    this.#task = undefined;
  }

  set awake(awake) {
    if (awake === this.#awake) return;
    this.#awake = awake;
    clearTimeout(this.#timer);
    if (awake && this.#task) this.#arm();
  }

  #arm() {
    const { delay, run } = this.#task;
    this.#timer = setTimeout(() => {
      this.#task = undefined;
      run();
    }, delay);
  }
}

class SlotView {
  constructor(list) {
    this.item = document.createElement("li");
    this.item.innerHTML = `<svg viewBox="0 0 16.5 8" preserveAspectRatio="none" aria-hidden="true"><path class="cells" d="${EVERY_CELL}"/><path class="bits"/><path class="beam"/></svg><span class="label"></span>`;
    [this.bits, this.beam] = this.item.querySelectorAll(".bits, .beam");
    this.label = this.item.querySelector(".label");
    list.append(this.item);
  }

  draw(bytes, state, beam) {
    this.item.dataset.state = state;
    this.bits.setAttribute("d", programmed(bytes));
    this.beam.setAttribute("d", beam === undefined ? "" : byteColumn(beam));
  }

  name(slot, busy) {
    if (slot.state === "committed") this.label.innerHTML = `<b>#${slot.serial}</b>${degrees(slot)}`;
    else if (slot.state === "erased") this.label.textContent = "";
    else if (slot.state === "uncommitted") this.label.textContent = busy ? "writing" : "cut off";
    else this.label.textContent = busy ? "erasing" : "half erased";
  }

  unread() {
    this.label.textContent = "";
  }
}

export class Bench {
  #ring;
  #pace = new Pace();
  #slots = [];
  #image = blank();
  #count = 0;
  #promised = [];
  #write;
  #on = true;
  #writing = false;
  #cuts = 0;
  #lost = 0;
  #holding = false;

  constructor(ring) {
    this.#ring = ring;
    const list = element("flash");
    for (let i = 0; i < 16; i++) this.#slots.push(new SlotView(list));
    while (this.#count < ALREADY_SAVED) {
      this.#image = ring.write(this.#image, measure(this.#count)).image;
      this.#count++;
    }
    this.#promised = saved(ring.read(this.#image));
  }

  start() {
    const plug = element("plug");
    plug.disabled = false;
    plug.addEventListener("click", () => (this.#on ? this.#pull() : this.#restore()));
    plug.addEventListener("transitionrun", () => this.#followPlug());
    new ResizeObserver(() => this.#drawCord()).observe(element("bench"));
    document.fonts.ready.then(() => this.#drawCord());
    this.#watchVisibility();
    this.#draw();
    this.#begin();
  }

  #watchVisibility() {
    let near = true;
    const update = () => (this.#pace.awake = near && !document.hidden);
    new IntersectionObserver(([entry]) => {
      near = entry.isIntersecting;
      update();
    }).observe(element("bench"));
    document.addEventListener("visibilitychange", update);
  }

  #begin() {
    const reading = measure(this.#count);
    const plan = this.#ring.read(this.#image).next;
    const erase = plan.erases ? SECTOR : 0;
    this.#write = { reading, plan, erase, done: 0, frames: this.#ring.everyCut(this.#image, reading) };
    this.#writing = true;
    if (still.matches) {
      this.#stepWithoutMotion();
      return;
    }
    this.#pace.after(erase ? ERASE_BYTE : DATA_BYTE, () => this.#advance());
  }

  #stepWithoutMotion() {
    const { erase, plan } = this.#write;
    this.#holding = !this.#holding;
    if (this.#holding) {
      this.#jump(erase + STILL_CUTS[this.#cuts % STILL_CUTS.length]);
      return;
    }
    this.#jump(plan.bytes);
    this.#confirm();
    this.#pace.after(REST, () => this.#begin());
  }

  #jump(done) {
    this.#write.done = done;
    this.#image = this.#write.frames[done];
    this.#draw();
  }

  #advance() {
    const write = this.#write;
    this.#jump(write.done + 1);
    if (write.done === write.plan.bytes) {
      this.#confirm();
      this.#pace.after(REST, () => this.#begin());
    } else if (write.done < write.erase) {
      this.#pace.after(ERASE_BYTE, () => this.#advance());
    } else {
      const last = write.done === write.plan.bytes - 1;
      this.#pace.after(last ? BEFORE_COMMIT : DATA_BYTE, () => this.#advance());
    }
  }

  #confirm() {
    const { plan, erase, reading } = this.#write;
    if (erase) this.#promised = this.#promised.filter((old) => !this.#inErasedSector(old));
    this.#promised.push({ at: plan.at, serial: plan.serial, ...reading });
    this.#count++;
    this.#write = undefined;
    this.#say("now", `#${plan.serial} is saved`);
  }

  #inErasedSector({ at }) {
    const write = this.#write;
    return Boolean(write?.erase) && at >= write.plan.at && at < write.plan.at + SECTOR;
  }

  #pull() {
    this.#pace.cancel();
    this.#on = false;
    this.#writing = false;
    this.#light();
    this.#cuts++;
    this.#draw();
    for (const slot of this.#slots) slot.unread();
    this.#say("now", "No power");
    this.#say("verdict", `${this.#lastAct()} What still glows is charge that stays in the flash.`.trim());
  }

  #lastAct() {
    const write = this.#write;
    if (!write) return "";
    if (write.done < write.erase) return `${write.done} of 64 bytes of the oldest sector were erased.`;
    const bytes = write.done - write.erase;
    return bytes ? `#${write.plan.serial} got ${bytes} of its 16 bytes.` : `#${write.plan.serial} had not reached the flash yet.`;
  }

  #restore() {
    this.#on = true;
    this.#light();
    this.#say("now", "Reading the flash");
    this.#say("verdict", "");
    this.#scan(0, this.#ring.read(this.#image));
  }

  #scan(at, view) {
    if (still.matches) while (at < this.#slots.length) this.#slots[at].name(view.slots[at++], false);
    if (at === this.#slots.length) {
      this.#judge(saved(view));
      return;
    }
    this.#slots[at].name(view.slots[at], false);
    this.#pace.after(SCAN_SLOT, () => this.#scan(at + 1, view));
  }

  #judge(found) {
    const missing = this.#promised.filter((old) => !found.some((back) => alike(old, back)));
    const lost = missing.filter((old) => !this.#inErasedSector(old));
    this.#lost += lost.length;
    this.#say("now", "Power is back");
    this.#say("verdict", `${this.#story()} ${this.#outcome(found, lost)}`);
    this.#say("tally", `Power cuts so far: ${this.#cuts}. Saved readings lost: ${this.#lost}.`);
    this.#promised = found;
    this.#count++;
    this.#write = undefined;
    this.#pace.after(READ_THE_VERDICT, () => this.#begin());
  }

  #story() {
    const write = this.#write;
    if (!write) return "Nothing was being written at that moment.";
    if (write.done < write.erase) return "The oldest sector was being erased to make room, so its readings were on their way out.";
    const bytes = write.done - write.erase;
    if (bytes === 0) return `#${write.plan.serial} had not reached the flash yet.`;
    return `#${write.plan.serial} stopped after ${bytes} of its 16 bytes. Without its commit byte it does not count, so Strata skips that slot.`;
  }

  #outcome(found, lost) {
    if (lost.length) return `${plural(lost.length, "saved reading")} did not come back.`;
    const kept = found.filter((back) => !this.#inErasedSector(back)).length;
    const erasing = this.#write && this.#write.done < this.#write.erase;
    return erasing ? `The other ${kept} are all back.` : `All ${kept} saved readings are back.`;
  }

  #draw() {
    const { slots } = this.#ring.read(this.#image);
    const write = this.#write;
    const beam = this.#writing && write?.done > 0 ? this.#beam(write) : undefined;
    slots.forEach((slot, i) => {
      const busy = beam?.slot === i;
      this.#slots[i].draw(this.#image.subarray(slot.at, slot.at + SLOT), slot.state, busy ? beam.column : undefined);
      this.#slots[i].name(slot, busy);
    });
    if (!write || !this.#writing) return;
    this.#say("now", write.done < write.erase
      ? `Erasing the oldest sector, byte ${write.done} of 64`
      : `Writing #${write.plan.serial}, byte ${write.done - write.erase} of 16`);
  }

  #beam({ done, erase, plan }) {
    const at = plan.at + (done <= erase ? done - 1 : done - erase - 1);
    return { slot: Math.floor(at / SLOT), column: at % SLOT };
  }

  #light() {
    document.documentElement.classList.toggle("off", !this.#on);
    document.querySelector('meta[name="theme-color"]').content = this.#on ? FILM.on : FILM.off;
    this.#say("plug-label", this.#on ? "Pull the plug" : "Plug it back in");
    this.#drawCord();
  }

  #say(id, text) {
    element(id).textContent = text;
  }

  #followPlug() {
    const until = performance.now() + 260;
    const follow = () => {
      this.#drawCord();
      if (performance.now() < until) requestAnimationFrame(follow);
    };
    follow();
  }

  #drawCord() {
    const origin = element("bench").getBoundingClientRect();
    const pin = element("supply").getBoundingClientRect();
    const plug = element("plug").getBoundingClientRect();
    const x = pin.left + pin.width / 2 - origin.left;
    const y = pin.bottom + 8 - origin.top;
    const beside = plug.left > pin.right;
    const end = (beside ? plug.left + 4 : plug.right - 4) - origin.left;
    const gutter = element("chip").getBoundingClientRect().right + 22 - origin.left;
    const height = plug.top + plug.height / 2 - origin.top;
    const curve = beside
      ? `${x} ${y + 62} ${gutter} ${y + 62} ${gutter} ${Math.max(y - 16, height + 20)}S${end - 26} ${height}`
      : `${x + 6} ${y + (height - y) * 0.75} ${end + 48} ${height + 4}`;
    element("cord").firstElementChild.setAttribute("d", `M${x} ${y}C${curve} ${end} ${height}`);
  }
}
