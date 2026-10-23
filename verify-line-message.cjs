const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const html = fs.readFileSync(__dirname + '/index.html', 'utf8');
const source = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].at(-1)[1];
const data = { representativeName:'テスト太郎', guestCount:'3名', firstDateTime:'2026/10/24（土）18:00',secondDateTime:'',thirdDateTime:'',note:'全員初心者です。',lineUserId:'PRIVATE_USER_ID',lineDisplayName:'PRIVATE_PROFILE' };
async function setup(options={}) {
  const elements = new Map(); const events=[]; let posts=0; let sends=0;
  function node(id) {
    if (!elements.has(id)) elements.set(id, {id,hidden:false,checked:false,disabled:false,value:'',textContent:'',handlers:{},classList:{add(){},remove(){}},addEventListener(name,fn){this.handlers[name]=fn;},focus(){},select(){},setSelectionRange(){}});
    return elements.get(id);
  }
  const sdk = {init:async()=>{},isLoggedIn:()=>true,getProfile:async()=>({userId:'u',displayName:'n'}),isInClient:()=>options.client!==false,getContext:()=>({type:options.type||'utou'}),permission:{query:async()=>({state:options.permission||'granted'})},sendMessages:async m=>{sends++;events.push('line');if(options.lineError)throw new Error('line'); if(options.hang)return new Promise(()=>{});assert.equal(m.length,1); assert.equal(m[0].type,'text');assert.ok(m[0].text.length<=5000);assert.doesNotMatch(m[0].text,/PRIVATE_/);}};
  const context=vm.createContext({document:{getElementById:node},liff:sdk,window:{scrollTo(){}},console:{error(){}},navigator:{clipboard:{writeText:async()=>{}}},alert(){},setTimeout:(fn,ms)=>setTimeout(fn,options.hang?0:ms),clearTimeout,fetch:async()=>{posts++;events.push('save');return {ok:true,json:async()=>({success:!options.apiError})};}});
  vm.runInContext(source,context); await new Promise(r=>setImmediate(r));
  vm.runInContext('reservationData='+JSON.stringify(data),context);
  node('lineMessageConsent').checked=options.consent!==false;
  return {context,node,events,submit:()=>node('submitButton').handlers.click(),posts:()=>posts,sends:()=>sends};
}
(async()=>{
  let s=await setup();await Promise.all([s.submit(),s.submit()]);await s.submit();
  assert.equal(s.posts(),1);assert.equal(s.sends(),1);assert.deepEqual(s.events,['save','line']);assert.match(s.node('lineMessageStatus').textContent,/送信しました/);assert.equal(s.node('submitButton').disabled,true);
  s=await setup({apiError:true});await s.submit();assert.equal(s.sends(),0);assert.match(s.node('confirmError').textContent,/送信に失敗/);assert.equal(s.node('submitButton').disabled,false);
  for(const option of [{client:false},{type:'group'},{type:'external'},{permission:'prompt'},{permission:'unavailable'},{consent:false}]){
    s=await setup(option);await s.submit();assert.equal(s.posts(),1);assert.equal(s.sends(),0);assert.equal(s.node('lineMessageFallback').hidden,false);
  }
  for(const option of [{lineError:true},{hang:true}]){
    s=await setup(option);await s.submit();await s.submit();assert.equal(s.posts(),1);assert.equal(s.sends(),1);assert.equal(s.node('lineMessageFallback').hidden,false);assert.match(s.node('lineMessageStatus').textContent,/申込は完了/);
  }
  s=await setup(); const text=vm.runInContext('buildReservationLineMessage('+JSON.stringify({...data,note:'長'.repeat(20000)})+')',s.context);assert.ok(text.length<5000);assert.match(text,/第2希望：指定なし/);assert.match(text,/予約はまだ確定していません/);
  console.log('PASS: 保存成功後のみLINE送信、二重クリック防止、保存失敗時は送らない、外部・グループ・権限なし・未同意時は手動案内、LINE失敗とタイムアウトで申込再送しない、文字数制限、個人IDを送らない');
})().catch(error=>{console.error(error);process.exitCode=1;});
