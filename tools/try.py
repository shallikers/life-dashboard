"""Uses the app as two people would, on a PC and a phone, against a stand-in Google. Needs Playwright and Chrome."""
import sys,json,re,threading,http.server,functools,urllib.parse,os
from playwright.sync_api import sync_playwright
ROOT=os.path.join(os.path.dirname(__file__),'..'); OUT=sys.argv[1]
class H(http.server.SimpleHTTPRequestHandler):
    def log_message(self,*a): pass
srv=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(H,directory=os.path.join(ROOT,'docs'))); threading.Thread(target=srv.serve_forever,daemon=True).start()
URL=f'http://127.0.0.1:{srv.server_port}/'
main={'tabs':{'Notes':{'id':0,'rows':100,'cells':[['mine']]}},'calls':0,'deny':False}
sheet=main; second={'tabs':{'Other':{'id':0,'rows':100,'cells':[['mine']]}},'calls':0,'deny':False}
def col(s):
    n=0
    for c in s: n=n*26+ord(c)-64
    return n-1
def put(rng,vals,sheet):
    m=re.match(r"'(.+)'!([A-Z]+)(\d+)",rng); t=sheet['tabs'][m[1]]; c0=col(m[2]); r0=int(m[3])-1
    assert r0+len(vals)<=t['rows'],'past the end of the sheet'; assert c0+max(map(len,vals))<=t.get('cols',26),'past the last column'
    for i,row in enumerate(vals):
        while len(t['cells'])<=r0+i: t['cells'].append([])
        line=t['cells'][r0+i]
        for j,v in enumerate(row):
            while len(line)<=c0+j: line.append('')
            line[c0+j]=v
def google(route):
    q=route.request; u=urllib.parse.urlparse(q.url); sheet=second if '/WEALTH' in u.path else main; sheet['calls']+=1
    cors={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'*'}
    if q.method=='OPTIONS': return route.fulfill(status=200,headers=cors)
    if sheet['deny']: return route.fulfill(status=403,headers=cors,body='{}')
    assert q.headers.get('authorization')=='Bearer PASS'
    b=q.post_data_json if q.method=='POST' else None; r={}
    if u.path.endswith('/values:batchGet'):
        names=[x.strip("'") for x in urllib.parse.parse_qs(u.query)['ranges']]; r={'valueRanges':[{'values':json.loads(json.dumps(sheet['tabs'][n]['cells']))} for n in names]}
    elif u.path.endswith('/values:batchUpdate'):
        assert b['valueInputOption']=='RAW'
        for d in b['data']: put(d['range'],d['values'],sheet)
    elif u.path.endswith(':batchUpdate'):
        for x in b['requests']:
            if 'addSheet' in x: p=x['addSheet']['properties']; sheet['tabs'][p['title']]={'id':len(sheet['tabs']),'rows':p['gridProperties']['rowCount'],'cols':p['gridProperties']['columnCount'],'cells':[]}
            else: a=x['appendDimension']; next(t for t in sheet['tabs'].values() if t['id']==a['sheetId'])['rows' if a['dimension']=='ROWS' else 'cols']+=a['length']
    else: r={'sheets':[{'properties':{'sheetId':t['id'],'title':n,'gridProperties':{'rowCount':t['rows'],'columnCount':t.get('cols',26)}}} for n,t in sheet['tabs'].items()]}
    route.fulfill(status=200,headers=cors,content_type='application/json',body=json.dumps(r))
