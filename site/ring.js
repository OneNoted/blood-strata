export const NEVER = 0xffffffff;
export const SLOT = 16;
export const SECTOR = 64;
export const SIZE = 256;

const JSON_SPACE = 4096;
const COMMITTED = 0;
const POWER_CUT = 1;

export class Ring {
  #exports;
  #image;
  #json;

  static async load(url) {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`${url} answered ${response.status}`);
    const { instance } = await WebAssembly.instantiate(await response.arrayBuffer(), {});
    return new Ring(instance.exports);
  }

  constructor(exports) {
    exports.__wasm_call_ctors?.();
    this.#exports = exports;
    this.#image = exports.blood_alloc(SIZE, 16) >>> 0;
    this.#json = exports.blood_alloc(JSON_SPACE, 16) >>> 0;
  }

  #view(at, length) {
    return new Uint8Array(this.#exports.memory.buffer, at, length);
  }

  write(image, { sensor, tick, value }, cut = NEVER) {
    this.#view(this.#image, SIZE).set(image);
    const status = this.#exports.strata_append(this.#image, SIZE, sensor, tick, value, cut);
    if (status !== COMMITTED && status !== POWER_CUT) throw new Error(`strata_append returned ${status}`);
    return { committed: status === COMMITTED, image: this.#view(this.#image, SIZE).slice() };
  }

  read(image) {
    this.#view(this.#image, SIZE).set(image);
    const length = this.#exports.strata_describe(this.#image, SIZE, this.#json, JSON_SPACE);
    const view = JSON.parse(new TextDecoder().decode(this.#view(this.#json, length)));
    if (view.problem) throw new Error(view.problem);
    return view;
  }

  everyCut(image, reading) {
    const cost = this.read(image).next.bytes;
    return Array.from({ length: cost + 1 }, (_, cut) => this.write(image, reading, cut).image);
  }
}

export const blank = () => new Uint8Array(SIZE).fill(0xff);

export const saved = (view) => view.slots.filter((slot) => slot.state === "committed");
