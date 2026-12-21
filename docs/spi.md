# SPI bench

The driver in `src/firmware.blood` reads the entire telemetry partition, recovers the ring and sends commands through a mode-zero master. The peripheral in `src/spi.blood` talks to the same clocked device as the workload simulator. The driver accesses flash over pins. A separate bench clock advances the device by one byte between status probes.

## Inspect one interrupted rotation

```sh
ring=$(cat examples/full.hex)
mise run run -- trace "$ring" 7 65535 4012 79 > before-commit.bin
mise run run -- vcd "$ring" 7 65535 4012 79 > before-commit.vcd
after=$(mise run run -- verify "$ring" before-commit.bin)
mise run run -- map "$after"
```

Open the VCD in a waveform viewer. On an uninterrupted rotation the driver reads 256 bytes, erases 64 bytes, checks all 64, writes 15 bytes, checks all 15, commits one byte and finally checks the full page. Use budget 80 to see the last step. Status probes surround every transfer step. A power cut aborts the pending operation and drops the write latch. Reset appears on the final sample.

## Pin encoding

One byte represents a single sampled state. The VCD assigns five nanoseconds per sample for display. This timing defines the synthetic bench only. The first state is 9. CS is inactive and MISO is pulled high.

| Bit | Signal | Meaning |
| --- | --- | --- |
| 0 | cs_n | Low selects the device |
| 1 | sclk | Low when idle, rising edge samples data |
| 2 | mosi | Master output, most significant bit first |
| 3 | miso | Peripheral output, high when idle |
| 4 | progress | Advance one pending program or erase byte |
| 5 | reset | Abort the transaction and volatile device state |
| 6–7 | reserved | Always zero |

Select and deselect with SCLK low. MOSI must settle before the rising edge and remain stable during the high phase. MISO advances on the falling edge. Each transaction ends on a byte boundary. Progress samples have value 25 and require an idle bus with an operation pending. Reset samples have value 41. The verifier checks framing, response bits, command validity and operation completion. It accepts legal command sequences beyond the driver's own append workflow. It does not check the intended application-level meaning of arbitrary traffic.

## Peripheral commands

Addresses have three big-endian bytes and must fall in the 256-byte partition. Command and address bytes return 0xff on MISO.

| Opcode | Payload | Behavior |
| --- | --- | --- |
| 0x06 | None | Set write enable |
| 0x04 | None | Clear write enable |
| 0x05 | 1–256 dummy bytes | Read status, bit 0 busy and bit 1 write enable |
| 0x03 | Address and dummy bytes | Read sequentially without address wrap |
| 0x02 | Address and 1–16 data bytes | Program within one page |
| 0x20 | Block-aligned address | Erase one 64-byte block |

Only status reads are accepted while busy. Every accepted program or erase consumes the write latch at deselection. The chip has no identification registers, electrical delays, DMA, parallel writers or real-time scheduling. Use the small partition and timing model for reproducible simulation. Check hardware-specific geometry, command sequences, timing and failure guarantees before porting the driver.

## Numeric WebAssembly API

Run `mise run wasm`. Supply valid, non-overlapping module memory buffers via `blood_alloc(size, 8)`. The driver uses fixed arrays and scalar state. Host file access and VCD string rendering stay outside the exports.

* `spi_run(image, 256, trace, 12288, sensor, tick, value, budget)` updates the image in place and fills the trace prefix. The unsigned result shifted right by eight gives the number of samples. The low byte is 0 for success, 1 for an injected cut, 2 for invalid arguments, 3 for inconsistent recovery, 4 for a transaction failure or 5 for readback failure.
* `spi_verify(image, 256, trace, count)` replays from the **original** image and updates it only on success. Zero means success. Other results indicate the first mismatching sample, numbered from one, or count plus one if the transaction is unfinished. Invalid lengths return 0xffffffff.

See [the executable host example](../tools/spi.mjs). It allocates both buffers once, checks that module memory does not grow, decodes transactions independently and reconstructs binary samples from VCD.
