from pathlib import Path

from training.build_prepare import build
from training.prepare_taco import polygon, settings


def test_mapping():
    names, mapping = settings()
    assert len(names) == 12
    assert len(mapping) == 60
    for value in mapping.values():
        assert value is None or (type(value) is int and 0 <= value <= 11)


def test_kernel_matches_repo():
    assert Path("training/kaggle_prepare/prepare_taco.py").read_text(encoding="utf-8") == build()


def test_polygon():
    assert not polygon([[0, 1, 2, 3]], 10, 20)
    result = polygon([[-1, 0, 15, 0, 5, 30]], 10, 20)
    assert list(map(float, result.split())) == [0, 0, 1, 0, 0.5, 1]
