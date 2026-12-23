# The SPI bus

`strata trace` writes a reading through a simulated SPI flash in mode zero and records the pins. The driver in `strata/spi/bus.blood` runs the same journal code as a direct write. The ring image is not changed.

```sh
strata trace examples/full.img 7 65535 4012 --cut 79 -o cut.bin
strata trace examples/full.img 7 65535 4012 --cut 79 --vcd -o cut.vcd
strata verify examples/full.img cut.bin -o after.img
strata map after.img
```

Open the VCD file in GTKWave or PulseView. Without `-o`, the samples go to standard output. `verify` follows the samples from the image they started from, compares every answer of the flash and names the first sample that cannot follow.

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
