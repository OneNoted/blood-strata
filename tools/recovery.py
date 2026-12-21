from pathlib import Path
from tempfile import TemporaryDirectory

from campaign import check
from store import call


def test_recovery(tmp):
    source = tmp / "source.img"
    call(source, "init")
    call(source, "mkdir", "/folder")
    call(source, "write", "/folder/x", "original")
    call(source, "compact")
    call(source, "write", "/folder/x", "changed")
    call(source, "mv", "/folder", "/renamed")
    clean = bytearray(source.read_bytes())
    check(call(source, "compare", "1@3", "1@5"), b"~ /folder/x\n")
    check(call(source, "tree", "1@3"), b"inode kind size path\n1 dir 0 /folder\n2 file 8 /folder/x\n")
    past = tmp / "past.img"
    call(source, "rescue", "1@4", past, status=3)
    call(source, "rescue", "1@3", past)
    check(call(past, "cat", "/folder/x"), b"original")
    check(call(source, "extract", "1@3", "/folder/x"), b"original")
    check(call(source, "extract", "1@5", "/folder/x"), b"changed")
    call(source, "extract", "1@5", "/folder", status=3)
    for slot, offset in [(4, 7), (5, 6), (6, 8)]:
        damaged = clean.copy()
        damaged[32768 + slot * 256 + offset] ^= 1
        source.write_bytes(damaged)
        call(source, "check", status=3)
        report = call(source, "audit")
        if f"slot={slot}".encode() not in report or b"prefix-only" not in report:
            raise AssertionError(report)
        target = tmp / f"salvage-{slot}.img"
        call(source, "rescue", 1, target)
        expected = b"original" if slot < 6 else b"changed"
        check(call(target, "cat", "/folder/x"), expected)
        call(source, "rescue", 1, target, status=4)
        check(source.read_bytes(), bytes(damaged))
    damaged = clean.copy()
    damaged[32768 + 256 + 5] ^= 2
    source.write_bytes(damaged)
    target = tmp / "backup.img"
    call(source, "rescue", 1, target, status=3)
    check(target.exists(), False)
    call(source, "rescue", 0, target)
    check(call(target, "cat", "/folder/x"), b"original")
    print("sealed snapshots and damaged log prefixes recovered to new images")


if __name__ == "__main__":
    with TemporaryDirectory() as tmp:
        test_recovery(Path(tmp))
