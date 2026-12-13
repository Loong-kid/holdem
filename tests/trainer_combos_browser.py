"""Verify combo counts are above the chart, including the reported UTG+2 48bb spot."""
from pathlib import Path
import sys
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
URL = sys.argv[1] if len(sys.argv) > 1 else (ROOT / 'trainer/index.html').as_uri()
with sync_playwright() as p:
    browser = p.chromium.launch(channel='chrome')
    for width in (1400, 390, 320):
        page = browser.new_page(viewport={'width':width,'height':844})
        errors = []
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.goto(URL)
        page.evaluate("""() => {
          prog.settings.sound=false; startStage('open','all');
          const spot=DB.byId['open/openraising_40_100bb/utg2'];
          q={...q,spot,stack:48,hand:'Q2s',cards:['Qs','2s'],
            rule:Ranges.resolve(spot,'Q2s',{stack:48}),choices:spot.choices,boundary:false};
          renderQuestion(); answer('fold');
        }""")
        assert page.locator('#mini-combos [data-action=raise] strong').inner_text() == '196'
        assert page.locator('#mini-combos [data-action=raise] small').inner_text() == '14.8%'
        assert page.locator('#mini-combos [data-action=fold] strong').inner_text() == '1,130'
        assert page.evaluate("$('mini-combos').getBoundingClientRect().bottom <= $('mini').getBoundingClientRect().top")
        page.locator('#mini-head').scroll_into_view_if_needed()
        assert page.locator('#mini-combos').evaluate('el=>el.getBoundingClientRect().right<=innerWidth')
        if width == 390:
            (ROOT/'tests/shots').mkdir(exist_ok=True)
            page.locator('.side').screenshot(path=str(ROOT/'tests/shots/trainer-combos-above-chart.png'))
        page.locator('#play-library-open').click()
        page.select_option('#library-spot','vs_open/defending/vs_40pct')
        assert page.locator('#library-combos [data-action=call] strong').inner_text() == '672'
        assert page.locator('#library-combos [data-action=raise] strong').inner_text() == '162'
        assert page.evaluate("$('library-combos').getBoundingClientRect().bottom <= $('library-grid').getBoundingClientRect().top")
        assert page.locator('#library-grid button').count() == 169
        page.locator('#library-search').fill('no_such_chart_123')
        assert page.locator('#library-combos').inner_text() == ''
        assert not errors,errors
        print(f'PASS {width}px: UTG+2 48bb 196 raise/1130 fold; feedback and library counts above charts; call/3bet labels retained')
        page.close()
    browser.close()
