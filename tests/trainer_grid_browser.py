"""Measure the rendered chart dividers at native Chrome display scales.

uv run --group test --with pillow python tests/trainer_grid_browser.py [trainer URL]
"""
from io import BytesIO
from itertools import groupby
from pathlib import Path
import sys

from PIL import Image
from playwright.sync_api import sync_playwright


ROOT = Path(__file__).resolve().parent.parent
URL = sys.argv[1] if len(sys.argv) > 1 else (ROOT / "trainer/index.html").as_uri()
LINE = (14, 28, 20)


def check_dividers(page, selector, scale):
    chart = page.locator(selector)
    assert chart.locator(":scope > *").count() == 169
    assert chart.locator(".me").inner_text() == "44"
    chart.evaluate("el => el.scrollIntoView({block:'center'})")
    data = chart.screenshot()
    image = Image.open(BytesIO(data)).convert("RGB")
    if scale == 1.6:
        shots = ROOT / "tests/shots"
        shots.mkdir(exist_ok=True)
        (shots / f"trainer-grid-{selector[1:]}.png").write_bytes(data)

    # Full-length runs ignore text, the white selection box and rounded corners.
    for axis, raster in (("x", image), ("y", image.transpose(Image.Transpose.TRANSPOSE))):
        w, h = raster.size
        pixels = raster.load()
        lines = [all(pixels[x, y] == LINE for y in range(5, h - 5)) for x in range(w)]
        widths = [len(list(run)) for match, run in groupby(lines) if match]
        assert len(widths) == 12 and len(set(widths)) == 1, (selector, scale, axis, widths)


with sync_playwright() as pw:
    for scale in (1, 1.25, 1.5, 1.6, 2):
        # Native scaling snaps borders during layout, unlike resampling a viewport.
        browser = pw.chromium.launch(channel="chrome", args=[
            f"--force-device-scale-factor={scale}", "--window-size=1600,1600",
        ])
        page = browser.new_page(no_viewport=True)
        page.goto(URL)
        assert abs(page.evaluate("devicePixelRatio") - scale) < .001
        page.evaluate("""() => {
          prog.settings.sound=false;
          startStage('vsopen','50bbplus');
          const spot=DB.byId['vs_open/50bbplus/btn_vs_co'];
          q={...q,spot,villain:'CO',villainLabel:'CO',stack:82,facing:2.3,openSize:2.3,
            hand:'44',cards:['4s','4c'],rule:Ranges.resolve(spot,'44',{stack:82,size:2.3}),
            choices:spot.choices,boundary:false};
          renderQuestion(); answer('call');
        }""")
        check_dividers(page, "#mini", scale)
        page.locator("#play-library-open").click()
        check_dividers(page, "#library-grid", scale)
        print(f"PASS {scale:g}x: uniform horizontal and vertical lines in both charts")
        browser.close()
