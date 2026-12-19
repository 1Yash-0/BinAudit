"""Fetch a preselected evaluation subset from TU Wien DOI 10.48436/27k90-dvw73."""

import concurrent.futures
import os
import subprocess
import zipfile
import zlib
from pathlib import Path

url = "https://researchdata.tuwien.at/api/records/27k90-dvw73/files/TUW_2024-SmartTrashCan_Organic_Waste_Dataset.zip/content"
folder = Path("runs/tuw")
folder.mkdir(exist_ok=True)
size = 5498289010
tail = Path("runs/tail.zip")


def fetch(path, offset, length):
    if not path.exists() or path.stat().st_size != length:
        subprocess.run(
            [
                "curl.exe" if os.name == "nt" else "curl",
                "-fsSL",
                "--retry",
                "2",
                "--max-time",
                "120",
                "-r",
                f"{offset}-{offset + length - 1}",
                "-o",
                str(path),
                url,
            ],
            check=True,
        )
    assert path.stat().st_size == length
    return path.read_bytes()


def selection(archive):
    """Take the earliest photo on distinct days in each stratum, without replacement."""
    days = set()
    for group, limit in [("background", 6), ("non-organic", 12), ("organic", 8)]:
        for name in sorted(archive.namelist()):
            if f"/images/{group}/" not in name or not name.endswith(".png"):
                continue
            day = Path(name).name[:10]
            if day in days:
                continue
            days.add(day)
            yield name
            yield name.replace("/images/", "/masks/")
            limit -= 1
            if not limit:
                break
        assert not limit


def main():
    fetch(tail, size - 262144, 262144)
    archive = zipfile.ZipFile(tail)
    entries = archive.infolist()
    with concurrent.futures.ThreadPoolExecutor(4) as pool:
        for name in reversed(list(selection(archive))):
            info = archive.getinfo(name)
            end = entries[entries.index(info) + 1].header_offset + size - 262144
            start = end - info.compress_size
            key = (
                Path(name).parent.name
                + "-"
                + Path(name).name[:10]
                + "-"
                + name.split("/")[1]
            )
            path = folder / (key + ".png")
            if path.exists():
                payload = path.read_bytes()
            else:

                def part(i, key=key, end=end):
                    return fetch(folder / f"{key}.small.{i}", i, min(1048576, end - i))

                if (
                    Path("runs/tuw.zip").exists()
                    and end <= Path("runs/tuw.zip").stat().st_size
                ):
                    with open("runs/tuw.zip", "rb") as source:
                        source.seek(start)
                        raw = source.read(info.compress_size)
                else:
                    raw = b"".join(pool.map(part, range(start, end, 1048576)))
                payload = zlib.decompress(raw, -15) if info.compress_type else raw
            assert zlib.crc32(payload) == info.CRC
            path.write_bytes(payload)
            print(name, flush=True)


if __name__ == "__main__":
    main()
