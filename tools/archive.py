import csv
from pathlib import Path
from tempfile import TemporaryDirectory

from campaign import check, record
from store import call


def readings(i):
    return ((65530 + i) % 65536, i % 4, (65500 + i * 7) % 65536, (i * 13) % 5000)


def rows(output):
    return [tuple(map(int, row)) for row in list(csv.reader(output.decode().splitlines()))[1:]]


def exercise(image):
    call(image, "init")
    pages = [record(*readings(i)) for i in range(256)]
    for start in range(0, 241, 8):
        ring = b"".join(pages[start:start + 16]).hex()
        call(image, "ingest", "/log", ring)
    before = image.read_bytes()
    call(image, "ingest", "/log", ring)
    check(image.read_bytes(), before)
    expected = [readings(i) for i in range(256)]
    check(rows(call(image, "samples", "/log")), expected)
    header = b"STRA\x01\x10\x00\x01"
    header += bytes(x ^ 255 for x in header)
    check(call(image, "cat", "/log"), header + b"".join(pages))
    check(call(image, "ring", "/log").strip(), ring.encode())
    check(rows(call(image, "since", "/log", 65535)), expected[6:])
    stats = []
    windows = []
    for sensor in range(4):
        subset = expected[sensor::4]
        check(rows(call(image, "sensor", "/log", sensor)), subset)
        values = [r[3] for r in subset]
        stats.append((sensor, len(values), min(values), max(values),
                      sum(values) // len(values), 1, 0, 0))
        for first in range(0, 64, 4):
            chunk = values[first:first + 4]
            windows.append((sensor, 0, first * 28, 4, min(chunk), max(chunk), sum(chunk) // 4))
    check(rows(call(image, "stats", "/log")), stats)
    check(rows(call(image, "windows", "/log", 112)), windows)
    call(image, "cut", 255, "retain", "/log", 10, status=5)
    check(rows(call(image, "samples", "/log")), expected)
    call(image, "retain", "/log", 10)
    call(image, "ingest", "/log", ring)
    check(rows(call(image, "samples", "/log")), expected[-10:])
    call(image, "since", "/log", 65535, status=3)
    print("256 archived samples, overlapping imports, rollover, rollups and retention passed")


if __name__ == "__main__":
    with TemporaryDirectory() as tmp:
        exercise(Path(tmp) / "volume.img")
