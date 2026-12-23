# Strata

[![CI](https://github.com/OneNoted/blood-strata/actions/workflows/ci.yml/badge.svg)](https://github.com/OneNoted/blood-strata/actions/workflows/ci.yml)

Strata is a power-loss safe journal for sensor readings on NOR flash, written in Blood. It comes with a simulated flash chip where you can pull the plug yourself.

[Try it live](https://onenoted.github.io/blood-strata/) | [Docs](docs) | [Releases](https://github.com/OneNoted/blood-strata/releases)

[![All 2048 bits of the simulated flash after a power cut: twelve saved readings in pink, one that stopped after 10 of its 16 bytes in yellow, and the plug pulled out of its socket](docs/strata.webp)](https://onenoted.github.io/blood-strata/)

## What you can do with it

- **Cut a write at any byte** and see what is left: `strata append ring.img 3 110 3850 --cut 15`, or with the plug on the [live page](https://onenoted.github.io/blood-strata/).
- **Check the promise yourself.** `mise run prove` visits every state of small chips and cuts each write after every byte, 5,563,663 writes and cuts for the chip on the page. [What it covers](docs/proof.md)
- **Run a logger** with a queue, regular power cuts and flash that wears out: `strata simulate ring.img --cut-every 181 --endurance 2`. [The ring](docs/ring.md)
- **Look at the SPI pins** of a write in GTKWave or PulseView: `strata trace ring.img 3 130 3830 --vcd -o write.vcd`. [The SPI bus](docs/spi.md)
- **Keep files and directories** on a 64 KiB volume and get earlier versions back: `strata fs notes.img init`. [Files on a volume](docs/volume.md)
- **Use it as a library** from Blood or, through WebAssembly, from JavaScript. [The library](docs/library.md)

## Install

In the browser there is nothing to install: [open the live page](https://onenoted.github.io/blood-strata/).

Programs for Linux (x86-64 and ARM) and macOS (ARM) are in the [latest release](https://github.com/OneNoted/blood-strata/releases/latest). Take `strata-linux-arm64.tar.gz` or `strata-macos-arm64.tar.gz` instead where it fits:

```sh
curl -fsSL https://github.com/OneNoted/blood-strata/releases/latest/download/strata-linux-x86_64.tar.gz | tar xz
./strata/strata --help
```

To build it, install [Blood](https://blood-lang.org) and Clang, then:

```sh
git clone https://github.com/OneNoted/blood-strata
cd blood-strata
blood pkg update
blood build -o build/strata
```

## A first session

A new image is a chip of 256 bytes, all erased. Write a reading (sensor 3, tick 100, value 3870), lose power one byte before the end of the second, and write a third.

```console
$ build/strata new ring.img
ring.img: 4 sectors of 4 slots, all erased
$ build/strata append ring.img 3 100 3870
serial 0 committed at byte 0
$ build/strata append ring.img 3 110 3850 --cut 15
strata: power cut after 15 bytes
$ build/strata append ring.img 3 120 3840
serial 1 committed at byte 32
$ build/strata map ring.img
byte  +0   +16  +32  +48
   0  #0  torn   #1    .
  64   .     .    .    .
 128   .     .    .    .
 192   .     .    .    .
$ build/strata list ring.img
serial  sensor  tick  value
     0       3   100   3870
     1       3   120   3840
```

## How it works

A reading takes a slot of 16 bytes. Strata writes fifteen of them, reads them back, and only then writes the last one. Until that commit byte is there, the slot does not count. After a power cut there is nothing to repair: Strata finds the newest serial, skips what is incomplete and goes on in the next empty slot. When the ring is full, the oldest sector is erased and used again.

For people who read Blood, the interesting part is that the promise is checked by the compiler's own tools. The journal is pure code over a trait of five functions, `Nor`. The same `Ring` runs on the simulated chip, over the simulated SPI bus and inside the proof, where Blood's `verify` package explores all states. A test with `@budget` holds an append to zero allocations.

| Folder | What is in it |
| --- | --- |
| [strata/journal](strata/journal) | The ring and its records. Start with [ring.blood](strata/journal/ring.blood) |
| [strata/flash](strata/flash) | The `Nor` trait and the simulated chip |
| [strata/spi](strata/spi) | A driver, a chip and a recorder for the SPI bus |
| [strata/logger](strata/logger) | A main loop with a queue |
| [strata/volume](strata/volume), [strata/archive](strata/archive) | Files, directories and collected readings |
| [proof](proof) | The two proofs |
| [cli](cli), [wasm](wasm), [site](site) | The command line, the WebAssembly library and the page |

With [mise](https://mise.jdx.dev), `mise run check`, `lint`, `test`, `build` and `site` do what they say. `test` includes the proof.

## Limits

- It has never run on hardware. There is no driver for a real chip, and Blood is pre-alpha and has no microcontroller target so far.
- The full ring gives up its oldest sector to make room, with or without a power cut.
- The model trusts a cell that reads as erased. After a real erase that was cut short, that can be wrong.
- There is no error correction, no table of bad blocks and only one writer at a time.
- Rings with 4 KiB sectors are tested, but too large for the complete proof.

## More

[Changelog](CHANGELOG.md)

- [Kestrel](https://github.com/OneNoted/blood-kestrel) assembles, links and tests small RISC-V firmware
- [Farad](https://github.com/OneNoted/blood-farad) simulates the circuit around the chip
- [Etch](https://github.com/OneNoted/blood-etch) designs the board it sits on

Strata is one of [24 projects written in Blood](https://github.com/OneNoted/blood-transfusions-boogaloo).
