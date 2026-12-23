# SPI bench

`strata trace` writes a reading through a simulated SPI flash in mode zero and records the pins. The driver in `strata/spi/bus.blood` runs the same journal code as a direct write. The ring image is not changed.

```sh
strata trace examples/full.img 7 65535 4012 --cut 79 -o cut.bin
strata trace examples/full.img 7 65535 4012 --cut 79 --vcd -o cut.vcd
strata verify examples/full.img cut.bin -o after.img
strata map after.img
```

Open the VCD file in GTKWave or PulseView. `verify` follows the samples from the image they started from, compares every answer of the flash and names the first sample that cannot follow.

## Samples

One byte is one state of the pins. The waveform gives each five nanoseconds, for display only.

| Bit | Signal | Meaning |
| --- | --- | --- |
| 0 | cs_n | Low selects the flash |
| 1 | sclk | Low when idle, data is sampled on the rising edge |
| 2 | mosi | To the flash, most significant bit first |
| 3 | miso | From the flash, high when idle |
| 4 | progress | The flash moved one byte of a program or erase |
| 5 | reset | Power was lost |

## Commands of the flash

Addresses have three bytes, most significant first.

| Opcode | Payload | Behavior |
| --- | --- | --- |
| 0x06 | None | Enable writes |
| 0x04 | None | Disable writes |
| 0x05 | Dummy bytes | Read the status: bit 0 busy, bit 1 writes enabled |
| 0x03 | Address and dummy bytes | Read |
| 0x02 | Address and data | Program within one page |
| 0x20 | Sector address | Erase one sector |

A busy flash answers only status reads. A program or erase uses up the write enable when the flash is deselected.

## WebAssembly

`mise run build` writes `build/strata.wasm`. Every buffer is a pointer and a length in module memory, from `blood_alloc(size, 16)`. An image has 256 bytes or 2 to 127 sectors of 4096. A `cut` of 0xffffffff never cuts.

| Export | Result |
| --- | --- |
| `strata_append(image, length, sensor, tick, value, cut)` | 0 committed, 1 power cut, 2 bad arguments, 3 not a ring, 4 flash failed. Changes the image |
| `strata_trace(image, length, samples, capacity, sensor, tick, value, cut)` | Number of samples, 0 if nothing was done. Changes the image |
| `strata_describe(image, length, json, capacity)` | Length of a JSON text with every slot, the next write and what is wrong, written if it fits |