GSI="window.google=window.google||{};google.accounts={oauth2:{hasGrantedAllScopes:()=>true,initTokenClient:c=>({requestAccessToken:()=>{if(c.scope!=='https://www.googleapis.com/auth/drive.file')throw 0;setTimeout(()=>c.callback({access_token:'PASS',expires_in:3600}),30)}})}};"
PICK="window.gapi={load:(n,f)=>f()};const V=function(){};['setMode','setOwnedByMe','setLabel'].forEach(k=>V.prototype[k]=function(){return this});const B=function(){};['addView','setOAuthToken','setDeveloperKey','setAppId'].forEach(k=>B.prototype[k]=function(){return this});B.prototype.setTitle=function(t){this.t=t;return this};B.prototype.setCallback=function(f){this.f=f;return this};B.prototype.build=function(){return{setVisible:()=>this.f({action:'picked',docs:[/wealth/.test(this.t)?{id:window.PICKS||'WEALTH',name:'Wealth'}:{id:'SHEET',name:'Life Dashboard'}]})}};google.picker={DocsView:V,PickerBuilder:B,ViewId:{},DocsViewMode:{},Action:{PICKED:'picked',CANCEL:'cancel'}};"
errs=[]
def person(b,w,h,linked=True):
    c=b.new_context(viewport={'width':w,'height':h},service_workers='block'); p=c.new_page(); p.on('pageerror',lambda e:errs.append(str(e))); p.on('console',lambda m:m.type=='error' and '403' not in m.text and errs.append(m.text)); p.on('dialog',lambda d:errs.append('dialog'))
    p.route('https://accounts.google.com/gsi/client',lambda r:r.fulfill(content_type='text/javascript',body=GSI)); p.route('https://apis.google.com/js/api.js',lambda r:r.fulfill(content_type='text/javascript',body=PICK)); p.route('https://sheets.googleapis.com/**',google)
    if linked: p.route('**/app.js*',lambda r:r.fulfill(content_type='text/javascript',body=open(os.path.join(ROOT,'docs/app.js')).read().replace("clientId: '', apiKey: '', project: ''","clientId: 'x', apiKey: 'y', project: 'z'")))
    p.goto(URL); p.wait_for_selector('h1'); return p
def ok(name,x):
    print('ok  ' if x else 'FAIL',name); 
    if not x: errs.append(name)
def wide(p,name): ok(name+' fits the width',p.evaluate('document.documentElement.scrollWidth<=innerWidth'))
def add(p,tab,btn,vals):
    p.click(f'nav >> text={tab}'); p.click(f'text="{btn}"')
    for k,v in vals.items(): (p.select_option if k.startswith('=') else p.fill)('#'+k.lstrip('='),v)
    p.click('form.item[data-t] >> text=Save' if tab!='Trips' else 'form[data-form=flight] >> text=Save'); p.wait_for_timeout(150)
