import subprocess
from pathlib import Path
from tempfile import TemporaryDirectory

from campaign import check


def call(image, *args, status=0, script=None):
    p = subprocess.run(["transfusion", "run", "--", "fs", str(image), *map(str, args)],
                       capture_output=True, input=script)
    if p.returncode != status:
        raise AssertionError((args, p.returncode, p.stderr))
    return p.stdout


def frame(raw, slot, generation):
    page = raw[slot * 256:slot * 256 + 256]
    check(page[-2:], b"\x01\x00")
    check(page[0], ord("S"))
    check(page[2], slot)
    check(int.from_bytes(page[3:5], "little"), generation)
    check(page[127:254], bytes(b ^ 255 for b in page[:127]))
    return page[:127]


def verify_compacted(image, payload):
    raw = image.read_bytes()[32768:]
    root = frame(raw, 0, 2)
    check(root[5:8], bytes([0, 5, 1]))
    directory = frame(raw, 1, 2)
    check(directory[1], 4)
    check(directory[10:17], b"archive")
    chunks = [frame(raw, i, 2) for i in range(2, 5)]
    check([c[6] for c in chunks], [0, 1, 2])
    check(b"".join(c[7:] for c in chunks)[:len(payload)], payload)
    file = frame(raw, 5, 2)
    check(file[1], 3)
    check(file[6], directory[5])
    check(file[10:13], b"raw")
    check(int.from_bytes(file[8:10], "little"), len(payload))
    check(raw[1536:], b"\xff" * (32768 - 1536))


def exercise(tmp):
    image = tmp / "disk.bin"
    source = tmp / "src"
    payload = bytes(range(256))
    source.write_bytes(payload)
    staged = tmp / "stage.bin"
    call(staged, "init")
    original = staged.read_bytes()
    call(staged, "shell", script=b"mkdir a\nabort\n")
    call(staged, "shell", script=b"mkdir b\n")
    call(staged, "shell", script=b"mkdir c\ncd c\nrm .\ncommit\n", status=3)
    check(staged.read_bytes(), original)
    script = b"mkdir data\ncd data\nwrite x " + b"a" * 800 + b"\nmv /data /new\npwd\ncommit"
    check(call(staged, "shell", script=script), b"/new\n")
    check(call(staged, "cat", "/new/x"), b"a" * 800)
    call(image, "init")
    check(image.stat().st_size, 65536)
    call(image, "init", status=4)
    call(image, "mkdir", "/data")
    call(image, "put", source, "/data/raw")
    saved = image.read_bytes()
    call(image, "rm", "/data", status=3)
    call(image, "mv", "/data", "/data/sub", status=3)
    check(image.read_bytes(), saved)
    for count in (0, 1, 254, 255, 256, 257, 511):
        image.write_bytes(saved)
        call(image, "cut", count, "write", "/data/raw", "small", status=5)
        check(call(image, "cat", "/data/raw"), payload)
    call(image, "cut", 255, "mv", "/data", "/archive", status=5)
    check(call(image, "ls", "/"), b"dir 0 data\n")
    call(image, "mv", "/data", "/archive")
    call(image, "cut", 1535, "compact", status=5)
    check(call(image, "cat", "/archive/raw"), payload)
    call(image, "compact")
    verify_compacted(image, payload)
    call(image, "cut", 4095, "compact", status=5)
    check(call(image, "cat", "/archive/raw"), payload)
    damaged = bytearray(image.read_bytes())
    damaged[32768 + 512 + 17] ^= 16
    image.write_bytes(damaged)
    call(image, "check", status=3)
    check(image.read_bytes(), bytes(damaged))
    print("filesystem transfers, torn updates, bank rollover and corruption checks passed")


if __name__ == "__main__":
    with TemporaryDirectory() as tmp:
        exercise(Path(tmp))
