# Changelog

## 0.7.0

Strata now builds with Blood itself.

New

- A [page](https://onenoted.github.io/blood-strata/) that shows the flash bit by bit and lets you pull the plug
- A proof that visits every state of small rings and volumes and cuts every write after every byte: `mise run prove`
- Rings of 2 to 127 sectors of 4 KiB with `strata new --sectors`
- A library over any flash that implements the `Nor` trait, with writes that a main loop can poll
- Programs for Linux and macOS with every release

Changed

- Commands work on image files instead of hex text: `strata append ring.img 3 100 3870`
- `blank` is now `new` and `inspect` is `list`. `strata fs IMAGE cut N ...` is `strata fs IMAGE --cut N ...`
- `sensor` and `since` are options of `strata fs IMAGE samples`
- Looking into damaged volumes has its own command, `strata recover`, which never writes to the image
- Exit codes: 2 wrong usage, 3 refused data, 4 file error, 5 simulated power cut. A session that ends without `commit` exits with 2
- `strata trace` writes its samples to a file with `-o`, and `--vcd` replaces the command `vcd`
- A volume clears the header of the old bank before it erases it, so an erase that was cut in any pattern no longer looks like damage
- The WebAssembly library has three functions, `strata_append`, `strata_trace` and `strata_describe`

Gone

- `geometry`, and `spi`, which did the same as `append`
- Images as hex text. The three examples are now `.img` files with the same bytes
- Checking a recorded trace from WebAssembly. `strata verify` does it on the command line

## Earlier versions

- 0.6.0: SPI traces of a write, waveforms, and a check of recorded pins
- 0.5.0: earlier states of a volume, and recovery from damaged ones
- 0.4.0: archives that collect readings beyond the size of the ring
- 0.3.0: files and directories on a 64 KiB volume
- 0.2.0: a logger with a queue, timed samples and power cuts
- 0.1.0: the ring, recovery after a power cut, and a WebAssembly interface
