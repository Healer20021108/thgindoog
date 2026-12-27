"""Run with Python Playwright and Chromium. No game or network required."""
from pathlib import Path
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
with sync_playwright() as pw:
    browser = pw.chromium.launch()
    page = browser.new_page()
    page.add_script_tag(path=str(root/'island-vision.js'))
    # A synthetic white score strip, a partly filled energy bar and a blank cell.
    result = page.evaluate("""() => {
      const c=document.createElement('canvas');
      c.width=720; c.height=1280;
      const g=c.getContext('2d');
      g.fillStyle='white'; g.fillRect(0,0,720,1280);
      g.fillStyle='#633925'; g.font='bold 31px Arial';
      g.fillText('928',61,892); g.fillText('2629',601,892);
      g.fillStyle='#4fcdd0'; g.fillRect(233,157,163,13);
      g.fillStyle='#ff6999'; g.fillRect(580,143,110,35);
      g.fillStyle='#006ddc'; g.fillRect(36,920,146,40);
      g.fillStyle='#fff';g.font='bold 26px Arial';g.fillText('12%',110,952);
      g.fillStyle='#1144aa';g.fillRect(21,702,150,36);
      g.font='bold 22px Arial';g.fillStyle='#fff';g.fillText('221',80,728);
      for(const y of [236,350]){
        g.beginPath();g.arc(646,y,45,0,Math.PI*2);
        g.fillStyle='#752229';g.fill();g.strokeStyle='#fff';g.lineWidth=3;g.stroke();
      }
      return IslandVision.read(c);
    }""")
    assert result['stats']==[928,None,None,None,None,2629],result
    assert 47<=result['energy']<=53,result
    assert result['heads']==2,result
    assert result['buildGap']==221,result
    assert result['fail']==12 and result['mood']=='best',result
    print("Synthetic image passed",result)
    errors = []
    page.on("pageerror",lambda exc: errors.append(str(exc)))
    page.goto((root/"island.html").as_uri())
    page.set_default_timeout(5000)
    page.click("#demo",timeout=2000)
    assert '島訓' in page.inner_text('#choice')
    page.select_option('#actual','race')
    page.click('#save')
    page.reload()
    assert '參賽' in page.inner_text('#log')
    page.click('#undo')
    assert '島訓' in page.inner_text('#choice')
    import base64
    page.click('#capture summary')
    raw=page.evaluate("""() => {
      const c=document.createElement('canvas'); c.width=720; c.height=1280;
      const g=c.getContext('2d');
      g.fillStyle='white'; g.fillRect(0,0,720,1280);
      g.fillStyle='#633925';g.font='bold 31px Arial';g.fillText('835',61,892);
      g.fillStyle='#ef8b1d';g.font='bold 26px Arial';g.fillText('+32',610,830);
      return c.toDataURL().split(',')[1];
    }""")
    page.set_input_files('#file',{'name':'game.png','mimeType':'image/png','buffer':base64.b64decode(raw)})
    page.wait_for_selector('#apply',timeout=1800)
    page.select_option('#slot','2')
    page.fill('#i-islandHeads','1')
    page.fill('#read-heads','4')
    page.fill('#read-gain5','32')
    page.fill('#read-buildGap','98')
    assert '力量訓練' in page.inner_text('#previewChoice')
    assert page.input_value('#i-trains-2-pt')=='28'
    page.click('#apply')
    assert page.input_value('#i-toTicket')==''
    page.check('#award')
    page.click('#apply')
    assert page.input_value('#i-toTicket')=='98'
    assert page.input_value('#i-stats-0')=='835'
    assert page.input_value('#i-trains-2-pt')=='32'
    assert page.input_value('#i-stats-1')=='739'
    for width,height in [(375,812),(812,375),(1440,900),(320,680)]:
        page.set_viewport_size({"width":width,"height":height})
        page.emulate_media(reduced_motion='reduce')
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth'),width
        assert page.locator('#choice').is_visible()
    page.set_viewport_size({"width":1280,"height":860})
    page.set_default_timeout(5000)
    # Exercise stream lifecycle without requesting real desktop access.
    page.evaluate("""() => {
      const source=document.createElement('canvas'); source.width=720; source.height=1280;
      const ctx=source.getContext('2d');
      window.paint=value=>{
        ctx.fillStyle='white';ctx.fillRect(0,0,720,1280);
        ctx.fillStyle='#633925';ctx.font='bold 31px Arial';ctx.fillText(value,61,892);
      };
      navigator.mediaDevices.getDisplayMedia=async () => {
        const stream=source.captureStream(10);
        window.track=stream.getVideoTracks()[0];
        requestAnimationFrame(()=>paint('828'));
        return stream;
      };
    }""")
    page.click('#share')
    page.wait_for_function("document.querySelector('#read-stat0').value==='828'")
    page.get_by_text('連續預覽',exact=True).click()
    page.evaluate("window.repaint=setInterval(()=>paint('628'),100)")
    try:
        page.wait_for_function("document.querySelector('#read-stat0').value==='628'")
    except Exception:
        print(page.evaluate("""() => [document.querySelector('#video').currentTime,document.querySelector('#read-stat0').value,document.querySelector('#capture').innerText.slice(0,200)]"""))
        raise
    finally:
        page.evaluate("clearInterval(repaint)")
    assert page.input_value('#i-stats-0')=='835'
    page.click('#capture summary')
    page.wait_for_function("track.readyState==='ended'")
    print('Capture review and stream shutdown passed')
    page.goto((root/'index.html').as_uri())
    page.evaluate("localStorage.setItem('umaspark_tour_done_v1','1')")
    page.reload()
    for width in [375,768,1024,1280]:
        page.set_viewport_size({'width':width,'height':812})
        link=page.locator('a.coach-link:visible')
        assert link.count()==1,width
        box=link.bounding_box()
        assert box['x']>=0 and box['x']+box['width']<=width,width
    page.click('a.coach-link:visible')
    assert page.url.endswith('island.html')
    assert not errors,errors
    print('Navigation and history passed')
    browser.close()
