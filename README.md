# Strata

Append sensor records to NOR flash and recover committed readings after a power cut.

## Build

Run `sh tools/bootstrap.sh` to build the pinned [Transfusion](https://github.com/AfkaraLP/transfusion) interpreter. You need Git, Cargo and Rust with the 2024 edition on Linux.

```sh
.tools/blood check
.tools/blood test
.tools/blood run -- --help
```

## Replay a battery monitor

The journal models a small NOR partition in RAM. Each command consumes one complete hexadecimal image and writes its result to stdout. Only the CLI allocates strings. The journal and recovery index use fixed arrays.

```sh
image=$(.tools/blood run -- blank)
image=$(.tools/blood run -- append "$image" 3 100 3870)
image=$(.tools/blood run -- append "$image" 3 110 3850 15)
image=$(.tools/blood run -- append "$image" 3 120 3840)
.tools/blood run -- inspect "$image"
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
.tools/blood run -- inspect "$(cat examples/wrap.hex)"
.tools/blood run -- inspect "$(cat examples/torn.hex)"
python3 tools/campaign.py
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
mkdir -p build
.tools/blood build strata.main --target wasm32-unknown-unknown -o build/strata.wasm
node tools/compare.mjs
```

The optional Node check compares the module with the CLI. Allocate 256 bytes with `blood_alloc(256, 8)` and populate them with raw bytes. Pass a valid module memory pointer and byte length as the first two arguments of each export.

| Export | Remaining arguments | Return |
| --- | --- | --- |
| `page_field` (16 bytes) | 0 serial, 1 sensor, 2 tick, 3 value | Field or 65536 on error |
| `address_at_age` (256 bytes) | Serial distance from newest, 0–15 | Byte offset, 256 absent, 257 ambiguous, 258 bad argument |
| `append_image` (256 bytes, in place) | Sensor, tick, value, byte budget | 0 committed, 1 cut, 2 bad argument, 3 ambiguous |
