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
    # A movable two-line status panel with smaller cap values below the actual
    # stats. The meter and status strip can move by different distances.
    panels=page.evaluate("""() => {
      const c=document.createElement('canvas');
      c.width=720; c.height=1280;
      const g=c.getContext('2d',{willReadFrequently:true});
      function panel(y,barY,home,fill) {
        g.fillStyle='white';g.fillRect(0,0,720,1280);
        g.fillStyle='#6ab9b6';g.fillRect(26,y-26,668,26);
        g.fillStyle='#4bb4ef';g.fillRect(230,barY-10,fill,20);
        for(const [i,x] of [73,187,301,414,527,610].entries()) {
          g.font='bold 28px Arial';g.fillStyle='#90512d';
          g.fillText(String([139,141,117,117,108,300][i]),x,y+(i===5?36:25));
          if(i<5) {
            g.font='bold 18px Arial';
            g.fillText('1875',x,y+47);
          }
        }
        g.fillStyle='#773344';g.beginPath();g.arc(646,y-625,45,0,Math.PI*2);g.fill();
        if(home) {
          g.fillStyle='#8ab832';g.fillRect(50,y+150,140,36);
          g.fillStyle='#3380ce';g.fillRect(250,y+150,220,36);
          g.fillStyle='#54d7df';g.fillRect(535,y+150,128,36);
        } else {
          g.fillStyle='#ef8b1d';g.font='bold 26px Arial';g.fillText('+32',610,y-31);
        }
        return IslandVision.inspect(c);
      }
      return [panel(873,186,true,276),panel(901,214,true,138),panel(860,161,false,138)];
    }""")
    for i,panel in enumerate(panels):
        assert panel['aligned'] and panel['home']==(i<2),panel
        assert panel['data']['stats']==[139,141,117,117,108,300],panel
        assert panel['data']['energy']==[100,50,50][i],panel
        # Guides hug the digits they read, below the header and above the cap row.
        for n,left in enumerate([73,187,301,414,527,610]):
            x,y,w,h,read=panel['boxes'][n]
            assert read and left-4<=x<=left+4 and 18<=h<=28,panel
            assert 0<=y-[873,901,860][i]-(11 if n==5 else 0)<=9,panel
        if i<2:
            assert panel['data']['heads'] is None and panel['data']['fail'] is None,panel
            assert panel['data']['gains']==[None]*6 and len(panel['boxes'])==12,panel
        else:
            assert panel['data']['heads']==1 and panel['data']['gains'][5]==32,panel
    print("Anchored status panel, title offsets, caps, meter and home/training modes passed")
    # Regular and island training use different failure labels, which follow the
    # selected button. Badges, a boosted-gain arrow and specks must not leak in.
    training=page.evaluate("""() => [[106,57,151,39,21,25],[358,57,151,39,21,25],[68,77,121,34,18,22],[534,77,121,34,18,22]].map(
      ([center,dy,w,h,label,size])=>{
        const c=document.createElement('canvas');c.width=720;c.height=1280;
        const g=c.getContext('2d',{willReadFrequently:true}),y=875;
        g.fillStyle='#a83048';g.fillRect(0,0,720,1280);
        g.lineJoin='round';g.lineWidth=8;g.strokeStyle='#fff';g.fillStyle='#ee8a38';
        g.font='900 28px Arial';g.textAlign='center';
        for(const [text,x] of [['+26',82],['+8',306],['+28',645]]) {
          g.strokeText(text,x,y-29);g.fillText(text,x,y-29);
        }
        g.fillStyle='#50b0a4';g.fillRect(26,y-26,668,26);
        g.fillStyle='#fff';g.fillRect(26,y,562,52);g.fillRect(596,y,98,52);
        [1360,782,993,880,762].forEach((v,i)=>{
          const x=26+i*111.5;
          g.textAlign='left';g.fillStyle='#e890a8';g.font='900 38px Arial';g.fillText('B',x+2,y+42);
          g.textAlign='right';g.fillStyle=v>1200?'#c8963c':'#7a4a30';g.font='bold 27px Arial';g.fillText(v,x+110,y+25);
          g.font='bold 17px Arial';g.fillText('/'+[1881,1714,1725,1624,1301][i],x+110,y+46);
        });
        g.fillStyle='#7a4a30';g.fillRect(100,y+8,6,1);
        g.textAlign='center';g.font='bold 30px Arial';g.fillText('3165',645,y+36);
        g.fillStyle='#1e8ce8';g.beginPath();g.roundRect(center-w/2,y+dy,w,h,17);g.fill();
        g.fillStyle='#fff';g.textAlign='left';g.font=`bold ${label}px sans-serif`;g.fillText('失敗率',center-w*0.44,y+dy+h*0.7);
        g.textAlign='center';g.font=`bold ${size}px Arial`;g.fillText('12%',center+w*0.23,y+dy+h*0.73);
        g.fillStyle='#fff';g.fillRect(222,170,316,32);g.fillStyle='#666';g.fillRect(228,175,304,22);
        g.fillStyle='#4bb4ef';g.fillRect(228,175,152,22);
        return {center,w,...IslandVision.inspect(c)};
      })""")
    for panel in training:
        data=panel['data']
        assert data['stats']==[1360,782,993,880,762,3165],panel
        assert data['caps']==[1881,1714,1725,1624,1301],panel
        assert data['gains']==[26,None,8,None,None,28],panel
        assert data['fail']==12 and 48<=data['energy']<=52,panel
        x,_,w,_,read=panel['boxes'][-1]
        assert read and panel['center']-4<=x and x+w<=panel['center']+panel['w']/2,panel
    print("Regular and island labels, maximum energy, badges and gains passed")
    missing=page.evaluate("""() => {
      const c=document.createElement('canvas');c.width=720;c.height=1280;
      const g=c.getContext('2d');
      g.fillStyle='#69c9ed';g.fillRect(232,158,94,7);
      return IslandVision.read(c);
    }""")
    assert missing['energy'] is None and missing['heads'] is None,missing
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
    page.fill('#read-cap0','840')
    page.click('#apply')
    assert page.input_value('#i-caps-0')=='840'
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
