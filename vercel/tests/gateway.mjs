import {test} from 'node:test';
import assert from 'node:assert/strict';
import {gateway} from '../lib/gateway.mjs';
const base='https://learnproof.example';
test('rejects cross-origin requests before forwarding cookies',async()=>{
 let called=false;
 const r=await gateway(new Request(base+'/api/action',{method:'POST',headers:{origin:'https://evil.example','content-type':'application/json',cookie:'lp=secret'},body:'{}'}),async()=>{called=true;});
 assert.equal(r.status,403);assert.equal(called,false);
});
test('forwards only session cookies and preserves separate Set-Cookie headers',async()=>{
 const r=await gateway(new Request(base+'/api/action',{method:'POST',headers:{origin:base,'content-type':'application/json',cookie:'lp=a; analytics=private; lp_demo_staff=b'},body:'{}'}),async(url,options)=>{
  assert.equal(url,'https://learnproof-pilot-hjw.dreamymug4.chatgpt.site/api/action');
  assert.equal(options.headers.get('cookie'),'lp=a; lp_demo_staff=b');
  assert.equal(options.headers.get('origin'),new URL(url).origin);
  const headers=new Headers({'content-type':'application/json'});
  headers.append('set-cookie','lp=c; HttpOnly; Secure; SameSite=Strict; Path=/');
  headers.append('set-cookie','lp_demo_staff=d; HttpOnly; Secure; SameSite=Strict; Path=/');
  return new Response('{}',{headers});
 });
 assert.equal(r.headers.getSetCookie().length,2);assert.equal(r.headers.get('cache-control'),'no-store');
});
test('limits endpoints, methods, payloads and content types',async()=>{
 const unused=()=>{throw Error('Must not forward')};
 assert.equal((await gateway(new Request(base+'/api/other'),unused)).status,404);
 assert.equal((await gateway(new Request(base+'/api/action'),unused)).status,405);
 assert.equal((await gateway(new Request(base+'/api/action',{method:'POST',body:'x'}),unused)).status,415);
 assert.equal((await gateway(new Request(base+'/api/action',{method:'POST',headers:{'content-type':'application/json'},body:'x'.repeat(64001)}),unused)).status,413);
});
test('keeps authorization failures and CSV responses; rejects redirect and timeout',async()=>{
 const request=new Request(base+'/api/export?session=abc');
 assert.equal((await gateway(request,async()=>new Response('denied',{status:401}))).status,401);
 const csv=await gateway(request,async(url)=>{assert.ok(url.endsWith('?session=abc'));return new Response('csv',{headers:{'content-type':'text/csv','content-disposition':'attachment; filename="report.csv"'}})});
 assert.equal(await csv.text(),'csv');assert.match(csv.headers.get('content-disposition'),/report/);
 assert.equal((await gateway(request,async()=>new Response(null,{status:302,headers:{location:'https://elsewhere.example'}}))).status,502);
 assert.equal((await gateway(request,async()=>{throw Error('secret internals')})).status,502);
});

test('uses incoming Host for Next.js internal localhost URLs',async()=>{
 const r=await gateway(new Request('http://localhost:5180/api/action',{method:'POST',headers:{host:'127.0.0.1:5180',origin:'http://127.0.0.1:5180','content-type':'application/json'},body:'{}'}),async()=>new Response('{}'));
 assert.equal(r.status,200);
});

test('material route permits bounded PDF JSON and rejects oversized bodies',async()=>{
 const req=body=>new Request(base+'/api/material',{method:'POST',headers:{'content-type':'application/json',origin:base},body});
 const r=await gateway(req('x'.repeat(350000)),async(url,options)=>{assert.ok(url.endsWith('/api/material'));assert.equal(options.body.length,350000);return new Response('{}')});
 assert.equal(r.status,200);
 assert.equal((await gateway(req('x'.repeat(400001)),()=>{throw Error('must not forward')})).status,413);
});

test('configured backend receives only application cookies and its own origin',async()=>{
 const previous=process.env.LEARNPROOF_BACKEND_URL;
 try {
  process.env.LEARNPROOF_BACKEND_URL='https://learnproof-classroom.example.workers.dev/';
  const request=new Request(base+'/api/action',{method:'POST',headers:{origin:base,'content-type':'application/json',cookie:'lp=a; unrelated=b'},body:'{}'});
  const result=await gateway(request,async(url,options)=>{
   assert.equal(url,'https://learnproof-classroom.example.workers.dev/api/action');
   assert.equal(options.headers.get('origin'),'https://learnproof-classroom.example.workers.dev');
   assert.equal(options.headers.get('cookie'),'lp=a');
   return new Response('{}');
  });
  assert.equal(result.status,200);
  for(const value of ['http://backend.example','https://user:pass@backend.example','https://backend.example/path','https://backend.example?key=secret','invalid']) {
   process.env.LEARNPROOF_BACKEND_URL=value;
   assert.equal((await gateway(new Request(base+'/api/state'),()=>{throw Error('Must not forward cookies to invalid configuration')})).status,503);
  }
 } finally { if(previous===undefined)delete process.env.LEARNPROOF_BACKEND_URL;else process.env.LEARNPROOF_BACKEND_URL=previous; }
});
