# Strata

Append sensor records to NOR flash and recover committed readings after a power cut.

Strata also mounts a [log-structured file store](docs/store.md) on a separate 64 KiB simulated partition. See the [filesystem release](docs/releases/v0.3.0.md) and [clocked logger release](docs/releases/v0.2.0.md).

## Build

Install [mise](https://mise.jdx.dev/), Git and a native linker. The project pins Rust, [Transfusion](https://github.com/AfkaraLP/transfusion), Python and Node. Review and trust the local mise config before installation.

```sh
mise trust
mise install
mise run test
mise run run -- --help
mise run oracle
```

## Replay a battery monitor

The journal models a small NOR partition in RAM. Each command consumes one complete hexadecimal image and writes its result to stdout. Only the CLI allocates strings. The journal and recovery index use fixed arrays.

```sh
image=$(mise run run -- blank)
image=$(mise run run -- append "$image" 3 100 3870)
image=$(mise run run -- append "$image" 3 110 3850 15)
image=$(mise run run -- append "$image" 3 120 3840)
mise run run -- inspect "$image"
```

The second write loses power immediately before commit. Recovery skips those bytes and reuses the pending serial at the next page.

```text
committed=2 blank=13 dirty=1
address serial sensor tick value
0 0 3 100 3870
32 1 3 120 3840
```

Use decimal sensor IDs from 0 to 255. Tick and value are unsigned 16-bit integers. The example uses ticks of one second and millivolts. Serial order is independent of the sensor clock.

An optional byte budget from 0 to 80 simulates interruption. A cut exits successfully with a diagnostic on stderr and the interrupted image on stdout. Invalid arguments exit 2. Duplicate serials and serials spanning more than 15 increments exit 3.

```sh
mise run run -- inspect "$(cat examples/wrap.hex)"
mise run run -- inspect "$(cat examples/torn.hex)"
mise run oracle
```

The optional Python campaign independently packs the full image and checks the exact bytes, recovered sequence and retry for every interruption point in a recycling write.

## Media contract

Four 64-byte erase blocks each hold four 16-byte pages. A record occupies one page.

| Offset | Meaning |
| --- | --- |
| 0–1 | Serial, little endian |
| 2 | Sensor |
| 3–4 | Tick, little endian |
| 5–6 | Value, little endian |
| 7–13 | Bitwise complements of bytes 0–6 |
| 14 | Format tag 0x53 |
| 15 | Commit byte 0x00 programmed separately |

Erased bytes read as 0xff. A page program can only clear bits. Complement pairs detect any single bit flip and any unidirectional change to valid data. Coordinated changes to both copies can go undetected. The newest committed page anchors writes. Rotation erases the following block if dirty, sacrificing up to four old readings before the new one commits. A retry can erase that block again. Interrupted writes within a block can consume slots.

This simulator assumes one writer, two permitted programs per page, stable reads, and address-ordered byte prefixes for interrupted operations. Real chips can leave unstable cells or require a fresh erase even when all bytes read as erased. There is no driver, ECC, wear guarantee or bad block remapping. Use images produced by this journal. Arbitrarily rearranged pages can violate placement assumptions.

## WebAssembly

```sh
mise run wasm
mise run oracle
```

The optional Node check compares the module with the CLI. Allocate 256 bytes with `blood_alloc(256, 8)` and populate them with raw bytes. Pass a valid module memory pointer and byte length as the first two arguments of each export.

| Export | Remaining arguments | Return |
| --- | --- | --- |
| `page_field` (16 bytes) | 0 serial, 1 sensor, 2 tick, 3 value | Field or 65536 on error |
| `address_at_age` (256 bytes) | Serial distance from newest, 0–15 | Byte offset, 256 absent, 257 ambiguous, 258 bad argument |
| `append_image` (256 bytes, in place) | Sensor, tick, value, byte budget | 0 committed, 1 cut, 2 bad argument, 3 ambiguous |

## Clocked logger

```sh
image=$(mise run run -- replay examples/blackout.csv)
mise run run -- map "$image"
mise run run -- plan "$image"
image=$(mise run run -- simulate 1300 24 181 2)
mise run run -- inspect "$image"
```

The device exposes write enable and busy bits, block protection, bounded erase counts and byte-level progress. A driver reads back erase and payload data before issuing the commit. The FIFO holds eight readings plus one in flight. One tick transfers one byte with zero command overhead. These are logical ticks, independent of physical chip timing.

`simulate TICKS PERIOD [CUT_PERIOD [ERASE_LIMIT]]` emits one sample every PERIOD ticks from tick zero, cycling through four sensors. The synthetic reading starts at 4200 and drops by one per 64 ticks. A nonzero CUT_PERIOD drops power at multiples of that interval, before the next arrival. ERASE_LIMIT defaults to 10000 attempts per block, including interrupted attempts. Exhaustion stalls the writer at the next required erase.

`replay FILE [HEX]` accepts the following numeric CSV rows in nondecreasing time order. Fields are unsigned decimal numbers through 65535, except sensor IDs through 255. Omit headers, spaces and blank lines. Equal-time rows apply in order. The CLI loads a text file and feeds the bounded parser one byte at a time.

| Row | Action |
| --- | --- |
| `time,sensor,tick,value` | Queue a reading |
| `time,1` | Cut power, abandoning the queue and current write |
| `time,0` | Advance the writer to this time |

The final timestamp ends the run immediately. Use a final clock row to let pending writes finish. A fresh replay starts with empty RAM and zero wear counters, even when supplied an existing image. Only the flash bytes carry over.

Both commands emit HEX to stdout. On stderr, arrivals equal committed plus pending plus dropped at capacity plus lost at reset. Peak is maximum FIFO occupancy before servicing. Busy counts byte transfers. Use `map` for physical page diagnostics even when recovery rejects an impossible layout. Use `plan` for the next serial, byte cost and exact list of evictions.

## Archive and query telemetry

```sh
mise run run -- fs readings.img init
mise run run -- fs readings.img ingest /log "$(cat examples/wrap.hex)"
mise run run -- fs readings.img stats /log
mise run run -- fs readings.img since /log 65535
mise run run -- fs --help
```

See [archive workflows and clock rules](docs/releases/v0.4.0.md) and the [disk format](docs/store.md).

## Recover a volume

Start with `mise run run -- fs IMAGE audit`. See [recovery selectors, history and extraction](docs/releases/v0.5.0.md) before choosing a restore point.

## Trace firmware transactions

```sh
mise run run -- vcd "$(cat examples/full.hex)" 7 65535 4012 > rotation.vcd
```

The [SPI reference](docs/spi.md) covers the mode-zero peripheral, binary traces, replay and fixed-buffer WebAssembly interface. See [0.6.0](docs/releases/v0.6.0.md) for a cut-and-replay example.
