'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),E=require('../src/engine.js');
const sample=require('../examples/harbor-handover.json');
const T=E.utc('2026-05-04T08:00:00Z'),iso=n=>E.iso(T+n);
const op=(id,queued=0,delay=60,requested=80,pred=null)=>({id,label:'Stop '+id,queuedAt:iso(queued),delaySeconds:delay,requestedAt:iso(requested),predecessor:pred});
const doc=(ops,extra={})=>({schema:E.SCHEMA,title:'Test yard',minDelaySeconds:0,operations:ops,...extra});
const parse=p=>E.parse(JSON.stringify(p)), clone=x=>structuredClone(x);
test('five-operation rehearsal shows propagation, absorption and independence',()=>{
  const p=parse(sample),v=E.forecast(p,'registry',90);
  a.deepEqual(v.run.map(i=>i.id),['mirror','registry','open-route','send-notice','archive']);
  a.deepEqual(v.run.map(i=>i.shift),[0,5400,3600,2700,0]);
  a.deepEqual([v.moved,v.downstreamMoved,v.absorbed,v.unrelated],[3,2,1,1]);
  a.equal(E.iso(v.rows.get('open-route').release),'2026-05-04T11:00:00Z');
});
test('a Ready timer is not sufficient until the predecessor is projected Done',()=>{
  const p=parse(sample),v=E.forecast(p,'registry',90),o=v.rows.get('open-route');
  for(const [t,clock,gate] of [['08:14:59','Unset','Not queued'],['08:15:00','Waiting','Timer running'],['09:14:59','Waiting','Timer running'],['09:15:00','Ready','Predecessor pending'],['10:59:59','Ready','Predecessor pending'],['11:00:00','Done','Simulated done']]){
    a.deepEqual(Object.values(E.state(o,E.utc('2026-05-04T'+t+'Z'),v)).slice(0,2),[clock,gate]);
  }
  a.equal(E.state(v.rows.get('registry'),E.utc('2026-05-04T10:15:00Z'),v).code,'ready');
});
test('dependency-safe same-second handoffs do not invent an extra second',()=>{
  const p=parse(doc([op('c',0,1,75,'b'),op('b',0,1,80,'a'),op('a',0,100,90)]));
  const v=E.forecast(p,'c',0);a.deepEqual(v.run.map(x=>[x.id,x.release-T]),[['a',100],['b',100],['c',100]]);
  a.deepEqual(v.rows.get('c').gates,['predecessor']);a.deepEqual(v.rows.get('a').gates,['timer']);
});
test('overlapping timer, executor and predecessor constraints are all retained',()=>{
  const v=E.forecast(parse(doc([op('a',0,100,100),op('b',0,100,100,'a')])),'a',0);
  a.deepEqual(v.rows.get('b').gates,['timer','executor','predecessor']);
});
test('slack can absorb the focused hold before it ever moves any operation',()=>{
  const v=E.forecast(parse(doc([op('a',0,100,0),op('b',0,100,190,'a')])),'a',1);
  a.equal(v.moved,0);a.equal(v.absorbed,1);a.equal(v.rows.get('a').intent,T+60);
});
test('offsets, impossible dates, subsecond input and calendar overflow are refused',()=>{
  for(const s of ['2026-02-29T12:00:00Z','2026-01-01T24:00:00Z','1970-12-31T23:59:59Z','2026-05-04 08:00:00','2026-05-04T08:00:00+00:00','2026-05-04T08:00:00.001Z'])a.throws(()=>E.utc(s));
  a.equal(E.iso(E.utc('2028-02-29T23:59:59Z')),'2028-02-29T23:59:59Z');
  const o=op('a');o.queuedAt='9999-12-31T23:59:59Z';a.throws(()=>parse(doc([o])),/9999/);
  o.delaySeconds=0;o.requestedAt=o.queuedAt;const p=parse(doc([o]));a.equal(E.forecast(p,'a',0).last,E.MAX_TIME);a.throws(()=>E.forecast(p,'a',1),/9999/);
});
test('fixed minimum is checked at schedule; zero-delay plans have a usable axis',()=>{
  a.throws(()=>parse(doc([op('a')],{minDelaySeconds:61})),/below/);
  const p=parse(doc([op('a',0,0,0)])),v=E.forecast(p,'a',0);a.equal(v.last-v.first,1);a.equal(v.run[0].release,T);
});
test('invalid or ambiguous plans fail before rendering',()=>{
  for(const x of [null,true,[],{},'invalid'])a.throws(()=>parse(x));
  a.throws(()=>parse(doc([])),/1–200/);a.throws(()=>parse(doc([op('a'),op('a')])),/Duplicate/);
  a.throws(()=>parse(doc([op('a',0,1,0,'missing')])),/missing/);
  a.throws(()=>parse(doc([op('a',0,1,0,'a')])),/cycle/);
  a.throws(()=>parse(doc([op('b',0,1,0,'a'),op('a',0,1,0,'b')])),/cycle/);
  a.throws(()=>parse(doc([op('a')],{extra:'x'})),/unknown/);
  for(const [key,val] of [['id','hello world'],['id','a\\b'],['label','  bad'],['label','a\u202eb'],['label','a\u007fb'],['delaySeconds','60'],['delaySeconds',.5],['delaySeconds',-1],['delaySeconds',315360001]]){const o=op('a');o[key]=val;a.throws(()=>parse(doc([o])));}
  for(const sc of [{focus:'missing',holdMinutes:1},{focus:'a',holdMinutes:10081},{focus:'a',holdMinutes:0.5},{focus:'a',holdMinutes:1,broken:true}])a.throws(()=>parse(doc([op('a')],{scenario:sc})));
  a.throws(()=>E.parse('a'.repeat(E.MAX_BYTES+1)),/512/);
  a.throws(()=>E.parse('ą'.repeat(E.MAX_BYTES/2+1)),/512/);
});
test('maximum length chain and case-sensitive aliases use Maps, not object properties',()=>{
  const ops=Array.from({length:200},(_,i)=>op('n'+i,0,0,i,i?'n'+(i-1):null)).reverse();
  const p=parse(doc(ops)),v=E.forecast(p,'n0',1);a.equal(v.run.length,200);a.equal(v.rows.get('n59').release,T+60);a.equal(v.downstreamMoved,59);
  a.throws(()=>parse(doc([...ops,op('extra')])),/200/);
  const names=['constructor','toString','ID','id'];a.equal(parse(doc(names.map(id=>op(id)))).byId.size,4);
});
test('exported plans round trip every scenario without changing base request times',()=>{
  const p=parse(sample),t=p.scenario.inspectAt;
  for(const o of p.ops)for(const h of [0,1,90,777,10080]){
    const q=E.parse(E.planJSON(p,o.id,h,t));a.deepEqual(q.ops,p.ops);
    a.equal(q.scenario.focus,o.id);a.equal(q.scenario.holdMinutes,h);a.equal(q.scenario.inspectAt,t);
    a.deepEqual(E.forecast(q,o.id,h).run,E.forecast(p,o.id,h).run);
  }
});
test('CSV keeps UTC seconds, gate, rank, quoted comma and formula-safe label',()=>{
  const o=op('42');o.label='=tag("north",42)';const p=parse(doc([o])),v=E.forecast(p,'42',1),csv=E.csv(p,v,T+70);
  a.match(csv,/"'=tag\(""north"",42\)"/);a.match(csv,/"2026-05-04T08:02:20Z"/);
  a.match(csv,/"Ready","Executor pending"\r\n$/);a.equal(csv.split('\r\n').length,3);
});
test('bounded integer forecasts match a separate tick-by-tick ordered executor',()=>{
  let n=1821;const rnd=k=>((n=(Math.imul(1664525,n)+1013904223)>>>0)%k);
  for(let trial=0;trial<180;trial++){
    const count=2+rnd(16),ops=[];
    for(let i=0;i<count;i++){const q=rnd(160);ops.push(op('k'+i,q,rnd(100),rnd(220),i&&rnd(5)!==0?'k'+rnd(i):null));}
    const p=parse(doc([...ops].reverse())),focus='k'+rnd(count);
    for(const hold of [0,1,2,3,4,5]){
      const v=E.forecast(p,focus,hold),done=new Map();
      for(let tick=0;tick<=550&&done.size<count;tick++){
        for(const o of ops){if(done.has(o.id))continue;if((E.utc(o.queuedAt)-T)+o.delaySeconds>tick||(E.utc(o.requestedAt)-T)+(focus===o.id?hold*60:0)>tick)continue;
          if(o.predecessor!==null&&!done.has(o.predecessor))continue;done.set(o.id,tick);}
      }
      a.equal(done.size,count);
      for(const o of ops){a.equal(v.rows.get(o.id).release-T,done.get(o.id));a.ok(v.rows.get(o.id).shift>=0);}
      a.deepEqual([...v.run].sort((a,b)=>a.release-b.release).map(x=>x.id),v.run.map(x=>x.id));
    }
  }
});
