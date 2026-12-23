# Strata

Strata keeps sensor readings on NOR flash and gets every committed one back after a power cut. It is a journal for embedded use, written in Blood, with a flash simulator, a command line and a WebAssembly build.

## Build

```sh
blood build -o build/strata
```

`mise run build` builds the program and the WebAssembly library, `mise run test` runs the tests and `mise run prove` cuts the power at every byte of every write to a set of small flash parts.

## Lose power on purpose

```sh
strata new ring.img
strata append ring.img 3 100 3870
strata append ring.img 3 110 3850 --cut 15
strata append ring.img 3 120 3840
strata map ring.img
strata list ring.img
```

The second write stops one byte before its commit. The next one skips the torn slot and uses the same serial.

```text
byte  +0   +16  +32  +48
   0  #0  torn   #1    .
  64   .     .    .    .
 128   .     .    .    .
 192   .     .    .    .
serial  sensor  tick  value
     0       3   100   3870
     1       3   120   3840
```

A reading is a sensor from 0 to 255, a tick of the sensor's own clock and a value, both from 0 to 65535. `strata plan` says where the next one goes and what it replaces. `--sectors 8` makes a ring of eight 4 KiB sectors instead of the 256 byte model part.

A usage error exits with 2, refused data with 3, a file that cannot be read or written with 4 and a simulated power cut with 5.

## Run a logger

```sh
strata replay ring.img examples/blackout.csv
strata simulate ring.img --ticks 1300 --every 24 --cut-every 181 --endurance 2
```

The simulated flash moves one byte per tick. Eight readings wait in a queue while a write is under way. The report counts the ones that were committed, still wait, did not fit in the queue or were lost to a power cut.

## On the flash

A record takes one slot of 16 bytes.

| Offset | Meaning |
| --- | --- |
| 0–1 | Serial, little endian |
| 2 | Sensor |
| 3–4 | Tick, little endian |
| 5–6 | Value, little endian |
| 7–13 | Complements of bytes 0–6 |
| 14 | Format tag 0x53 |
| 15 | Commit byte 0x00, programmed by itself after the rest was read back |

When the newest sector is full, the next one is erased, which gives up its old readings.

## More

- [Files and archives on a volume](docs/store.md)
- [The SPI bus, traces and waveforms](docs/spi.md)

## Limits

Everything here runs against a simulated chip. One writer, stable reads and two programs per page are assumed. There is no error correction, no bad block table and no driver for a real part: that is what the `Nor` trait in `strata/flash/nor.blood` is for.
