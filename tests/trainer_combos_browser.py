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
        assert page.locator('#mini-combos .three-bets').count() == 0
        assert page.evaluate("$('mini-combos').getBoundingClientRect().bottom <= $('mini').getBoundingClientRect().top")
        page.locator('#mini-head').scroll_into_view_if_needed()
        assert page.locator('#mini-combos').evaluate('el=>el.getBoundingClientRect().right<=innerWidth')
        if width == 390:
            (ROOT/'tests/shots').mkdir(exist_ok=True)
            page.locator('.side').screenshot(path=str(ROOT/'tests/shots/trainer-combos-above-chart.png'))
        page.evaluate("""() => {
          startStage('vsopen','50bbplus');
          const spot=DB.byId['vs_open/50bbplus/btn_vs_co'];
          q={...q,spot,villain:'CO',villainLabel:'CO',stack:82,facing:2.3,openSize:2.3,hand:'A2s',cards:['As','2s'],
            rule:Ranges.resolve(spot,'A2s',{stack:82,size:2.3}),choices:spot.choices,boundary:false};
          renderQuestion();
        }""")
        assert not page.locator('#feedback').is_visible()
        page.locator('#actions [data-act=raise]').click()
        def check_counts(container, expected):
            panel = page.locator(container+' .three-bets')
            assert panel.locator('dd').evaluate_all('els=>els.map(e=>Number(e.firstChild.data))') == expected
            assert panel.evaluate('el=>el.scrollWidth<=el.clientWidth && el.getBoundingClientRect().right<=innerWidth')
            return panel
        panel = check_counts('#mini-combos', [44,0,52,40])
        assert 'BTN vs CO' in page.locator('#mini-head').inner_text()
        assert 'A2s · 블러프 후보' in panel.inner_text()
        assert page.locator('#mini-combos [data-action=raise] strong').inner_text() == '136'
        page.wait_for_timeout(420)
        if width in (320,390):
            page.locator('.side').screenshot(path=str(ROOT/f'tests/shots/trainer-3bet-{width}.png'))
        panel.locator('summary').press('Enter')
        assert 'A5s, A4s, A3s, A2s' in panel.inner_text()
        panel.locator('summary').press('Space')
        page.locator('#play-library-open').click()
        library = check_counts('#library-combos', [44,0,52,40])
        page.locator('#library-grid button').get_by_text('AA', exact=True).click()
        assert 'AA · 밸류' in library.inner_text()
        page.select_option('#library-stack','65')
        check_counts('#library-combos', [44,0,52,20])
        page.select_option('#library-spot','vs_open/50bbplus/mp_vs_utg')
        page.select_option('#library-stack','82')
        check_counts('#library-combos', [34,0,4,20])
        assert library.locator('[data-group=value] dt').inner_text() == '밸류'
        library.locator('summary').click()
        assert '고정 기준으로 포함한 핸드 · AA, AKs, AKo, KK, QQ' in library.inner_text()
        library.locator('summary').click()
        page.select_option('#library-spot','vs_open/defending/vs_40pct')
        check_counts('#library-combos', [96,66])
        assert page.locator('#library-combos [data-action=call] strong').inner_text() == '672'
        assert page.locator('#library-combos [data-action=raise] strong').inner_text() == '162'
        assert page.evaluate("$('library-combos').getBoundingClientRect().bottom <= $('library-grid').getBoundingClientRect().top")
        assert page.locator('#library-grid button').count() == 169
        page.locator('#library-search').fill('no_such_chart_123')
        assert page.locator('#library-combos').inner_text() == ''
        page.locator('#library-close').click()
        page.evaluate("""() => {
          pendingFollow=Core.makeFollowup(q);
          nextQuestion(); answer('fold');
        }""")
        assert page.evaluate("q.step==='vs4bet'")
        assert page.locator('#mini-combos .three-bets').count() == 0
        assert not errors,errors
        print(f'PASS {width}px: open, BTN vs CO 3bet groups, details, library, stack changes, mixed ranges and 4bet')
        page.close()
    browser.close()
