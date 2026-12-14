from pathlib import Path
from types import SimpleNamespace
import shutil
from training.kaggle_train import train as t

def test_sources(tmp_path, monkeypatch):
    monkeypatch.chdir(tmp_path)
    root = Path('input') / t.PREPARE_SLUG / 'taco_yolo'
    root.mkdir(parents=True)
    config = root / 'data_taco.yaml'
    config.write_text('names: []')
    assert t.find_data(Path('input')) == config
    monkeypatch.setattr(t, 'USE_DATASET', True)
    dataset = Path('input') / 'datasets' / 'owner' / t.DATASET_SLUG
    dataset.mkdir(parents=True)
    shutil.make_archive(str(dataset / 'taco_yolo'), 'zip', root)
    assert t.find_data(Path('input')).read_text() == 'names: []'


def test_metrics_and_budget(monkeypatch):
    metric = SimpleNamespace(map50=0.5, map=0.3, ap_class_index=[1], ap50=[0.5])
    report = t.metrics_dict(SimpleNamespace(box=metric, seg=metric), {0:'a', 1:'b'})
    assert report['mask_ap50_per_class'] == {'a':None, 'b':0.5}
    trainer = SimpleNamespace(epoch=0, stop=False)
    monkeypatch.setattr(t, 'monotonic', lambda: t.START + 28790)
    t.epoch_start(trainer)
    monkeypatch.setattr(t, 'monotonic', lambda: t.START + 28798)
    t.epoch_end(trainer)
    assert trainer.stop
