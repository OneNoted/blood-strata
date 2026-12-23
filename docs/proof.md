# The proof

The promise is that a power cut at any byte of any write costs at most the reading that was being written. Random tests can miss the one cut that breaks it, so Strata checks all of them on small chips.

```console
$ mise run prove
proved   ring of 2 sectors: 711 states, 44343 writes and power cuts
proved   ring of 3 sectors: 8223 states, 525839 writes and power cuts
proved   ring of 4 sectors: 85791 states, 5563663 writes and power cuts
proved   ring of 3 sectors with erases cut in any pattern: 34911 states, 5337887 writes and power cuts
proved   volume of 4 sectors: 78 states, 127710 writes and power cuts
proved   volume of 6 sectors: 766 states, 2771498 writes and power cuts
```

`blood test` proves the smaller shapes. `mise run test` runs both, and so does CI.

## How it works

`verify`, one of Blood's own packages, explores a graph. A state is what the flash holds. From each state there is one step for a write that finishes and one for a power cut after every number of bytes it moves. After each step the real `Ring.open` runs on the result, and the proof fails when

- the ring does not open,
- a reading outside the erased sector is missing or changed,
- a reading turns up that was never written,
- a finished write is not there.

The new state is explored in turn, so cuts pile up in every order: one torn slot behind another, or a half erased sector that is cut again on the next try. The search ends when no new state appears.

The volume has the same proof for creating, replacing, renaming and removing files and for the change to the other bank.

A proof that cannot fail is worth nothing. The tests therefore plant bugs, such as a cut write that ends up committed all the same, and expect the proof to find them.

## What it leaves out

- **Size.** The rings have up to 16 slots. Rings with 4 KiB sectors run the same code under ordinary tests.
- **Content.** Records are all ones and all zeros in turn. A slot that is neither empty nor saved is one state, whatever it holds, because the ring treats all of those alike.
- **Files of several parts.** The proved volumes are too small for them. Unit tests and random histories on the full 64 KiB volume cover those.
- **Physics.** Programs and erases go through the bytes in order. For one ring, an erase may also leave any mix of erased, damaged and untouched slots. A cell that reads as erased counts as erased. On a real chip, a cell can be so close to the edge that it reads differently the next time.
- **Hardware.** Nothing here has run on a real part.
