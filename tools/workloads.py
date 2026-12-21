import re
import subprocess
from pathlib import Path
from tempfile import TemporaryDirectory

from campaign import check, run


def trace(duration, period, cut):
    for t in range(duration):
        if t % period == 0:
            yield f"{t},{t // period % 4},{t},{4200 - t // 64}"
        if cut and (t + 1) % cut == 0:
            yield f"{t + 1},1"
    yield f"{duration},0"


def execute(*args):
    p = subprocess.run(["transfusion", "run", "--", *map(str, args)],
                       capture_output=True, text=True, check=True)
    stats = dict((k, int(v)) for k, v in re.findall(r"(\w+)=(\d+)", p.stderr))
    check(sum(stats[k] for k in ("committed", "pending", "lost", "dropped")), stats["arrivals"])
    check(len(bytes.fromhex(p.stdout)), 256)
    if "stalled" in p.stderr:
        raise AssertionError(p.stderr)
    return p.stdout.strip(), p.stderr


def compare():
    with TemporaryDirectory() as tmp:
        path = Path(tmp) / "trace.csv"
        for period in (1, 16, 23, 80):
            for cut in (0, 15, 16, 61, 233):
                path.write_text("\n".join(trace(1201, period, cut)))
                expected = execute("simulate", 1201, period, cut)
                check(execute("replay", path), expected)
                run("inspect", expected[0])
        path.write_text("0,0\n10,1,1,0\n9,0")
        check(run("replay", path, expected=2), "")
    print("20 generated and replayed workloads agree")


if __name__ == "__main__":
    compare()
