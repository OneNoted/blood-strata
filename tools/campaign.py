import struct
import subprocess
from pathlib import Path


def run(*args, expected=0):
    p = subprocess.run([".tools/blood", "run", "--", *map(str, args)],
                       text=True, capture_output=True)
    if p.returncode != expected:
        raise RuntimeError(f"{args[0]} returned {p.returncode}: {p.stderr}")
    return p.stdout.strip()


def record(serial, sensor, tick, reading):
    raw = struct.pack("<HBHH", serial % 65536, sensor, tick, reading)
    return raw + bytes(x ^ 255 for x in raw) + b"S\0"


def check(actual, expected):
    if actual != expected:
        raise AssertionError((actual, expected))


def campaign():
    full = b"".join(record(i, i % 4, i * 10, 3900 - i) for i in range(16))
    check(full.hex(), Path("examples/full.hex").read_text().strip())
    new = record(16, 5, 160, 3878)
    for cut in range(81):
        result = run("append", full.hex(), 5, 160, 3878, cut)
        erased = min(cut, 64)
        written = max(cut - 64, 0)
        expected = new[:written] + b"\xff" * (erased - written) + full[erased:]
        check(result, expected.hex())
        rows = run("inspect", result).splitlines()[2:]
        retained = list(range((erased + 15) // 16, 16))
        if written == 16:
            retained.append(16)
        check([int(row.split()[1]) for row in rows], retained)
        if cut < 80:
            retry = run("append", result, 5, 160, 3878)
            check(retry, (new + b"\xff" * 48 + full[64:]).hex())
    check(run("append", full.hex(), 256, 1, 0, expected=2), "")
    check(run("inspect", "00", expected=2), "")
    check(run("inspect", (new * 16).hex(), expected=3), "")
    print("81 cuts, 80 retries and 3 error paths passed")


if __name__ == "__main__":
    campaign()
