# Volume reference

Run `mise run run -- fs IMAGE COMMAND` with an ordinary writable file path. Use one process per image. The interpreter mounts by replaying the active log on each invocation.

| Command | Behavior |
| --- | --- |
| `init` | Exclusively create a new 65536-byte image |
| `check` | Mount, validate and report page counts |
| `ls DIR` | List immediate children in inode order with type and byte length |
| `mkdir DIR` | Create one directory under an existing parent |
| `put HOST PATH` | Replace a file with the exact bytes of a host file |
| `write PATH TEXT` | Replace a file with literal text, without a trailing newline |
| `cat PATH` | Stream the file to stdout, including binary data |
| `mv OLD NEW` | Rename a file or directory to an unused path |
| `rm PATH` | Remove a file or empty directory |
| `compact` | Copy live entries to the alternate bank |
| `cut BYTES COMMAND ...` | Limit an individual mutation on an existing image to 0–65535 transfer bytes |
| `shell` | Stage a session in memory |

Use absolute canonical paths. Each component accepts 1–31 printable ASCII bytes excluding spaces, slash and the special names `.` and `..`. The shell also accepts relative paths, `.` and `..`. It tracks the working directory by inode through renames. Use `cd DIR`, `pwd`, `ls` and `help`. Enter one ASCII command per line, up to 4096 bytes. No quoting or interpolation occurs. For `write`, the remainder of the line after the path separator is literal text. The shell reads host files for `put` but never invokes host commands. Run only trusted sessions.

```sh
mise run run -- fs notes.img init
mise run run -- fs notes.img shell <<'END'
mkdir /log
cd /log
write boot boot completed
mv /log /old
pwd
ls
commit
END
mise run run -- fs notes.img cat /old/boot
```

Only `commit` saves a session, then exits. Abort with `abort` or EOF. A failed operation also ends the session without saving. Individual successful CLI changes automatically save. Status 2 indicates incorrect invocation, 3 indicates a volume or command failure, 4 indicates host I/O failure and 5 means simulated interruption. A preexisting `IMAGE.strata-new` blocks replacement. Inspect any such leftover file before moving it aside. There is no host locking or durability barrier.

## Recovery

A volume has two 32768-byte banks. Each contains eight 4096-byte erase sectors. A page is 256 bytes. All multibyte integers are little endian.

| Bytes | Purpose |
| --- | --- |
| 0 | Magic 0x53 |
| 1 | Header 1, data 2, put 3, directory 4, move 5, remove 6 |
| 2 | Physical page index within the bank |
| 3–4 | Generation modulo 65536 |
| 5 | Inode ID |
| 6–126 | Operation body |
| 127–253 | Complements of bytes 0–126 |
| 254 | Version 1 |
| 255 | Commit marker 0, programmed last |

Page zero seals a snapshot with its page count at offset 6 and bank number at offset 7. Two valid headers must have adjacent generations. A single valid header wins if the other appears uncommitted or partially erased. Suspect committed headers block normal mounting. Inspect questionable media on a copy. The chosen snapshot must have a complete prefix. Later entries replay in physical order. A nonempty page with an erased commit marker consumes a slot without publication. A damaged committed page stops recovery.

A data page carries a zero-based chunk ordinal at offset 6 and up to 120 bytes at offset 7. The following put page references the immediately preceding extent by its file size. Namespace pages carry parent ID, name length, two bytes of size and then name bytes at offsets 6, 7, 8 and 10. Moves preserve the existing extent. Removing an inode frees it for reuse.

Live, free and reclaimable counts sum to 127. Torn and orphan counts are subsets of reclaimable. Explicit collection writes the new snapshot in parent order and seals the new bank last. The simulation assumes stable reads and address-ordered byte prefixes. It deliberately omits ECC, bad block handling and wear tracking on this larger partition.

## Archive files

Use `ingest PATH HEX` to create or extend an archive. Repeated serials must have identical bytes. Captures may overlap or start immediately after the tail. A capture wholly older than retained history is rejected. Use `retain PATH COUNT` with 1–944 to trim older entries. Both are ordinary volume mutations and support cut injection. `ring PATH` reconstructs a fresh telemetry image.

`samples PATH`, `sensor PATH ID` and `since PATH SERIAL` emit serial, sensor, tick and value as CSV. The cursor is exclusive. `stats PATH` summarizes each sensor and `windows PATH TICKS` groups samples by elapsed sensor time. See the [clock and retention rules](releases/v0.4.0.md).

An archive starts with ASCII STRA, version byte 1, record length byte 16 and a two-byte little-endian count. The following eight bytes complement the first eight. Remaining bytes are exactly that many committed telemetry pages in consecutive serial order. Indexes are built on demand in RAM. The format does not encode device identity or wall-clock time.
