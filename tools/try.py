"""Uses the app as two people would, on a PC and a phone, against a stand-in Google. Needs Playwright and Chrome."""
import sys,json,re,threading,http.server,functools,urllib.parse,os
from playwright.sync_api import sync_playwright
ROOT=os.path.join(os.path.dirname(__file__),'..'); OUT=sys.argv[1]
class H(http.server.SimpleHTTPRequestHandler):
    def log_message(self,*a): pass
srv=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(H,directory=os.path.join(ROOT,'docs'))); threading.Thread(target=srv.serve_forever,daemon=True).start()
URL=f'http://127.0.0.1:{srv.server_port}/'
sheet={'tabs':{'Notes':{'id':0,'rows':100,'cells':[['mine']]}},'calls':0,'deny':False}
def col(s):
    n=0
    for c in s: n=n*26+ord(c)-64
    return n-1
def put(rng,vals):
    m=re.match(r"'(.+)'!([A-Z]+)(\d+)",rng); t=sheet['tabs'][m[1]]; c0=col(m[2]); r0=int(m[3])-1
    assert r0+len(vals)<=t['rows'],'past the end of the sheet'; assert c0+max(map(len,vals))<=t.get('cols',26),'past the last column'
    for i,row in enumerate(vals):
        while len(t['cells'])<=r0+i: t['cells'].append([])
        line=t['cells'][r0+i]
        for j,v in enumerate(row):
            while len(line)<=c0+j: line.append('')
            line[c0+j]=v
def google(route):
    q=route.request; u=urllib.parse.urlparse(q.url); sheet['calls']+=1
    cors={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'*'}
    if q.method=='OPTIONS': return route.fulfill(status=200,headers=cors)
    if sheet['deny']: return route.fulfill(status=403,headers=cors,body='{}')
    assert q.headers.get('authorization')=='Bearer PASS'
    b=q.post_data_json if q.method=='POST' else None; r={}
    if u.path.endswith('/values:batchGet'):
        names=[x.strip("'") for x in urllib.parse.parse_qs(u.query)['ranges']]; r={'valueRanges':[{'values':json.loads(json.dumps(sheet['tabs'][n]['cells']))} for n in names]}
    elif u.path.endswith('/values:batchUpdate'):
        assert b['valueInputOption']=='RAW'
        for d in b['data']: put(d['range'],d['values'])
    elif u.path.endswith(':batchUpdate'):
        for x in b['requests']:
            if 'addSheet' in x: p=x['addSheet']['properties']; sheet['tabs'][p['title']]={'id':len(sheet['tabs']),'rows':p['gridProperties']['rowCount'],'cols':p['gridProperties']['columnCount'],'cells':[]}
            else: a=x['appendDimension']; next(t for t in sheet['tabs'].values() if t['id']==a['sheetId'])['rows' if a['dimension']=='ROWS' else 'cols']+=a['length']
    else: r={'sheets':[{'properties':{'sheetId':t['id'],'title':n,'gridProperties':{'rowCount':t['rows'],'columnCount':t.get('cols',26)}}} for n,t in sheet['tabs'].items()]}
    route.fulfill(status=200,headers=cors,content_type='application/json',body=json.dumps(r))
GSI="window.google=window.google||{};google.accounts={oauth2:{hasGrantedAllScopes:()=>true,initTokenClient:c=>({requestAccessToken:()=>{if(c.scope!=='https://www.googleapis.com/auth/drive.file')throw 0;setTimeout(()=>c.callback({access_token:'PASS',expires_in:3600}),30)}})}};"
PICK="window.gapi={load:(n,f)=>f()};const V=function(){};['setMode','setOwnedByMe','setLabel'].forEach(k=>V.prototype[k]=function(){return this});const B=function(){};['addView','setOAuthToken','setDeveloperKey','setAppId','setTitle'].forEach(k=>B.prototype[k]=function(){return this});B.prototype.setCallback=function(f){this.f=f;return this};B.prototype.build=function(){return{setVisible:()=>this.f({action:'picked',docs:[{id:'SHEET',name:'Life Dashboard'}]})}};google.picker={DocsView:V,PickerBuilder:B,ViewId:{},DocsViewMode:{},Action:{PICKED:'picked',CANCEL:'cancel'}};"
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
    for t in ['Trips','Canada','Vietnam','Fitness']: a.click('nav >> text='+t); wide(a,t)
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
    print('page errors:',errs); b.close()
sys.exit(1 if errs else 0)
