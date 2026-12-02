// Ana ekrana ekleme: açılış adresi token'ı taşımalı — Playwright mock testleri.
// Çalıştır: node tests/ana-ekran.test.js
// Hata: manifest start_url './' idi; ana ekrandan açınca ?k= düşüyor, iOS'ta ana ekran uygulaması
// Safari'nin localStorage'ını görmediği için "Bu link geçersiz" çıkıyordu.
const {chromium}=require('playwright');
const http=require('http'),fs=require('fs'),path=require('path'),assert=require('assert');
const ROOT=path.join(__dirname,'..');
const TOKEN='00000000-0000-4000-8000-000000000000';
const PROFIL={ad:'Test',yas:'30',cinsiyet:'Erkek',boy:'180',kilo:'80',bel:'85',boyun:'38',hedef:'Kas',gun:'1',onay:true,
  test:{done:true,skip:false,seviye:{bacak:2,kalca:2,gogus:2,sirt:2,kol:2,omuz:2,omuzMob:2,karin:2},agri:[]}};
const PROGRAM={start:'2026-11-09',weeks:8,rules:[],blocks:{a:{t:'Ana',items:[{id:'squat',n:'Squat',s:2,r:'8–12',w0:40,inc:2.5}]}},
  days:{1:{title:'Tüm vücut',sessions:{aksam:['a']}}}};

let browser,server,base,failed=0;const errors=[];
async function test(n,f){try{await f();console.log('✓ '+n);}catch(e){failed++;console.log('✗ '+n+'\n  '+(e&&e.message||e));}}
async function open(url,opt){
  opt=opt||{};const ctx=await browser.newContext({viewport:{width:390,height:844},timezoneId:'Europe/Istanbul'});
  if(opt.stored)await ctx.addInitScript(t=>{try{localStorage.setItem('pt_k',t);}catch(e){}},opt.stored);
  const page=await ctx.newPage();page.on('pageerror',e=>errors.push(String(e)));page.tokens=[];
  await page.clock.install({time:new Date('2026-11-16T10:00:00+03:00')});
  await page.route(/fonts\.(googleapis|gstatic)\.com/,r=>r.abort());
  await page.route('**/rest/v1/rpc/**',async r=>{const fn=r.request().url().split('/rpc/')[1];const a=r.request().postDataJSON()||{};
    if(fn==='pt_get'){page.tokens.push(a.p_token);return r.fulfill({json:{profil:PROFIL,program:PROGRAM,targets:{items:{}},settings:{},logs:{}}});}
    return r.fulfill({json:true});});
  await page.goto(base+url);await page.waitForSelector('.daytitle,.empty:not(:text("Yükleniyor"))');
  return page;
}

(async()=>{
  server=http.createServer((q,s)=>{const f=path.join(ROOT,decodeURIComponent(q.url.split('?')[0]));fs.readFile(f,(e,b)=>{if(e){s.writeHead(404);s.end();}else{s.writeHead(200,{'Content-Type':f.endsWith('.html')?'text/html; charset=utf-8':f.endsWith('.json')?'application/json':'application/octet-stream'});s.end(b);}});});
  await new Promise(r=>server.listen(0,'127.0.0.1',r));base='http://127.0.0.1:'+server.address().port;
  browser=await chromium.launch();

  await test('manifest: start_url yok (tarayıcı sayfanın token\'lı adresini kullanır), scope ve id var',async()=>{
    const m=JSON.parse(fs.readFileSync(path.join(ROOT,'manifest.json'),'utf8'));
    assert.ok(!('start_url' in m),'start_url olmamalı');assert.equal(m.scope,'./');assert.equal(m.id,'./');assert.equal(m.display,'standalone');
  });

  await test('linkle açılınca adres değişmez, token kullanılır',async()=>{
    const page=await open('/index.html?k='+TOKEN);
    assert.equal(new URL(page.url()).searchParams.get('k'),TOKEN);assert.deepEqual(page.tokens,[TOKEN]);
    assert.ok(await page.evaluate(t=>localStorage.getItem('pt_k')===t,TOKEN),'token saklanmadı');
    await page.context().close();
  });

  await test('token yalnız localStorage\'daysa adrese geri yazılır (ana ekrana eklenirken taşınsın)',async()=>{
    const page=await open('/index.html',{stored:TOKEN});
    assert.equal(new URL(page.url()).searchParams.get('k'),TOKEN);assert.deepEqual(page.tokens,[TOKEN]);
    assert.ok(await page.locator('.daytitle').count()>0,'program açılmadı');
    await page.context().close();
  });

  await test('diğer parametreler ve hash korunur',async()=>{
    const page=await open('/index.html?x=1#a',{stored:TOKEN});const u=new URL(page.url());
    assert.equal(u.searchParams.get('k'),TOKEN);assert.equal(u.searchParams.get('x'),'1');assert.equal(u.hash,'#a');
    await page.context().close();
  });

  await test('token yoksa adrese bir şey eklenmez, "geçersiz" mesajı',async()=>{
    const ctx=await browser.newContext({viewport:{width:390,height:844}});const page=await ctx.newPage();page.on('pageerror',e=>errors.push(String(e)));
    await page.route('**/rest/v1/rpc/**',r=>r.fulfill({json:null}));
    await page.goto(base+'/index.html');await page.waitForTimeout(500);
    assert.equal(new URL(page.url()).searchParams.get('k'),null);assert.ok((await page.content()).includes('geçersiz'));
    await ctx.close();
  });

  await test('pageerror yok',async()=>assert.deepEqual(errors,[]));
  await browser.close();server.close();
  console.log(failed?failed+' test başarısız':'Tüm testler geçti');process.exit(failed?1:0);
})();
