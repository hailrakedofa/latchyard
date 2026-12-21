"""Run the distributed file in offline Chromium. Optional axe and artifacts are local."""
import argparse, csv, io, json, os, re, shutil, subprocess
from copy import deepcopy
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT=Path(__file__).resolve().parents[1]
parser=argparse.ArgumentParser()
parser.add_argument('--html',type=Path,default=ROOT/'Latchyard.html')
parser.add_argument('--screenshot',type=Path)
parser.add_argument('--pdf',type=Path)
args=parser.parse_args()
sample=json.loads((ROOT/'examples/harbor-handover.json').read_text())
checks=0
scans=0

def check(condition,label):
    global checks
    assert condition,label
    checks+=1

def val(page,s):
    return page.locator(s).inner_text()

def scan(page,label):
    global scans
    if not os.environ.get('LATCH_AXE'): return
    page.evaluate(Path(os.environ['LATCH_AXE']).read_text())
    res=page.evaluate("axe.run({runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21aa']}})")
    violations=[(v['id'],[n['target'] for n in v['nodes']]) for v in res['violations']]
    check(not violations,f'{label}: {violations}')
    scans+=1

def dl(page,node,name):
    with page.expect_download() as result: page.locator(node).click()
    f=result.value
    check(f.suggested_filename==name,'download '+name)
    return Path(f.path()).read_text()

def modal(page):
    page.locator('#open').click()
    check(page.locator('#editor').is_visible(),'open editor')

def paste(page,data):
    if not page.locator('#editor').is_visible(): modal(page)
    page.locator('#jsontext').fill(data if isinstance(data,str) else json.dumps(data))
    page.locator('#apply').click()

def choose(page,name,raw):
    modal(page)
    page.locator('#jsonfile').focus()
    with page.expect_file_chooser(timeout=8000) as ch: page.locator('#jsonfile').click()
    ch.value.set_files({'name':name,'mimeType':'application/json','buffer':raw.encode()})
    page.get_by_text('Loaded '+name+'.',exact=False).wait_for()
    page.locator('#apply').click()

