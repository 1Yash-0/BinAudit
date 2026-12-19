"""Call the public Gradio overlay endpoint without cookies or an access token."""

import argparse
from io import BytesIO
import json
import re
from urllib.parse import urlsplit
from urllib.request import Request, urlopen

from PIL import Image


def verify(base_url):
    root = base_url.rstrip("/")
    endpoint = f"{root}/gradio_api/call/overlay"
    request = Request(endpoint, data=b'{"data":[]}', headers={"Content-Type": "application/json"})
    with urlopen(request, timeout=60) as response:
        event_id = json.load(response)["event_id"]
    with urlopen(f"{endpoint}/{event_id}", timeout=90) as response:
        event = ""
        for raw_line in response:
            line = raw_line.decode("utf-8").strip()
            if line.startswith("event:"):
                event = line.removeprefix("event:").strip()
            if event == "error":
                raise RuntimeError("Gradio returned an inference error.")
            if event == "complete" and line.startswith("data:"):
                output, status = json.loads(line.removeprefix("data:"))
                break
        else:
            raise RuntimeError("Gradio closed the stream before returning an overlay.")
    if not re.fullmatch(r"CPUExecutionProvider \| [1-9]\d* masks? \| \d+ ms", status):
        raise RuntimeError(f"Expected a non-empty CPU overlay, got {status!r}.")
    path = urlsplit(output["url"]).path
    if not path.startswith("/"):
        raise RuntimeError("Gradio did not supply an overlay file path.")
    with urlopen(f"{root}{path}", timeout=30) as response:
        with Image.open(BytesIO(response.read())) as image:
            image.verify()
            if image.format != "PNG":
                raise RuntimeError(f"Expected PNG overlay, got {image.format}.")
            width, height = image.size
    print(f"{status} | PNG {width}x{height}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("base_url", help="Public hf.space URL or local Gradio origin.")
    verify(parser.parse_args().base_url)
