# Use the library

The package `strata` holds the journal, the volume, the logger and the simulated chips. It does no input or output.

## From Blood

```sh
blood pkg add https://github.com/OneNoted/blood-strata --branch main --path strata --name strata
```

```blood
namespace logger

const FIRST: strata.Reading = strata.Reading { sensor: 3, tick: 100, value: 3870 }
const SECOND: strata.Reading = strata.Reading { sensor: 3, tick: 110, value: 3850 }

fn survivors() -> Vec<strata.Record> fails { strata.RingError, strata.FlashError } {
    let chip = strata.Chip.new(strata.TINY)
    let ring = strata.Ring.open(mut chip)?
    let _ = ring.append(mut chip, FIRST)?

    chip.power = .Some(15)
    let _ = try ring.append(mut chip, SECOND)
    chip.power = .None

    let found: Vec<strata.Record> = []
    let again = strata.Ring.open(mut chip)?
    again.each(mut chip) { _, record => found.push(record) }?
    found
}

test "a reading cut one byte before its commit is gone, the one before it is not" {
    let found = survivors()?
    assert found.len() == 1 && found[0].reading == FIRST
}
```

`Ring.open` finds the newest reading, `append` writes one and `each` visits all of them, oldest first. An append allocates nothing.

`append` waits until the flash is done. A main loop that has other work starts a write and polls it. Each call to `poll` asks the chip once and returns:

```blood
fn log<F: strata.Nor>(mut ring: strata.Ring, mut flash: F, reading: strata.Reading) -> u64 fails { strata.FlashError } {
    let write = ring.start(mut flash, reading)?
    let turns: u64 = 0
    while !ring.poll(mut flash, mut write)? { turns += 1 }
    turns
}
```

### Your own flash

The ring and the volume accept anything that implements `Nor`:

```blood
pub trait Nor {
    fn geometry(flash: Self) -> Geometry;
    fn read(mut flash: Self, at: u64, mut into: [u8]) fails { FlashError };
    fn start_program(mut flash: Self, at: u64, data: [u8]) fails { FlashError };
    fn start_erase(mut flash: Self, sector: u64) fails { FlashError };
    fn busy(mut flash: Self) -> bool fails { FlashError };
}
```

`start_program` and `start_erase` return at once, and `busy` says when the chip is done. A program stays within one page and is never asked to turn a zero into a one. [chip.blood](../strata/flash/chip.blood) is the plain simulated chip. [bus.blood](../strata/spi/bus.blood) does the same work with SPI commands and is the better start for a driver.

A ring needs at least two sectors, pages of whole 16 byte slots and at most 32767 slots.

## From JavaScript

`mise run build` writes `build/strata.wasm`, about 58 kB, without imports.

```js
import { readFileSync } from "node:fs";

const { instance } = await WebAssembly.instantiate(readFileSync("build/strata.wasm"), {});
const strata = instance.exports;
strata.__wasm_call_ctors();

const image = strata.blood_alloc(256, 16) >>> 0;
const json = strata.blood_alloc(4096, 16) >>> 0;
const bytes = (at, length) => new Uint8Array(strata.memory.buffer, at, length);
bytes(image, 256).fill(0xff);

console.log(strata.strata_append(image, 256, 3, 100, 3870, 0xffffffff));
console.log(strata.strata_append(image, 256, 3, 110, 3850, 15));

const length = strata.strata_describe(image, 256, json, 4096);
const { slots, next } = JSON.parse(new TextDecoder().decode(bytes(json, length)));
console.log(slots[0], slots[1], next);
```

It prints 0 for the saved reading, 1 for the power cut, and then the two slots and the plan for the next write.

An image has 256 bytes or 2 to 127 sectors of 4096. `cut` is the number of bytes until the power goes, 0xffffffff for never.

| Export | Result |
| --- | --- |
| `strata_append(image, length, sensor, tick, value, cut)` | 0 committed, 1 power cut, 2 bad arguments, 3 not a ring, 4 flash failed. Changes the image |
| `strata_trace(image, length, samples, capacity, sensor, tick, value, cut)` | Number of [pin samples](spi.md#samples), 0 if nothing was done. Changes the image |
| `strata_describe(image, length, json, capacity)` | Length of a JSON text with every slot, the next write and what is wrong, written if it fits |