with sync_playwright() as pw:
    b=pw.chromium.launch(executable_path=os.environ.get('CHROME','/usr/bin/google-chrome'),args=['--no-sandbox'])
    a=person(b,390,844,False); a.screenshot(path=OUT+'/welcome.png'); ok('offers a Google sheet from the start page',a.locator('text=already have a sheet').count()==1)
    a.click('text=Try it with'); a.screenshot(path=OUT+'/demo-phone.png',full_page=True); wide(a,'demo')
    ok('demo asks about a flight',a.locator('.ask').count()==1); a.click('.ask >> text="Yes"'); a.wait_for_timeout(100); a.reload(); a.wait_for_selector('nav'); ok('kept after a reload',a.locator('.ask').count()==0)
    for t in ['Trips','Canada','Vietnam','Wealth','Fitness']: a.click('nav >> text='+t); wide(a,t)
    a.click('.cog'); wide(a,'Set up')
    a.click('nav >> text=Canada'); a.screenshot(path=OUT+'/demo-home.png',full_page=True); ok('pay in shows','3,080' in a.locator('#vary').inner_text() and '3,080' in a.locator('#left').inner_text())
    hf=lambda:a.locator('#tx tfoot tr').last.locator('td').last.inner_text(); ok('home lines add up to the list',hf().replace('$','').replace(',','').replace('CA','') in a.locator('#left').inner_text().replace(',','')); a.click('#tx >> text="Money in"'); ok('money in can be picked',a.locator('#tx tbody tr').count()==1 and '3,080' in hf()); a.click('#tx >> text="All"')
    g0=a.locator('#month .cell').first; nm=g0.inner_text(); g0.click(); ok('tapping a home line shows its payments',nm in a.locator('#tx h2').inner_text()); a.click('text="Show all"')
    for z in ('In and out','Left over','Costs'): a.click(f'text="{z}"'); wide(a,'home chart '+z)
    ok('asks about the new regular payment',a.locator('text=Is this new regular payment yours').count()==1); a.click('text="Yes, it’s mine"'); a.wait_for_timeout(80); ok('and stops once answered',a.locator('text=Is this new regular payment yours').count()==0)
    a.click('nav >> text=Vietnam'); a.screenshot(path=OUT+'/demo-live.png',full_page=True); big=lambda:a.locator('#month tbody tr').first.locator('td').nth(1).inner_text(); was=big(); a.click('button[data-kind="Everyday"] >> nth=0'); a.wait_for_timeout(80); ok('an everyday payment changes the daily figure',big()!=was)
    a.locator('tr[data-id=p1] td').last.click(); a.fill('#r-amount','1'); a.click('form[data-t=Spending] >> text=Save'); a.wait_for_timeout(80); ok('a payment can be changed',a.evaluate("JSON.parse(localStorage['life-dashboard-1']).data.Spending.find(x=>x.id=='p1').amount")=='1')
    mon=a.locator('h1').inner_text(); a.click('text=Later ›'); wide(a,'a later month'); a.click('nav >> text=Canada'); ok('the other page moves with it',a.locator('h1').inner_text().split()[-1]!=mon.split()[-1]); a.click('text=‹ Earlier'); a.click('nav >> text=Vietnam'); ok('and back',a.locator('h1').inner_text()==mon)
    v=a.locator('#mpick option').last.get_attribute('value'); a.select_option('#mpick',v); a.wait_for_timeout(60); ok('a month can be picked',a.input_value('#mpick')==v); a.locator('.vb').last.click(); ok('and opened from the table',a.locator('h1').inner_text()==mon)
    cell=lambda r,c:a.locator('#where tr',has_text=r).locator('td').nth(c).inner_text(); foot=lambda:a.locator('#tx tfoot td').last.inner_text(); ok('the lines add up to the list of payments',cell('Remitted',0)==foot()); want=cell('Transport',0); a.click('#where table >> text=Transport'); ok('tapping a line shows just its payments',foot()==want and a.locator('#tx tbody tr').count()==2); a.click('text="Show all"'); a.locator('.pie path').nth(1).click(); ok('a slice of the pie does the same',a.locator('text="Show all"').count()==1); a.click('text="Show all"'); was=a.locator('.vc').inner_text(); a.click('text="By month"'); ok('the chart switches between day and month',a.locator('.vc').inner_text()!=was and 'Spent in the month' in a.locator('#vary').inner_text()); a.click('text="By day"')
    a.click('text="Not remitted"') if a.locator('text="Not remitted"').count() else None; a.click('text=Vietnam pack'); wide(a,'the pack'); ok('the pack totals by month','Remitted to Vietnam' in a.locator('main').inner_text()); a.click('text="Back"')
    a.click('.cog'); 
    with a.expect_download() as d: a.click('button >> text=Save a copy')
    d.value.save_as(OUT+'/copy.json'); a.click('button >> text=Start again'); a.click('text=Tap again to remove'); ok('start again',a.locator('text=Try it with').count()==1)
    a.click('text=Start with my own'); 
    with a.expect_file_chooser() as f: a.click('button >> text=Load a copy')
    f.value.set_files(OUT+'/copy.json'); a.wait_for_selector('text=Copy loaded'); ok('copy loads back',a.locator('h1').inner_text()!='Set up')
    # the wealth page: made-up figures need no PIN, real ones do
    q=person(b,390,844,False); q.click('text=Try it with'); q.click('nav >> text=Wealth'); q.screenshot(path=OUT+'/demo-wealth.png',full_page=True); ok('the demo shows wealth with no lock',q.locator('#w-have').count()==1 and q.locator('text="Lock"').count()==0); before_=q.locator('#w-long').inner_text(); tot=q.locator('#w-have tfoot').inner_text()
    q.fill('[data-wt=need]','90,000'); q.wait_for_timeout(80); ok('trying a figure changes how long it lasts',q.locator('#w-long').inner_text()!=before_ and q.evaluate("document.activeElement.dataset.wt")=='need'); q.click('text="Put them back"'); ok('and it goes back',q.locator('#w-long').inner_text()==before_)
    q.click('#w-have >> text=Shares account'); ok('the funds are behind the line','World shares' in q.locator('#w-have').inner_text()); wide(q,'an open balance'); q.fill('form[data-wf=value] [name=amount]','£95,000'); q.click('form[data-wf=value] >> text=Save'); ok('a new balance changes the total',q.locator('#w-have tfoot').inner_text()!=tot)
    q.click('#w-spend >> text=Health cover'); q.fill('form[data-wf=spend] [name=amount]','9000'); q.click('form[data-wf=spend] >> text=Save'); ok('spending changes what is needed','45,600' in q.locator('#w-spend tfoot').inner_text()); wide(q,'wealth'); q.click('text=Change the plan’s dates'); wide(q,'the plan form'); ok('nothing of it is kept in the demo',q.evaluate("localStorage['life-dashboard-wealth']||''")=='')
    PINNED="JSON.stringify(localStorage['life-dashboard-wealth']||'')"
    def turnon(p): p.click('.cog'); p.click('button[data-set=Wealth]'); p.select_option('#s-wealth','Yes'); p.click('form[data-form=settings] >> text=Save'); p.wait_for_timeout(80); p.click('nav >> text=Wealth')
    def pin(p,v,again=None,clue=''): p.fill('#w-pin',v); p.fill('[name=again]',again or v); p.fill('[name=clue]',clue); p.click('form[data-wf=set] >> text=Set the PIN')
    # one person sets up and makes the sheet
    s=person(b,1200,900); s.click('text=Start with my own'); s.screenshot(path=OUT+'/setup.png',full_page=True); ok('other pages wait for a person',s.locator('nav').count()==0)
    add2=lambda p,n:(p.click('text="Add a person"'),p.fill('#r-name',n),p.click('form[data-t=People] >> text=Save'),p.wait_for_timeout(150))
    add2(s,'Ana'); add2(s,'=Jo'); s.click('text=Connect a Google Sheet'); s.wait_for_selector('text=Matched your sheet'); 
    ok('tabs made and filled',len(sheet['tabs'])==20 and sheet['tabs']['People']['cells'][2][1]=='=Jo' and sheet['tabs']['Notes']['cells']==[['mine']])
    # the other person joins on a phone
    j=person(b,390,844); j.click('text=I already have a sheet'); j.wait_for_selector('text=Matched your sheet'); ok('second person sees the same',j.evaluate("JSON.parse(localStorage['life-dashboard-1']).data.People.length")==2)
    fl={'f-leave':'2027-02-10','f-arrive':'2027-02-10','f-from':'United Kingdom','f-to':'Thailand','f-flight':'AA1'}
    add(s,'Trips','Add a flight',fl); s.wait_for_timeout(400); add(j,'Trips','Add a flight',{**fl,'f-flight':'BB2','f-leave':'2027-03-10','f-arrive':'2027-03-10','f-from':'Thailand','f-to':'Japan'}); j.wait_for_timeout(400)
    s.click('text=Check now'); s.wait_for_timeout(500); got=lambda p:sorted(x['flight'] for x in p.evaluate("JSON.parse(localStorage['life-dashboard-1']).data.Flights")); ok('both flights on both devices',got(s)==got(j)==['AA1','BB2'])
    # both change the same flight, one while signed out
    def change(p,n,v): p.click('nav >> text=Trips'); p.locator('.list > div, tr[data-row=Flights]',has_text=n).locator('[data-edit]').click(); p.fill('#f-flight',v); p.click('form[data-form=flight] >> text=Save'); p.wait_for_timeout(400)
    j.reload(); j.wait_for_selector('nav'); change(j,'AA1','JO9'); ok('waits when signed out','1 change not sent' in j.locator('.link').inner_text()); j.screenshot(path=OUT+'/waiting.png')
    change(s,'AA1','SAM7'); before=json.dumps(sheet['tabs']['Flights']); j.click('text=Send now'); j.wait_for_selector('text=Changed in two places'); j.screenshot(path=OUT+'/clash.png'); wide(j,'clash'); ok('a clash shows what differs','JO9' in j.locator('.item').first.inner_text() and 'SAM7' in j.locator('.item').first.inner_text()); ok('nothing written while it is undecided',before==json.dumps(sheet['tabs']['Flights']))
    j.click('text=Keep this device’s'); j.wait_for_timeout(500); s.click('text=Check now'); s.wait_for_timeout(500); ok('the choice reaches both',got(s)==got(j)==['BB2','JO9'])
    # typed straight into the sheet, as Claude does
    sheet['tabs']['Cash']['cells'].append(['','2027-02-12','17000']); s.click('text=Check now'); s.wait_for_timeout(500); ok('a row typed in the sheet arrives',s.evaluate("JSON.parse(localStorage['life-dashboard-1']).data.Cash.length")==1 and sheet['tabs']['Cash']['cells'][1][0]!='')
    sheet['deny']=True; add(s,'Trips','Add a flight',{**fl,'f-flight':'CC3','f-leave':'2027-04-10','f-arrive':'2027-04-10'}); s.wait_for_timeout(400); ok('a refusal is explained and nothing is lost','can’t open that sheet' in s.locator('.err').first.inner_text() and 'CC3' in got(s)); sheet['deny']=False
    s.click('text=Send now'); s.wait_for_timeout(500); ok('sent afterwards',any('CC3' in r for r in sheet['tabs']['Flights']['cells']))
    # a sheet from the version before: two headings and a tab short
    ppl=sheet['tabs']['People']; ppl['cols']=9; ppl['cells']=[r[:9] for r in ppl['cells']]; del sheet['tabs']['Checklist']; s.click('text=Check now'); s.wait_for_timeout(700)
    ok('an older sheet is brought up to date',ppl['cells'][0][9:]==['Days an extension adds','Visa must be used by'] and ppl['cols']==11 and 'Checklist' in sheet['tabs'] and [r[1] for r in ppl['cells'][1:]]==['Ana','=Jo'])
    s.click('.cog'); s.locator('button[data-open=People]').first.click(); s.fill('#r-extend','30'); s.click('form[data-t=People] >> text=Save'); s.wait_for_timeout(500); ok('the new column is used',ppl['cells'][1][9]=='30')
    s.click('button[data-set=Tracking]'); s.select_option('#s-me',label='Ana'); s.click('form[data-form=settings] >> text=Save'); s.wait_for_timeout(500); ok('one group of settings saves without touching the rest',any(r[0]=='me' and r[1] for r in sheet['tabs']['Settings']['cells']) and any(r[:2]==['live','Thailand'] for r in sheet['tabs']['Settings']['cells']))
    s.click('button[data-set=Money]'); s.fill('#s-rate','0'); s.click('form[data-form=settings] >> text=Save'); s.wait_for_timeout(100); ok('a bad rate is refused and stays on screen','above 0' in s.locator('.err').first.inner_text() and s.input_value('#s-rate')=='0'); s.click('form[data-form=settings] >> text=Cancel')
    # the page for the house and tax at home
    s.click('nav >> text=House'); s.select_option('#mpick',s.locator('#mpick option').first.get_attribute('value'))
    s.click('button[data-open=House][data-id=new]'); s.fill('#r-date','2027-01-05'); s.fill('#r-amount','900'); s.click('form[data-t=House] >> text=Save'); s.wait_for_timeout(400)
    s.click('button[data-open=House][data-id=new]'); s.fill('#r-date','2027-01-05'); s.select_option('#r-kind','Tax held back'); s.fill('#r-amount','162'); s.click('form[data-t=House] >> text=Save'); s.wait_for_timeout(400)
    while '2027-01'!=s.input_value('#mpick'): s.click('text=Later ›')
    ok('rent and tax held back add up','£738' in s.locator('#house').inner_text())
    s.click('button[data-open="Key Dates"][data-id=new]'); s.fill('#r-name','Insurance'); s.fill('#r-date','2027-02-18'); s.click('form[data-t="Key Dates"] >> text=Save'); s.wait_for_timeout(400); s.click('button[data-did]'); s.click('button[data-did]'); s.wait_for_timeout(400); ok('a yearly date moves on a year when it is done',any('2028-02-18' in r for r in sheet['tabs']['Key Dates']['cells']))
    s.click('nav >> text=UK'); ok('they feed the tax record','£162' in s.locator('#hometax table').inner_text())
    s.click('button[data-open="Pay and Interest"][data-id=new]'); s.fill('#r-date','2027-01-28'); s.fill('#r-amount','1000'); s.fill('#r-tax','200.50'); s.fill('#r-net','760'); s.click('form[data-t="Pay and Interest"] >> text=Save'); s.wait_for_timeout(400); ok('pay joins it','£362.50' in s.locator('#hometax tfoot').inner_text() and '£760' in s.locator('#pay').inner_text())
    s.click('text=UK tax pack'); s.wait_for_timeout(100); ok('the pack opens','days in the UK' in s.locator('main').inner_text())
    with s.expect_download() as d: s.click('text=Download the list')
    d.value.save_as(OUT+'/pay.csv'); t=open(OUT+'/pay.csv',encoding='utf-8-sig').read(); ok('the list has the rent and pay in it','Rent,900' in t and 'Pay,1000,200.50' in t)
    s.click('.cog'); s.click('button[data-set=Fitness]'); s.select_option('#s-fitness','Yes'); s.fill('#s-runsAim','3'); s.click('form[data-form=settings] >> text=Save'); s.wait_for_timeout(400); ok('the fitness page can be turned on',s.locator('nav >> text=Fitness').count()==1)
    # the first tap after a while away checks the sheet by itself
    away="(()=>{const k='life-dashboard-1',d=JSON.parse(localStorage[k]);d.synced=Date.now()-36e5;localStorage[k]=JSON.stringify(d)})()"
    row=lambda n:sheet['tabs']['Cash']['cells'].append([n,'2027-02-13','500']); cash=lambda p:p.evaluate("JSON.parse(localStorage['life-dashboard-1']).data.Cash.map(x=>x.id)")
    row('auto1'); s.evaluate(away); s.reload(); s.wait_for_selector('nav'); s.wait_for_timeout(200); ok('nothing is asked for before a tap','auto1' not in cash(s)); s.click('nav >> text=Trips'); s.wait_for_timeout(600); ok('the first tap checks the sheet','auto1' in cash(s) and s.locator('h1').inner_text()=='Trips')
    row('auto2'); s.click('nav >> text=Thailand'); s.wait_for_timeout(400); ok('and then leaves it alone','auto2' not in cash(s))
    s.evaluate(away); s.reload(); s.wait_for_selector('nav'); s.evaluate("google.accounts.oauth2.initTokenClient=c=>({requestAccessToken:()=>setTimeout(()=>c.error_callback({type:'popup_closed'}),20)})"); s.click('nav >> text=Trips'); s.wait_for_timeout(300); ok('a closed window is no fuss',s.locator('.err').count()==0 and 'Matched your sheet at' in s.locator('#linkline').inner_text() and s.locator('[data-sync]').is_enabled())
    s.evaluate(away); s.reload(); s.wait_for_selector('nav'); s.click('nav >> text=Trips >> nth=0',position={'x':2,'y':2},no_wait_after=True); s.click('text="Add a flight"'); s.fill('#f-flight','TYPING'); s.locator('h2').first.click(); s.wait_for_timeout(700); ok('typing is never lost to a check',s.input_value('#f-flight')=='TYPING' and 'auto2' in cash(s)); s.click('[data-cancel=Flights]')
    s.click('nav >> text=Now'); s.screenshot(path=OUT+'/linked.png',full_page=True)
    # the wealth page with real figures: a PIN, a file of its own, and nothing readable on the device
    g=person(b,390,844); g.click('text=I already have a sheet'); g.wait_for_selector('text=Matched your sheet'); turnon(g); g.screenshot(path=OUT+'/pin-set.png')
    pin(g,'12'); ok('a short PIN is refused','Use 4 to 12' in g.locator('main').inner_text()); pin(g,'4821','4822'); ok('two different PINs are refused','don’t match' in g.locator('main').inner_text()); pin(g,'4821',clue='my 4821'); ok('the clue can’t give it away','clue can’t' in g.locator('main').inner_text()); pin(g,'4821',clue='A place'); g.wait_for_selector('text=Your wealth file')
    g.evaluate("window.PICKS='SHEET'"); g.click('text=Choose my wealth file'); g.wait_for_selector('text=your main Life Dashboard sheet'); ok('the main sheet isn’t taken for it','Holdings' not in main['tabs']); g.evaluate("window.PICKS=''"); was=json.dumps(second['tabs']); g.click('text=Choose my wealth file'); g.wait_for_selector('text=isn’t the right one'); ok('a wrong file is left alone',was==json.dumps(second['tabs']))
    def tab(n,rows): second['tabs'][n]={'id':len(second['tabs']),'rows':200,'cols':len(rows[0]),'cells':rows}
    tab('Holdings',[['Id','What','Kind','Ask for an update','Note'],['pen','Big pension','Pension','Every quarter',''],['home','House','House','No','Estimate']]); tab('Values',[['Id','For','Date','Amount'],['v1','pen','2026-12-20','345678'],['v2','home','2026-12-20','200000']])
    g.click('text=Choose my wealth file'); g.wait_for_selector('text=Matched your wealth file'); ok('the file fills the page','545,678' in g.locator('#w-have tfoot').inner_text().replace('£','')); ok('its other tabs are made',set(['Funds','Yearly Spending','Plan','Assumptions'])<=set(second['tabs'])); wide(g,'a wealth page without a plan')
    st=lambda:g.evaluate("localStorage['life-dashboard-wealth']"); ok('nothing readable is kept',not any(x in st() for x in ('345678','Big pension','4821','WEALTH')) and 'A place' in st()); ok('and none of it is in the main copy','345678' not in g.evaluate("localStorage['life-dashboard-1']") and '345678' not in json.dumps(main['tabs']))
    g.click('#w-have >> text=Big pension'); g.fill('form[data-wf=value] [name=amount]','350,000'); g.fill('form[data-wf=value] [name=date]','2027-01-04'); g.click('form[data-wf=value] >> text=Save'); g.wait_for_timeout(500); ok('a new balance reaches the file',any('350000' in r for r in second['tabs']['Values']['cells']) and 'Matched' in g.locator('#w-line').inner_text())
    g.click('text="Lock"'); ok('it locks','Enter your PIN' in g.locator('main').inner_text() and '350' not in g.locator('main').inner_text()); g.reload(); g.wait_for_selector('nav'); g.click('nav >> text=Wealth'); ok('still locked after a reload, with the clue','Clue: A place' in g.locator('main').inner_text()); g.screenshot(path=OUT+'/locked.png')
    def enter(v): g.fill('#w-pin',v); g.click('form[data-wf=open] button.main'); [g.wait_for_timeout(60) for _ in range(100) if g.locator('form[data-wf=open] button[disabled]').count()]
    enter('1111'); ok('a wrong PIN shows nothing','isn’t right' in g.locator('main').inner_text()); enter('4821'); g.wait_for_selector('#w-have'); ok('the right one opens it','550,000' in g.locator('#w-have tfoot').inner_text())
    second['tabs']['Values']['cells'][1][3]='345000'; g.click('#w-have >> text=Big pension'); g.evaluate("window.HID=0;Object.defineProperty(document,'hidden',{configurable:true,get:()=>window.HID===1});window.NOW=Date.now;window.HID=1;document.dispatchEvent(new Event('visibilitychange'));Date.now=()=>window.NOW()+7e4;window.HID=0;document.dispatchEvent(new Event('visibilitychange'));Date.now=window.NOW"); ok('a minute out of sight locks it','Enter your PIN' in g.locator('main').inner_text())
    enter('4821'); g.wait_for_selector('#w-have'); g.click('text="Check now" >> nth=-1'); g.wait_for_timeout(500); g.click('#w-have >> text=Big pension'); ok('a change in the file comes through','345,000' in g.locator('#w-have').inner_text())
    # changed here and in the file
    ys=second['tabs']['Yearly Spending']['cells']; ys.append(['s1','Food','100','']); g.click('text="Check now" >> nth=-1'); g.wait_for_timeout(500); ys[1][2]='200'; g.click('#w-spend >> text=Food'); g.fill('form[data-wf=spend] [name=amount]','300'); g.click('form[data-wf=spend] >> text=Save'); g.wait_for_selector('text=Changed in two places'); ok('nothing is written while it’s undecided',ys[1][2]=='200'); g.click('text=Keep the file’s'); g.wait_for_timeout(500); ok('the side picked is kept','200' in g.locator('#w-spend').inner_text() and ys[1][2]=='200')
    g.click('text="Lock"')
    for v in ('1','2','3','4','5'): enter(v*4)
    ok('five wrong tries mean a wait','Wait 3' in g.locator('main').inner_text() or 'Wait 2' in g.locator('main').inner_text()); enter('4821'); ok('even for the right PIN','Too many tries' in g.locator('main').inner_text())
    g.evaluate("(()=>{const b=JSON.parse(localStorage['life-dashboard-wealth']);b.until=0;b.due='2026-01-01';localStorage['life-dashboard-wealth']=JSON.stringify(b)})()"); g.click('nav >> text=Now'); ok('the reminder shows without the PIN','Pensions and ISA to update' in g.locator('.strip').first.inner_text()); g.click('.strip >> text=Pensions and ISA to update'); g.click('text=Forgotten it?'); ok('forgetting it asks first',st() is not None); g.click('text=Tap again to remove it from this device'); ok('then starts afresh',g.evaluate("localStorage['life-dashboard-wealth']||''")=='' and 'Set a PIN' in g.locator('main').inner_text() and len(second['tabs']['Values']['cells'])>2)
    print('page errors:',errs); b.close()
sys.exit(1 if errs else 0)
