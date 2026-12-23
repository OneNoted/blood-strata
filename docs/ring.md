# The ring

A ring is the whole flash used as a loop of slots. New readings go into the next empty slot. When all sectors are full, the oldest one is erased and used again.

## Commands

A reading is a sensor from 0 to 255, a tick of the sensor's own clock and a value, both from 0 to 65535.

| Command | Behavior |
| --- | --- |
| `new RING [--sectors N]` | Create an erased image, never over an existing file |
| `append RING SENSOR TICK VALUE [--cut BYTES]` | Write one reading, or lose power after that many bytes |
| `list RING [--csv]` | List the saved readings, oldest first |
| `map RING` | Show what every slot holds |
| `plan RING` | Show where the next reading goes, what it costs and what it replaces |
| `replay RING EVENTS` | Run a logger with samples and power cuts from a file |
| `simulate RING` | Run a logger with samples and power cuts at regular intervals |

Without `--sectors`, a ring is a model part of 256 bytes: four sectors of four slots, small enough to look at. With it, a ring has 2 to 127 sectors of 4 KiB, as on a common SPI flash.

```console
$ strata plan examples/full.img
serial 16 goes to byte 0 and moves 80 bytes
erasing sector 0 gives up serials 0, 1, 2, 3
```

Exit codes: 0 done, 2 wrong usage, 3 refused data, 4 a file that cannot be read or written, 5 a simulated power cut.

## A slot

| Offset | Meaning |
| --- | --- |
| 0–1 | Serial, little endian |
| 2 | Sensor |
| 3–4 | Tick, little endian |
| 5–6 | Value, little endian |
| 7–13 | Bytes 0–6 inverted |
| 14 | Tag 0x53 |
| 15 | Commit byte 0x00 |

Flash is erased to 0xff, and writing can only turn ones into zeros. A write therefore goes like this:

1. If the next sector is not empty, erase it and check that it is.
2. Program bytes 0 to 14 and read them back.
3. Program byte 15 by itself.

A slot counts when byte 15 is zero, the tag is right and every byte agrees with its inverted copy. A slot that was cut off stays as it is until its sector is erased. The next reading goes behind it and takes the same serial. If it was the first slot of a sector, Strata cannot tell whether the erase before it was finished, and erases that sector again.

After a restart Strata reads all slots once and looks for the place where the serials stop rising. That is the newest reading. Serials wrap from 65535 to 0, and a ring has at most 32767 slots, so the order is never in doubt. Records that cannot belong to one ring are refused.

## A logger

In a real device readings arrive while the flash is still busy. The simulated logger has a queue for eight of them and moves one byte per tick.

```console
$ strata new ring.img
ring.img: 4 sectors of 4 slots, all erased
$ strata replay ring.img examples/blackout.csv
arrived    4
committed  3
waiting    0
queue      at most 2 of 8
dropped    0 by a full queue
lost       1 in 1 power cuts
busy       63 of 63 ticks
erases     0, at most 0 in one sector
```

A line of the file is `time,sensor,tick,value` for a sample, `time,1` for a power cut or `time,0` to wait until then. Lines with the same time run in the order of the file. The clock stops at the last line.

`simulate` makes the events itself:

```console
$ strata new worn.img
worn.img: 4 sectors of 4 slots, all erased
$ strata simulate worn.img --ticks 1300 --every 24 --cut-every 181 --endurance 2
arrived    55
committed  30
waiting    2
queue      at most 7 of 8
dropped    0 by a full queue
lost       23 in 7 power cuts
busy       905 of 1300 ticks
erases     8, at most 2 in one sector
stalled    the sector at byte 0 has used up its erase cycles
```

Lost readings were in the queue or on their way when the power went. None of them had been saved. A sector here survives two erases, so the logger stops when it needs a third.
