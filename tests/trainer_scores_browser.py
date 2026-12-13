"""Exercise isolated browser storage only; never creates a game or DB record."""
import json
from pathlib import Path
import sys
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
URL = sys.argv[1] if len(sys.argv) > 1 else (ROOT / "trainer/index.html").as_uri()
old = {"v": 1, "score": 1234, "answered": 120, "correct": 100, "streak": 9, "bestStreak": 12,
       "stages": {"open": {"n": 60, "ok": 50}, "vsopen": {"n": 60, "ok": 50}},
       "spots": {"example": {"n": 5, "ok": 4}}, "review": [], "settings": {"ante": "none", "sound": False}}

with sync_playwright() as p:
    browser = p.chromium.launch(channel="chrome")
    for width in (1400, 390, 320):
        page = browser.new_page(viewport={"width": width, "height": 900})
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.goto(URL)
        page.evaluate("p=>localStorage.setItem(KEY,JSON.stringify(p))", old)
        page.reload()
        assert page.evaluate("prog.legacyScore") == 1234
        assert page.locator("#legacy-score-note").is_visible()
        assert page.locator(".stage-score").count() == 8
        page.locator('[data-stage="open"] .chip').first.click()
        assert page.locator("#score").inner_text() == "0"
        page.evaluate("answer(Ranges.bestActions(q.rule)[0])")
        assert page.locator("#score").inner_text() == "105"
        page.locator("#home-btn").click()
        page.locator('[data-stage="push"] .chip').first.click()
        assert page.locator("#score").inner_text() == "0"
        assert page.locator("#streak").inner_text() == "0"
        page.evaluate("answer(Ranges.bestActions(q.rule)[0])")
        assert page.locator("#score").inner_text() == "105"
        assert page.evaluate("prog.stages.open.score===105 && prog.score===1444")
        before = page.evaluate("JSON.stringify(prog)")
        page.once("dialog", lambda d: d.dismiss())
        page.locator("#stage-score-reset").click()
        assert page.evaluate("JSON.stringify(prog)") == before
        page.once("dialog", lambda d: d.accept())
        page.locator("#stage-score-reset").click()
        assert page.locator("#score").inner_text() == "0"
        assert page.evaluate("prog.stages.open.score===105 && prog.stages.push.n===1 && prog.score===1339")
        page.reload()
        assert page.evaluate("prog.score===1339 && prog.legacyScore===1234 && prog.stages.open.score===105 && prog.stages.push.score===0")
        history = page.evaluate("JSON.stringify({n:prog.answered,ok:prog.correct,spots:prog.spots,review:prog.review,settings:prog.settings})")
        page.locator("#score-settings-open").click()
        assert page.locator("#score-reset-scope option").count() == 10
        page.select_option("#score-reset-scope", "open")
        page.once("dialog", lambda d: d.accept())
        page.locator("#reset-scores").click()
        assert page.evaluate("prog.score===1234 && prog.stages.open.score===0")
        page.select_option("#score-reset-scope", "all")
        page.once("dialog", lambda d: d.accept())
        page.locator("#reset-scores").click()
        assert page.evaluate("prog.score===0 && prog.legacyScore===0 && prog.bestStreak===0")
        assert page.evaluate("Core.isUnlocked(prog,Core.STAGES.find(s=>s.id==='push'))")
        assert page.evaluate("JSON.stringify({n:prog.answered,ok:prog.correct,spots:prog.spots,review:prog.review,settings:prog.settings})") == history
        page.locator("#settings-close").click()
        assert not page.locator("#legacy-score-note").is_visible()
        assert page.evaluate("document.documentElement.scrollWidth<=innerWidth+1")
        if width == 390:
            out = ROOT / "tests/shots"
            out.mkdir(exist_ok=True)
            page.screenshot(path=str(out / "trainer-type-scores.png"))
        page.reload()
        assert page.evaluate("prog.score===0 && prog.stages.open.n===61")
        page.locator("#settings-open").click()
        page.once("dialog", lambda d: d.accept())
        page.locator("#reset").click()
        assert page.evaluate("prog.answered===0 && Object.keys(prog.stages).length===0 && prog.score===0 && q===null && stageId===null && prog.settings.sound===false")
        assert page.locator("#score").inner_text() == "0"
        page.reload()
        assert page.evaluate("prog.answered===0 && prog.score===0")
        assert not errors, errors
        print(f"PASS {width}px: migration, separate scores/streaks, cancel/type/all resets, mastery preserved, full reset, reload")
        page.close()
    browser.close()
