"""Reserve one photo per unused date as a positive-only challenge."""

from pathlib import Path

from scripts.wet_split import names, pilot, source


def challenge(archive):
    used = {Path(n).name[:10] for n in [*pilot(archive), *names(archive)]}
    for n in sorted(archive.namelist()):
        day = Path(n).name[:10]
        if "/images/non-organic/" in n and n.endswith(".png") and day not in used:
            used.add(day)
            yield n
            yield n.replace("/images/", "/masks/")


if __name__ == "__main__":
    source.selection = challenge
    source.main()
