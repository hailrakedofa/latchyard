/* Latchyard: a bounded whole-second rehearsal, not a chain client. */
const Latch = (() => {
  'use strict';
  const SCHEMA = 'latchyard/plan-v1', MAX_OPS = 200, MAX_BYTES = 512 * 1024;
  const MAX_DELAY = 315360000, MAX_HOLD = 10080, MAX_TIME = 253402300799;
  const forbidden = /[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/u;
  function fail(message) { throw new Error(message); }
  function object(x, label) { if (!x || typeof x !== 'object' || Array.isArray(x)) fail(label+' must be an object.'); return x; }
  function fields(obj, keys, label) { for (const k of Object.keys(obj)) if (!keys.includes(k)) fail(label+' contains an unknown field: '+k.slice(0,60)+'.'); }
  function string(x, max, label) {
    if(typeof x !== 'string' || !x.trim() || x !== x.trim() || x.length>max || forbidden.test(x))
      fail(label+' must be 1–'+max+' characters, without outer whitespace or control characters.');
    return x;
  }
  function id(x, label) { if(typeof x!=='string'||!/^[A-Za-z0-9][A-Za-z0-9._-]{0,47}$/.test(x)) fail(label+' needs a 1–48 character ASCII ID (letters, digits, dot, dash or underscore).'); return x; }
  function integer(x, low, high, label) { if (!Number.isSafeInteger(x)||x<low||x>high) fail(label+' must be a whole number from '+low+' to '+high+'.'); return x; }
  const iso = s => new Date(s*1000).toISOString().replace('.000Z','Z');
  function utc(s,label='Timestamp') {
    if(typeof s!=='string'||!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/.test(s)) fail(label+' must use YYYY-MM-DDTHH:mm:ssZ (UTC).');
    const t=Date.parse(s)/1000;
    if(!Number.isSafeInteger(t)||t<31536000||t>MAX_TIME||iso(t)!==s) fail(label+' is not a real UTC time in 1971–9999.');
    return t;
  }
  function boundedTime(s, label) { if(s>MAX_TIME) fail(label+' falls after year 9999.'); return s; }
  function parse(input) {
    if(typeof input!=='string'||input.length>MAX_BYTES||new TextEncoder().encode(input).length>MAX_BYTES)fail('Plan exceeds 512 KiB.');
    let p;try{p=JSON.parse(input.replace(/^\uFEFF/,''));}catch{fail('Invalid JSON. Use a Latchyard plan file or edit the example.');}
    object(p,'Plan');fields(p,['schema','title','minDelaySeconds','operations','scenario'],'Plan');
    if(p.schema!==SCHEMA)fail('Unknown plan schema. Expected '+SCHEMA+'.');
    const title=string(p.title,96,'Plan title'),minimum=integer(p.minDelaySeconds,0,MAX_DELAY,'Minimum delay');
    if(!Array.isArray(p.operations)||p.operations.length<1||p.operations.length>MAX_OPS)fail('A plan needs 1–200 operations.');
    const byId=new Map();
    const ops=p.operations.map((raw,i)=>{
      const pref='Operation '+(i+1);object(raw,pref);fields(raw,['id','label','queuedAt','delaySeconds','requestedAt','predecessor'],pref);
      const key=id(raw.id,pref), label=string(raw.label,96,pref+' label');
      if(byId.has(key))fail('Duplicate operation ID: '+key+'.');
      const queued=utc(raw.queuedAt,pref+' queue time'), delay=integer(raw.delaySeconds,0,MAX_DELAY,pref+' delay');
      if(delay<minimum)fail(key+': scheduling delay is below the fixed minimum of '+minimum+' seconds.');
      const ready=boundedTime(queued+delay,key+' ready time'), requested=utc(raw.requestedAt,pref+' requested time');
      const pred=raw.predecessor===null||raw.predecessor===undefined?null:id(raw.predecessor,pref+' predecessor');
      const op={id:key,label,queued,delay,ready,requested,pred};byId.set(key,op);return op;
    });
    const topo=[],mark=new Map(),stack=[];
    function visit(op) {
      if(mark.get(op.id)===2)return;
      if(mark.get(op.id)===1)fail('Dependency cycle: '+[...stack.slice(stack.indexOf(op.id)),op.id].join(' → ')+'.');
      mark.set(op.id,1);stack.push(op.id);
      if(op.pred!==null){if(!byId.has(op.pred))fail(op.id+': missing predecessor '+op.pred+'.');visit(byId.get(op.pred));}
      stack.pop();mark.set(op.id,2);topo.push(op);
    }
    for(const op of [...ops].sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0))visit(op);
    const scenario={focus:ops[0].id,holdMinutes:0,inspectAt:null};
    if(p.scenario!==undefined){
      const q=object(p.scenario,'Scenario');fields(q,['focus','holdMinutes','inspectAt'],'Scenario');
      scenario.focus=id(q.focus,'Scenario focus');if(!byId.has(scenario.focus))fail('Scenario focus does not exist.');
      scenario.holdMinutes=integer(q.holdMinutes,0,MAX_HOLD,'Scenario hold in minutes');
      if(q.inspectAt!==undefined&&q.inspectAt!==null) scenario.inspectAt=utc(q.inspectAt,'Inspection time');
    }
    const plan={title,minimum,ops,byId,topo,scenario};
    // Catch the end-of-calendar bound without leaving a partially opened plan.
    forecast(plan,scenario.focus,scenario.holdMinutes);
    return plan;
  }
  function forecast(plan,focus,hold){
    if(!plan.byId.has(focus))fail('Unknown operation to hold.');
    integer(hold,0,MAX_HOLD,'Hold in minutes');
    const rows=new Map();let rank=0;
    for(const op of plan.topo){
      const parent=op.pred===null?null:rows.get(op.pred);
      const intent=boundedTime(op.requested+(op.id===focus?hold*60:0),op.id+' held request');
      const base=Math.max(op.ready,op.requested,parent?parent.base:0);
      const release=Math.max(op.ready,intent,parent?parent.release:0),shift=release-base;
      const downstream=!!parent&&(parent.id===focus||parent.downstream);
      const gates=[];
      if(release===op.ready)gates.push('timer');
      if(release===intent)gates.push('executor');
      if(parent&&release===parent.release)gates.push('predecessor');
      rows.set(op.id,{...op,rank:rank++,base,intent,release,shift,downstream,gates});
    }
    const run=[...rows.values()].sort((a,b)=>a.release-b.release||a.rank-b.rank);
    const start=Math.min(...run.map(o=>Math.min(o.queued,o.requested))),end=Math.max(...run.map(o=>o.release));
    // The axis must also work for a single zero-delay operation in the last second of year 9999.
    const first=start===end&&start===MAX_TIME?start-1:start,last=end===start&&end<MAX_TIME?end+1:end;
    return {focus,hold,rows,run,first,last,moved:run.filter(o=>o.shift>0).length,
      downstreamMoved:run.filter(o=>o.downstream&&o.shift>0).length,
      absorbed:run.filter(o=>o.downstream&&!o.shift).length,unrelated:run.filter(o=>!o.downstream&&o.id!==focus).length};
  }
  function state(row,at,view){
    if(at<row.queued)return {clock:'Unset',gate:'Not queued',code:'unset'};
    if(at<row.ready)return {clock:'Waiting',gate:'Timer running',code:'waiting'};
    if(at>=row.release)return {clock:'Done',gate:'Simulated done',code:'done'};
    if(row.pred!==null&&at<view.rows.get(row.pred).release)return {clock:'Ready',gate:'Predecessor pending',code:'blocked'};
    return {clock:'Ready',gate:'Executor pending',code:'ready'};
  }
  function planJSON(plan,focus,hold,at) {
    forecast(plan,focus,hold);
    return JSON.stringify({schema:SCHEMA,title:plan.title,minDelaySeconds:plan.minimum,operations:plan.ops.map(o=>({
      id:o.id,label:o.label,queuedAt:iso(o.queued),delaySeconds:o.delay,requestedAt:iso(o.requested),predecessor:o.pred
    })),scenario:{focus,holdMinutes:hold,inspectAt:iso(at)}},null,2)+'\n';
  }
  function cell(x){
    let s=String(x);if(/^[=+\-@\t\r]/.test(s))s="'"+s;
    return '"'+s.replaceAll('"','""')+'"';
  }
  function csv(plan,view,at){
    const header=['order','operation_id','label','predecessor','queued_at_utc','timer_ready_utc','requested_utc','held_request_utc','baseline_slot_utc','scenario_slot_utc','shift_seconds','binding_gates','inspect_at_utc','rehearsed_clock','execution_gate'];
    return [header,...view.run.map((o,i)=>{const s=state(o,at,view);return [i+1,o.id,o.label,o.pred??'',iso(o.queued),iso(o.ready),iso(o.requested),iso(o.intent),iso(o.base),iso(o.release),o.shift,o.gates.join('+'),iso(at),s.clock,s.gate];})].map(row=>row.map(cell).join(',')).join('\r\n')+'\r\n';
  }
  return {SCHEMA,MAX_OPS,MAX_BYTES,MAX_HOLD,MAX_TIME,parse,forecast,state,utc,iso,planJSON,csv};
})();
if(typeof module==='object'&&module.exports)module.exports=Latch;
