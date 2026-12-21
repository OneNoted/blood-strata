# Strata

Append sensor records to NOR flash and recover committed readings after a power cut.

## Build

Run `sh tools/bootstrap.sh` to build the pinned [Transfusion](https://github.com/AfkaraLP/transfusion) interpreter. You need Git, Cargo and Rust with the 2024 edition on Linux.

```sh
.tools/blood check
.tools/blood test
.tools/blood run -- --help
```
