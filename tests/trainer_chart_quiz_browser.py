"""Isolated chart quiz browser checks. Optional argument is the deployed trainer URL."""
from pathlib import Path
import sys
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
URL = sys.argv[1] if len(sys.argv) > 1 else (ROOT / 'trainer/index.html').as_uri()
OUT = ROOT / 'tests/shots'
OUT.mkdir(exist_ok=True)

with sync_playwright() as p:
    browser = p.chromium.launch(channel='chrome')
    for width, height in [(1366, 800), (390, 844), (320, 690)]:
        mobile = width < 600
        page = browser.new_page(viewport=dict(width=width, height=height), is_mobile=mobile, has_touch=mobile)
        page.set_default_timeout(4500)
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.goto(URL)
        page.evaluate("prog.settings.sound=false")
        assert page.locator('#draw-positions [aria-pressed=true]').inner_text() == '전체'
        assert page.locator('#draw-stack').input_value() == 'all'
        page.select_option('#draw-stack', '48')
        page.click('#draw-start')
        assert not page.locator('#play-library-open').is_visible()
        assert page.locator('#draw-grid button').count() == 169
        assert page.locator('#draw-submit').is_disabled()
        assert page.locator('#draw-bb').inner_text() == '유효 48bb'
        assert page.locator('#draw-result').inner_text() == ''
        hero = page.locator('#draw-hero').inner_text()
        toggle = page.locator('#draw-toggle-targets')
        targets = page.locator('#draw-seats b')
        def toggle_hint():
            toggle.tap() if mobile else toggle.click()
        assert targets.count() == 0 and toggle.get_attribute('aria-expanded') == 'false'
        def cell(hand):
            return page.locator(f'#draw-grid [data-hand="{hand}"]')
        def point(hand):
            box = cell(hand).bounding_box()
            return dict(x=box["x"]+box["width"]/2, y=box["y"]+box["height"]/2)
        def drag(a, b):
            if mobile:
                session = page.context.new_cdp_session(page)
                for event, points in [('touchStart',[point(a)]), ('touchMove',[point(b)]), ('touchEnd',[])]:
                    session.send('Input.dispatchTouchEvent',dict(type=event,touchPoints=points))
                session.detach()
            else:
                page.mouse.move(**point(a))
                page.mouse.down()
                page.mouse.move(**point(b))
                page.mouse.up()
        def count():
            return page.locator('#draw-grid .picked').count()
        drag("AA","ATs")
        assert count() == 5
        assert '22콤보' in page.locator('#draw-selected').inner_text()
        toggle_hint()
        assert toggle.get_attribute('aria-expanded') == 'true'
        assert targets.all_text_contents() == ['152','172','196','250','338','430','622']
        target = page.locator('#draw-seats [aria-current] b').inner_text()
        assert page.evaluate("prog.answered===0 && prog.score===0 && document.documentElement.scrollWidth<=innerWidth")
        page.screenshot(path=str(OUT / f"open-targets-{width}.png"),full_page=True)
        toggle_hint()
        assert count() == 5 and targets.count() == 0
        drag("AKs","AJs")
        assert count() == 2
        page.click('#draw-undo')
        assert count() == 5
        page.click('#draw-clear')
        assert count() == 0
        page.click('#draw-undo')
        assert count() == 5
        if mobile:
            cell("AA").tap()
        else:
            cell("AA").click()
        assert count() == 4
        cell("AA").press("Space")
        assert count() == 5
        page.click('#draw-clear')
        # Select the chart using the source data independently of the quiz grader.
        page.evaluate("""() => {
          const hero = $('draw-hero').textContent;
          const spot = Core.stageSpots(DB,'open','40_100').find(s => Core.POS_LABEL[s.hero] === hero);
          for (const c of $('draw-grid').children) {
            const hand = c.dataset.hand;
            if ((Ranges.resolve(spot,hand,{stack:48}).act.raise && hand!=='AA') || hand==='72o') c.click();
          }
        }""")
        toggle_hint()
        page.click('#draw-submit')
        assert f'정답 {target}콤보' in page.locator('#draw-result').inner_text()
        assert '82 / 100점' in page.locator('#draw-result').inner_text()
        assert '오차 18콤보' in page.locator('#draw-result').inner_text()
        assert cell("AA").get_attribute('class') == 'missing'
        assert cell("72o").get_attribute('class') == 'extra'
        assert cell("AKs").get_attribute('class') == 'hit'
        assert cell('AA').is_disabled()
        page.evaluate("$('draw-submit').click()")
        assert page.evaluate("prog.stages.openChart.score===82 && prog.answered===1 && prog.review.length===0")
        page.wait_for_timeout(410)
        assert page.evaluate("document.documentElement.scrollWidth<=innerWidth")
        page.screenshot(path=str(OUT / f"open-chart-{width}.png"),full_page=True)
        page.click('#draw-next')
        assert targets.count() == 0 and toggle.get_attribute('aria-expanded') == 'false'
        assert page.locator('#draw-hero').inner_text() != hero
        assert page.locator('#draw-bb').inner_text() == '유효 48bb'
        assert count() == 0 and page.locator('#draw-grid button:disabled').count() == 0
        page.click('#home-btn')
        page.reload()
        assert page.locator('#draw-stack').input_value() == '48'
        assert '82점' in page.locator('#draw-stats').inner_text()
        page.select_option('#draw-stack','10')
        page.click('#draw-start')
        toggle_hint()
        assert targets.all_text_contents() == ['54','54','70','72','76','30','34']
        page.click('#home-btn')
        page.select_option('#draw-scope','all')
        page.click('#draw-start')
        assert targets.count() == 0
        toggle_hint()
        assert targets.all_text_contents() == ['148','152','184','224','294','450','530']
        page.evaluate("""() => {
          const hero = $('draw-hero').textContent;
          const spot = Core.stageSpots(DB,'open','10_20').find(s => Core.POS_LABEL[s.hero] === hero);
          for (const c of $('draw-grid').children) {
            if (!Ranges.resolve(spot,c.dataset.hand,{stack:10}).act.fold) c.click();
          }
        }""")
        page.click('#draw-submit')
        assert page.evaluate("prog.stages.openChart.score===182 && prog.stages.openChart.ok===1")
        page.once('dialog',lambda d:d.accept())
        page.click('#stage-score-reset')
        assert page.evaluate("prog.stages.openChart.score===0 && prog.stages.openChart.n===2")
        page.click('#home-btn')
        page.select_option('#draw-stack','all')
        page.click('#draw-start')
        assert '전체 섞기' in page.locator('#draw-mode').inner_text()
        page.click('#home-btn')
        def choose(pos):
            button = page.locator(f'#draw-positions [data-pos="{pos}"]')
            button.tap() if mobile else button.click()
        choose('BTN')
        assert page.locator('#draw-position-status').inner_text() == 'BTN 고정'
        page.select_option('#draw-stack','100')
        page.click('#draw-start')
        assert page.locator('#draw-hero').inner_text() == 'BTN'
        cell('AA').click()
        page.click('#draw-submit')
        page.click('#draw-next')
        assert page.locator('#draw-hero').inner_text() == 'BTN'
        assert page.locator('#draw-bb').inner_text() == '유효 100bb'
        page.click('#home-btn')
        page.reload()
        assert page.locator('#draw-positions [aria-pressed=true]').inner_text() == 'BTN'
        choose('CO')
        assert page.locator('#draw-position-status').inner_text() == '2개 섞기'
        assert page.evaluate("document.documentElement.scrollWidth<=innerWidth")
        page.screenshot(path=str(OUT / f"draw-positions-{width}.png"))
        page.select_option('#draw-stack','20-39')
        page.click('#draw-start')
        first = page.locator('#draw-hero').inner_text()
        toggle_hint()
        assert targets.count() == 7
        cell('AA').click()
        page.click('#draw-submit')
        page.click('#draw-next')
        assert {first,page.locator('#draw-hero').inner_text()} == {'CO','BTN'}
        assert targets.count() == 0
        page.click('#home-btn')
        choose('all')
        choose('UTG1')
        assert page.locator('#draw-position-status').inner_text() == 'UTG+1 고정'
        choose('UTG1')
        assert page.locator('#draw-positions [aria-pressed=true]').inner_text() == '전체'
        page.locator('[data-stage=open] .chip').first.click()
        assert page.locator('#actions').is_visible() and page.locator('#play-library-open').is_visible()
        assert not page.locator('#draw-play').is_visible()
        assert not errors, errors
        print(f"PASS {width}px: single/multiple/all seats, saved filter, hints, paint/erase, grading, reset and exit")
        page.close()
    browser.close()
