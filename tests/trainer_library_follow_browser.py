"""Isolated browser checks for follow-up charts. Optional argument is the deployed trainer URL."""
from pathlib import Path
import sys
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
URL = sys.argv[1] if len(sys.argv) > 1 else (ROOT/'trainer/index.html').as_uri()
OUT = ROOT / 'tests/shots'
OUT.mkdir(exist_ok=True)

with sync_playwright() as pw:
    browser = pw.chromium.launch(channel='chrome')
    for width in (1366, 390, 320):
        page = browser.new_page(viewport={'width':width,'height':900},has_touch=width<600,is_mobile=width<600)
        errors = []
        page.on('pageerror',lambda e:errors.append(str(e)))
        page.set_default_timeout(5000)
        page.goto(URL)
        page.click('#library-open')
        def choose(spot,stack):
            page.select_option('#library-spot',spot)
            page.select_option('#library-stack',str(stack))
        def view(key):
            page.click(f'[data-path="{key}"]')
            assert page.locator('#library-grid button').count()==169
            assert page.locator('#library').evaluate("el=>el.scrollWidth<=el.clientWidth")
        def count(action):
            return page.locator(f'#library-combos [data-action={action}] strong').inner_text()
        choose('open/openraising_40_100bb/utg2',48)
        view('raise-vs_raise-ip')
        assert [count(a) for a in ['value4','bluff4','call','fold','unknown']]==['12','12','64','76','32']
        assert '24콤보' in page.inner_text('#library-follow-note')
        assert '32.7%' in page.inner_text('#library-combos [data-action=call]')
        page.locator('#library-grid .bluff4').first.click()
        assert '블러프 4벳' in page.inner_text('#library-detail')
        page.locator('#library-paths').evaluate("el=>el.scrollIntoView({block:'start'})")
        page.screenshot(path=str(OUT/f'library-response-{width}.png'))
        page.check('#library-infer')
        assert page.locator('#library-grid .inferred').count()>0
        assert count('call')=='78' and count('raise')=='14'
        page.uncheck('#library-infer')
        view('raise-vs_raise-oop')
        assert count('call')=='44'
        view('raise-vs_jam')
        assert count('unknown')=='196' and '명시된 대응이 없어요' in page.inner_text('#library-follow-note')
        view('first')
        assert count('raise')=='196'
        choose('open/openraising_40_100bb/mp',55)
        view('raise-vs_raise-oop')
        page.select_option('#library-ratio','2.8')
        assert count('call')=='88'
        page.select_option('#library-ratio','3')
        assert count('call')=='62'
        view('raise-vs_raise-ip')
        assert not page.locator('#library-ratio').is_visible()
        choose('vs_open/50bbplus/btn_vs_co',100)
        view('raise-vs_raise')
        assert count('call')=='40' and count('fold')=='52' and count('unknown')=='44'
        view('raise-vs_jam')
        assert count('call')=='44'
        choose('vs_open/20bb/bb_vs_co',27)
        assert '100bb 전용 자료는 없어요' in page.inner_text('#library-note')
        assert page.locator('#library-stack option[value="100"]').count()==0
        choose('open/openraising_10_20bb/utg',15)
        assert page.locator('#library-paths button').count()==0
        page.fill('#library-search','no_such_spot')
        assert page.locator('#library-grid button').count()==0
        page.click('#library-close')
        page.evaluate("""() => {
          prog.settings.sound=false;
          startStage('vsopen','50bbplus');
          const spot=DB.byId['vs_open/50bbplus/btn_vs_co'];
          q={...q,spot,villain:'CO',villainLabel:'CO',stack:82,facing:2.3,openSize:2.3,hand:'A2s',cards:['As','2s'],
             rule:Ranges.resolve(spot,'A2s',{stack:82,size:2.3}),choices:spot.choices};
          pendingFollow=Core.makeFollowup(q);
          nextQuestion();
        }""")
        page.click('#play-library-open')
        assert page.locator('[data-path=raise-vs_raise]').get_attribute('aria-pressed')=='true'
        assert page.locator('#library-stack').input_value()=='82'
        assert '폴드' in page.inner_text('#library-detail')
        assert not errors,errors
        print(f'PASS {width}px: IP/OOP, labeled 4-bets, raise sizes, shoves, 100bb, quiz link, chart reset')
        page.close()
    browser.close()