with sync_playwright() as p:
    cfg={'headless':True,'args':['--no-sandbox','--disable-dev-shm-usage','--disable-gpu']}
    if os.environ.get('LATCH_CHROMIUM'): cfg['executable_path']=os.environ['LATCH_CHROMIUM']
    b=p.chromium.launch(**cfg)
    ctx=b.new_context(viewport={'width':1360,'height':1000},offline=True,accept_downloads=True,locale='en-GB',timezone_id='America/Los_Angeles')
    url=args.html.resolve().as_uri()
    errors=[];remote=[]
    def watch(pg):
        pg.on('pageerror',lambda err:errors.append(str(err)))
        pg.on('request',lambda req:remote.append(req.url) if req.url.startswith(('http:','https:')) else None)
    ctx.on('page',watch)
    pg=ctx.new_page();pg.goto(url)
    check(pg.title().startswith('Latchyard'),'file opens')
    check([val(pg,'#'+i) for i in ('desk-title','later','absorbed','last')]==['Harbor handover','2','1','11:20'],'real default propagation')
    check(val(pg,'#held')=='+1h 30m','hold shown')
    check(val(pg,'#detail-title')=='Open route','example selected')
    check(val(pg,'#state-tag')=='Predecessor pending','blocked at inspection')
    check('timer is Ready' in val(pg,'#explain') and '11:00 UTC' in val(pg,'#explain'),'why gate closed')
    check('09:15 UTC' in val(pg,'#detail-grid'),'timer vs execution')
    check(pg.locator('.track').count()==5 and pg.locator('.run').count()==5,'tracks and run order')
    check([t.inner_text() for t in pg.locator('.run b').all()]==['Refresh mirror','Publish registry','Open route','Release notice','Seal archive'],'safe same-second order')
    scan(pg,'desktop default')
    if args.screenshot:
        args.screenshot.parent.mkdir(parents=True,exist_ok=True)
        pg.locator('.desk').screenshot(path=str(args.screenshot),type='jpeg',quality=90)
    pg.locator('#baseline').click()
    check(val(pg,'#later')=='0' and pg.locator('#hold').input_value()=='0','restore baseline')
    check(val(pg,'#state-tag')=='Simulated done','baseline was done at 10:15')
    pg.locator('#sample-slip').click()
    check(val(pg,'#later')=='2','restore 90-minute slip')
    pg.locator('#jump-gate').click()
    check(val(pg,'#detail-id')=='registry' and val(pg,'#state-tag')=='Executor pending','inspect parent')
    check(pg.evaluate('document.activeElement.id')=='detail-title','predecessor focus')
    pg.locator('[data-id="open-route"]').click()
    pg.locator('#at').fill('2026-05-04T10:59:59');pg.locator('#jump').click()
    check(val(pg,'#state-tag')=='Predecessor pending','one second before handoff')
    pg.locator('#at').fill('2026-05-04T11:00');pg.locator('#at').press('Enter')
    check(val(pg,'#state-tag')=='Simulated done','exact second handoff')
    check('11:00 UTC' in val(pg,'#cursor-stamp'),'UTC insensitive to device timezone')
    pg.locator('#at').fill('2026-01-01T00:00');pg.locator('#jump').click()
    check(pg.locator('#time-error').is_visible() and val(pg,'#state-tag')=='Simulated done','invalid cursor stays put')
    pg.locator('#cursor').focus();pg.keyboard.press('Home')
    check(val(pg,'#state-tag')=='Not queued','keyboard scrub before queue')
    pg.keyboard.press('End');check(val(pg,'#state-tag')=='Simulated done','keyboard scrub end')
    pg.locator('#hold').fill('10081');pg.locator('#hold').press('Tab')
    check(pg.locator('#control-error').is_visible() and val(pg,'#later')=='2','bad hold does not clobber scenario')
    pg.locator('#sample-slip').click()
    pg.locator('#focus').select_option('mirror')
    check(val(pg,'#later')=='0' and val(pg,'#last')=='12:00','independent hold')
    pg.locator('#demo').click()
    pg.locator('#search').fill('OPEn-rOu');check(pg.locator('.track').count()==1,'case-insensitive find')
    pg.locator('#search').fill('no such call');check(pg.locator('#not-found').is_visible(),'empty search visible')
    pg.locator('#search').fill('')
    raw=dl(pg,'#export-plan','latchyard-plan.json')
    parsed=json.loads(raw)
    check(parsed==sample,'actual file round trip default, no unrequested metadata')
    exported_csv=dl(pg,'#export-csv','latchyard-run-sheet.csv')
    check(exported_csv==(ROOT/'examples/harbor-run-sheet.csv').read_text(),'download matches documented example')
    csv_data=list(csv.DictReader(io.StringIO(exported_csv)))
    check(len(csv_data)==5 and csv_data[2]['shift_seconds']=='3600','CSV covers all five')
    check(csv_data[2]['execution_gate']=='Predecessor pending' and csv_data[2]['scenario_slot_utc']=='2026-05-04T11:00:00Z','CSV evidence')
    receiver=ctx.new_page();receiver.goto(url);choose(receiver,'received.json',raw)
    check(not receiver.locator('#editor').is_visible() and val(receiver,'#later')=='2','recipient opened saved file')
    check(receiver.locator('#open').evaluate("n=>n===document.activeElement"),'focus restored')
    modal(receiver);scan(receiver,'modal')
    for payload,expected in [('not-json','Invalid JSON'),({'schema':'secret'},'Unknown plan schema')]:
        paste(receiver,payload)
        check(expected in val(receiver,'#import-error') and 'unchanged' in val(receiver,'#import-error'),'rejected invalid import')
    broken=deepcopy(sample);broken['operations'][0]['predecessor']='archive'
    paste(receiver,broken);check('cycle' in val(receiver,'#import-error'),'dependency cycle')
    receiver.keyboard.press('Escape')
    check(not receiver.locator('#editor').is_visible() and val(receiver,'#desk-title')=='Harbor handover','Esc safely closes dialog')
    custom=deepcopy(sample);custom['title']='<img src=x onerror=window.injected=1>'
    custom['operations'][0]['label']='=HYPERLINK("https://invalid.example")'
    choose(receiver,'<manual>.json',json.dumps(custom))
    check(val(receiver,'#desk-title')==custom['title'] and not receiver.evaluate("Boolean(window.injected)") and receiver.locator('#desk-title img').count()==0,'imported text inert')
    rows=list(csv.DictReader(io.StringIO(dl(receiver,'#export-csv','latchyard-run-sheet.csv'))))
    check(next(x for x in rows if x['operation_id']=='registry')['label']=="'"+custom['operations'][0]['label'],'spreadsheet formula neutralized')
    many=deepcopy(sample);many.pop('scenario');many['operations']=[dict(sample['operations'][0],id='op'+str(i),label='Long operation '+str(i)+' '+'x'*65,predecessor='op'+str(i-1) if i else None) for i in range(200)]
    paste(receiver,many)
    check(receiver.locator('.track').count()==14 and receiver.locator('.run').count()==8,'large plan paginated')
    receiver.locator('#next').click();check(val(receiver,'#page')=='2 / 15','tracks page two')
    receiver.locator('#prev').click();check(val(receiver,'#page')=='1 / 15','tracks page one')
    receiver.locator('#show-more').click();check(receiver.locator('.run').count()==200,'all execution slots')
    check(len(list(csv.DictReader(io.StringIO(dl(receiver,'#export-csv','latchyard-run-sheet.csv')))))==200,'full export despite pagination')
    receiver.locator('#search').fill('op199');receiver.locator('.track').click();receiver.locator('#jump-gate').click()
    check(val(receiver,'#detail-id')=='op198' and val(receiver,'#page')=='15 / 15','predecessor revealed on right page')
    receiver.locator('#show-more').click()
    check(receiver.locator('.run').count()==8,'long run sheet collapsed before printing')
    if args.pdf:
        big=args.pdf.with_name('full-order-200.pdf')
        receiver.pdf(path=str(big),format='A4',print_background=True)
        check(receiver.locator('.run').count()==8,'original UI restored after printing')
        if shutil.which('pdftotext'):
            words=subprocess.check_output(['pdftotext','-layout',str(big),'-']).decode()
            check(list(map(int,re.findall(r'Long operation (\d+)',words)))==list(range(200)) and 'Harbor handover' in words,'all 200 operations and title in real PDF')
    widths=[320,340,360,375,390,412,480,540,600,640,650,651,710,768,800,860,861,900,980,1024,1280,1440]
    for sheet in [pg,receiver]:
        for w in widths:
            sheet.set_viewport_size({'width':w,'height':880})
            check(sheet.evaluate('document.documentElement.scrollWidth<=innerWidth+1'),f'no horizontal overflow @ {w}, '+sheet.title())
            check(sheet.locator('.track').first.is_visible(),f'tracks usable @ {w}')
    receiver.close()
    pg.set_viewport_size({'width':390,'height':844});scan(pg,'mobile')
    pg.locator('[data-id="send-notice"]').click();check(val(pg,'#detail-title')=='Release notice','mobile selection')
    modal(pg);scan(pg,'mobile modal');pg.keyboard.press('Escape')
    pg.locator('#demo').click();pg.locator('#search').fill('none');scan(pg,'empty search');pg.locator('#search').fill('')
    pg.get_by_text('What this rehearsal does and does not check').click()
    check(pg.locator('.method[open]').count()==1,'scope expandable')
    scan(pg,'scope expanded')
    # Real device emulation (not a substitute for testing physical hardware).
    touch=b.new_context(**p.devices['Pixel 7'],offline=True,accept_downloads=True)
    t=touch.new_page();watch(t);t.goto(url);t.locator('#baseline').tap();t.locator('#sample-slip').tap();t.locator('[data-id="archive"]').tap()
    check(val(t,'#detail-id')=='archive' and val(t,'#later')=='2','touch scenario & selection')
    check(t.evaluate('document.documentElement.scrollWidth<=innerWidth+1'),'touch layout')
    if args.pdf:
        pg.set_viewport_size({'width':1280,'height':900})
        pg.pdf(path=str(args.pdf),format='A4',print_background=True)
        check(args.pdf.stat().st_size>3000,'real PDF produced')
    check(not remote,f'no HTTP(S) requests: {remote}')
    check(not errors,f'no browser errors: {errors}')
    touch.close();ctx.close();b.close()
    print(f'{checks} checks passed in offline Chromium; {scans} axe scans; 22 layout widths x 2 plans; Pixel 7 emulation; 0 network requests and 0 page errors.')
