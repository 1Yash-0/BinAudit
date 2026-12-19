"""Hold out April for a separate wet-only experiment. Keep original pilot dates retired."""

from pathlib import Path

from scripts import tuw_subset as source

pilot = source.selection


def split(date):
    if date >= "2024-04-18":
        return "test"
    if date >= "2024-03-22":
        return "dev"
    return "train"


def names(archive):
    days = {Path(n).name[:10] for n in pilot(archive)}
    for lo, hi, counts in [
        ("2024-02-01", "2024-03-19", (5, 17)),
        ("2024-03-22", "2024-03-31", (2, 4)),
        ("2024-04-18", "2024-05-01", (4, 4)),
    ]:
        for group, count in zip(["organic", "non-organic"], counts):
            for n in sorted(archive.namelist(), reverse=True):
                date = Path(n).name[:10]
                if date in days or not lo <= date < hi or f"/images/{group}/" not in n:
                    continue
                days.add(date)
                yield n
                yield n.replace("/images/", "/masks/")
                count -= 1
                if count == 0:
                    break
            assert count == 0, (lo, group, count)


if __name__ == "__main__":
    source.selection = names
    source.main()
