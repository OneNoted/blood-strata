# Files on a volume

A volume keeps files and directories on 64 KiB of flash. Like the ring, it survives a power cut at any byte: a change is there completely or not at all.

```console
$ strata fs notes.img init
$ strata fs notes.img write /sample first
$ strata fs notes.img write /sample second
$ strata fs notes.img --cut 300 write /sample third
strata: power cut after 300 bytes
$ strata fs notes.img cat /sample
second
$ strata recover notes.img extract 0@2 /sample
first
```

The third write costs 512 bytes and was cut in the middle, so the second one still counts. The first one is still on the flash as well, and `recover` gets it back.

`strata fs IMAGE COMMAND` works on a file of 65536 bytes. Use one process per image.

| Command | Behavior |
| --- | --- |
| `init` | Create an empty volume, never over an existing file |
| `check` | Mount and count the log frames |
| `ls [DIR]` | List a directory with byte lengths |
| `mkdir PATH` | Create one directory |
| `put FILE PATH` | Copy a file from this machine |
| `write PATH WORDS...` | Replace a file with words, without a trailing newline. In a session, everything after the path counts, spaces too |
| `cat PATH` | Print a file, binary data included |
| `mv OLD NEW` | Rename a file or directory to an unused path |
| `rm PATH` | Remove a file or an empty directory |
| `compact` | Copy what is live to the other bank |
| `shell` | Run commands from standard input and save them together |

`--cut BYTES` before the command cuts the power after that many bytes.

Names have 1 to 31 printable ASCII characters without spaces and slashes. In a session, paths may be relative, and `cd`, `pwd`, `commit` and `abort` are there as well. The working directory follows its entry through a rename.

```sh
strata fs notes.img init
strata fs notes.img shell <<'END'
mkdir /log
cd /log
write boot boot completed
mv /log /old
pwd
commit
END
strata fs notes.img cat /old/boot
```

Only `commit` saves a session. In a script, a command that fails ends it without saving, and the message names the line. So does the end of the input without `commit`. `abort` gives up on purpose and exits with 0.

## Format

A volume has two banks of 32768 bytes, each of eight sectors of 4096 bytes. A frame is one page of 256 bytes. Numbers are little endian.

| Bytes | Purpose |
| --- | --- |
| 0 | Magic 0x53 |
| 1 | Header 1, data 2, file 3, directory 4, move 5, remove 6 |
| 2 | Frame index within the bank |
| 3–4 | Generation modulo 65536 |
| 5 | Inode |
| 6–126 | Body |
| 127–253 | Complements of bytes 0–126 |
| 254 | Version 1 |
| 255 | Commit byte 0, programmed last |

Frame zero is the header. It holds the number of frames in the snapshot at offset 6 and the bank at offset 7. Of two valid headers the newer generation wins. A header is retired by clearing its magic byte before its bank is erased, so a half erased bank is never mistaken for a damaged one. A damaged header that was not retired stops mounting.

A data frame holds its part number at offset 6 and up to 120 bytes from offset 7. The file frame that follows names the parent, the length of the name, the size and the name at offsets 6, 7, 8 and 10. A frame without its commit byte is skipped. Any other damage stops mounting at that frame.

## Recovery

`strata recover IMAGE COMMAND` only reads the image, and works on a damaged one.

| Command | Behavior |
| --- | --- |
| `audit` | Say what each bank holds |
| `history BANK` | List every frame, damaged ones too |
| `tree AT` | List everything at a checkpoint |
| `compare FROM TO` | Show added, removed and changed paths |
| `extract AT PATH` | Print a file as it was |
| `rescue AT NEW_IMAGE` | Save a checkpoint as a new volume |

A checkpoint is a bank, `0` or `1`, which means everything readable in it, or a slot in one, such as `1@12`, which has to hold a committed change.

## Archives

A ring forgets its oldest readings. An archive is a file on a volume that collects them from one capture of the ring after another.

```console
$ strata fs notes.img ingest /battery examples/full.img
$ strata fs notes.img samples /battery --sensor 2
serial  sensor  tick  value
     2       2    20   3898
     6       2    60   3894
    10       2   100   3890
    14       2   140   3886
```

These are commands of `strata fs IMAGE`.

| Command | Behavior |
| --- | --- |
| `ingest PATH RING` | Add the readings of a ring image |
| `retain PATH COUNT` | Keep only the newest readings |
| `ring PATH NEW_RING` | Make a ring image of the newest 16 readings |
| `samples PATH [--sensor ID] [--since SERIAL] [--csv]` | Print readings |
| `stats PATH [--csv]` | Summarize by sensor |
| `windows PATH TICKS [--csv]` | Summarize by sensor and span of its clock |

Captures may overlap or follow each other directly. A gap or a different reading at a known serial is refused and changes nothing. An archive holds up to 944 readings: the bytes `STRA`, version 1, record length 16 and the count, the complements of those eight bytes, and then the records as they were on the ring.

A step of a sensor's clock of less than 32768 ticks counts as forward, also across zero. Anything else is a reset and starts a new epoch.
