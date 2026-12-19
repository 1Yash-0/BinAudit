"""Acquire extra captures from training dates only. Preserve all test dates."""

import zipfile
import zlib
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from scripts.wet_split import names, source, split


def extra(z):
    orig = list(names(z))[::2]
    days = sorted(
        {Path(n).name[:10] for n in orig if split(Path(n).name[:10]) == "train"}
    )
    buckets = []
    for day in days:
        candidates = sorted(
            n
            for n in z.namelist()
            if "/images/non-organic/" + day in n and n not in orig
        )
        if candidates:
            buckets.append(
                [
                    candidates[i]
                    for i in dict.fromkeys(
                        [0, len(candidates) // 2, len(candidates) - 1]
                    )
                ]
            )
    return [b[i] for i in range(3) for b in buckets if len(b) > i][:36]


def key(n):
    return "extra-" + Path(n).stem


def main():
    z = zipfile.ZipFile(source.tail)
    entries = z.infolist()

    def download(n):
        info = z.getinfo(n)
        end = entries[entries.index(info) + 1].header_offset + source.size - 262144
        start = end - info.compress_size
        path = source.folder / (key(n) + "-" + n.split("/")[1] + ".png")
        if path.exists():
            assert zlib.crc32(path.read_bytes()) == info.CRC
            return

        def part(i):
            return source.fetch(source.folder / f"part-{i}", i, min(2097152, end - i))

        data = b"".join(pool.map(part, range(start, end, 2097152)))
        payload = zlib.decompress(data, -15) if info.compress_type else data
        assert zlib.crc32(payload) == info.CRC
        path.write_bytes(payload)

    def pair(n):
        download(n.replace("/images/", "/masks/"))
        download(n)
        print(key(n), flush=True)

    with ThreadPoolExecutor(6) as pool, ThreadPoolExecutor(3) as jobs:
        tasks = [jobs.submit(pair, n) for n in extra(z)]
        for task in tasks:
            task.result()


if __name__ == "__main__":
    main()
