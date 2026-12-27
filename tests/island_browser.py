"""Run with Python Playwright and Chromium. No game or network required."""
import json
import subprocess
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
    # Simulate OS clipboard permission without disturbing the real clipboard.
    clipboard_stub="""() => {
      Object.defineProperty(navigator,'clipboard',{value:{
        write:async ([item])=>{window.copied=await item.getType('image/png')}
      }});
    }"""
    page.evaluate(clipboard_stub)
    page.add_init_script("("+clipboard_stub+")()")
    page.click('#reportCopy')
    page.wait_for_function("window.copied?.type==='image/png'")
    assert '未附畫面' in page.inner_text('#reportStatus')
    assert page.input_value('#actual')=='race'
    with page.expect_download() as download:
        page.click('#reportData')
    report=json.loads(download.value.path().read_text(encoding='utf-8'))
    assert report['capture'] is None and report['preference']=='race'
    assert report['advice']['best']['id']=='island'
    assert 'note' not in report['turn']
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
    page.select_option('#reportKind',label='辨識錯誤')
    page.click('#reportCopy')
    page.wait_for_selector('#reportData')
    assert '已附預覽畫面' in page.inner_text('#reportStatus')
    assert page.evaluate("""async () => {
      const img=await createImageBitmap(copied);
      return img.width===1560 && img.height===1280
    }""")
    page.fill('#read-heads','3')
    with page.expect_download() as download:
        page.click('#reportData')
    report=json.loads(download.value.path().read_text(encoding='utf-8'))
    cap=report['capture']
    assert report['kind']=='辨識錯誤' and report['preference'] is None
    assert cap['raw']['stats'][0]==835 and cap['raw']['heads'] is None
    assert cap['reviewed']['heads']=='4' and cap['slot']=='2'
    assert cap['frame'].startswith('data:image/png;base64,')
    assert report['turn']['trains'][2]['pt']==28
    page.click('#reportForget')
    assert not page.is_visible('#reportFiles')
    # A failed send must preserve the exact snapshot, not read the next frame on retry.
    page.evaluate("""() => {
      window.sent=[];
      window.IslandDelivery={destination:()=> '測試收件區',send:async snapshot=>{
        sent.push([snapshot.attach,snapshot.report.capture.reviewed.heads]);
        if(sent.length===1) throw new Error('offline');
        return 'TEST-123';
      }};
      dispatchEvent(new Event('reportdestination'));
    }""")
    page.click('#reportCopy')
    page.wait_for_selector('#reportRetry')
    page.fill('#read-heads','2')
    page.click('#reportRetry')
    assert 'TEST-123' in page.inner_text('#reportStatus')
    assert page.evaluate('sent')==[[False,'3'],[False,'3']]
    page.check('#reportImage')
    page.click('#reportCopy')
    page.wait_for_function("sent.length===3")
    assert page.evaluate("sent[2]")==[True,'2']
    page.evaluate("""() => {
      delete window.IslandDelivery;
      dispatchEvent(new Event('reportdestination'));
    }""")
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
    assert page.get_by_text('凍結畫面',exact=True).is_visible()
    page.evaluate("window.repaint=setInterval(()=>paint('628'),100)")
    try:
        page.wait_for_function("document.querySelector('#read-stat0').value==='628'")
    except Exception:
        print(page.evaluate("""() => [document.querySelector('#video').currentTime,document.querySelector('#read-stat0').value,document.querySelector('#capture').innerText.slice(0,200)]"""))
        raise
    finally:
        page.evaluate("clearInterval(repaint)")
    assert page.input_value('#i-stats-0')=='835'
    page.set_viewport_size({'width':375,'height':812})
    page.click('#quickReport')
    page.wait_for_selector('#reportData')
    with page.expect_download() as download:
        page.click('#reportData')
    saved=json.loads(download.value.path().read_text(encoding='utf-8'))
    assert saved['capture']['raw']['stats'][0]==628
    assert saved['capture']['source']=='stream' and saved['turn']['stats'][0]==835
    assert page.evaluate("document.documentElement.scrollWidth<=innerWidth")
    page.click('#capture summary')
    page.wait_for_function("track.readyState==='ended'")
    page.evaluate("() => {navigator.clipboard.write=async()=>{throw Error('denied')}}")
    with page.expect_download() as download:
        page.click('#reportCopy')
    assert download.value.suggested_filename.endswith('.png')
    assert download.value.path().read_bytes()[:8]==bytes.fromhex('89504e470d0a1a0a')
    assert '未附畫面' in page.inner_text('#reportStatus')
    assert '下載' in page.inner_text('#reportStatus')
    page.click('#save')
    assert not page.is_visible('#reportFiles')
    print('One-click report, frozen screen data and PNG fallback passed')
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
    # Run the production delivery adapter with local assets and an intercepted relay.
    from urllib.parse import urlsplit
    sent=[]
    endpoint='https://umaspark-island-reports.test.workers.dev/reports'
    def intercept(route):
        req=route.request
        if req.url==endpoint:
            h={'Access-Control-Allow-Origin':'https://healer20021108.github.io',
               'Access-Control-Allow-Methods':'POST','Access-Control-Allow-Headers':'Content-Type'}
            if req.method=='OPTIONS':
                return route.fulfill(status=204,headers=h)
            sent.append(req.post_data_json)
            return route.fulfill(status=201,headers=h,json={'ok':True,'id':'abc012def012'})
        name=Path(urlsplit(req.url).path).name
        if name=='island.html':
            import re
            html=re.sub(r'data-endpoint="[^"]*"',f'data-endpoint="{endpoint}"',(root/name).read_text(encoding='utf8'))
            return route.fulfill(content_type='text/html; charset=utf-8',body=html)
        if name.startswith('island') or name=='styles.css':
            return route.fulfill(path=root/name)
        route.abort()
    page.route('**/*',intercept)
    page.goto('https://healer20021108.github.io/thgindoog/island.html')
    page.click('#demo')
    page.click('#capture summary')
    page.set_input_files('#file',{'name':'game.png','mimeType':'image/png','buffer':base64.b64decode(raw)})
    page.wait_for_selector('#apply')
    assert not sent
    for attach in [False,True]:
        if attach:
            page.check('#reportImage')
        page.click('#reportCopy')
        page.wait_for_function("document.querySelector('#reportStatus').textContent.includes('abc012def012')")
        assert bool(sent[-1]['capture']['frame'])==attach
        assert 'note' not in sent[-1]['turn'] and 'course' not in sent[-1]['turn']
        assert sent[-1]['capture']['raw']['stats'][0]==835
    assert len(sent)==2 and not errors,errors
    # Validate the real browser payload against the deployed module's schema with a fake repository.
    subprocess.run(['node','--input-type=module','-e',"""
        import {handle} from './feedback/worker.mjs';
        import assert from 'node:assert/strict';
        import {readFileSync} from 'node:fs';
        const repo='Healer20021108/umaspark-reports';
        for(const sample of JSON.parse(readFileSync(0,'utf8'))){
          const body=JSON.stringify(sample);
          const response=await handle(new Request('https://example.org/reports',{method:'POST',body,
            headers:{Origin:'https://healer20021108.github.io','Content-Type':'application/json',
              'Content-Length':String(Buffer.byteLength(body))}}),
            {INBOX:repo,REPORT_TOKEN:'fixture',SUBMISSIONS:{limit:async()=>({success:true})}},
            async(url,opts)=>{
              if(opts.method!=='PUT') return Response.json({full_name:repo,private:true,visibility:'private'});
              const saved=JSON.parse(Buffer.from(JSON.parse(opts.body).content,'base64').toString());
              assert.equal(saved.capture.frame,sample.capture.frame);
              assert.equal(saved.capture.raw.stats[0],835);
              assert.equal(saved.suggestion,sample.suggestion);
              return new Response(null,{status:201});
            });
          assert.equal(response.status,201);
        }
    """],cwd=root,input=json.dumps(sent),encoding='utf8',check=True)
    print('Private delivery, no background uploads and optional crop passed')
    browser.close()
