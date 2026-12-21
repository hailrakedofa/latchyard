(() => {
  const $=id=>document.getElementById(id), fmtNum=n=>n.toLocaleString('en-US');
  function el(tag,cl,value){const n=document.createElement(tag);if(cl)n.className=cl;if(value!==undefined)n.textContent=value;return n;}
  const txt=(id,value)=>{$(id).textContent=value;};
  const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
  const date=s=>Latch.iso(s).slice(0,10);
  function time(s){const t=Latch.iso(s).slice(11,19);return t.endsWith(':00')?t.slice(0,5):t;}
  const stamp=s=>date(s)+' '+time(s)+' UTC';
  function span(s){
    if(s===0)return '0m';
    const d=Math.floor(s/86400),h=Math.floor(s%86400/3600),m=Math.floor(s%3600/60),sec=s%60;
    return [d?d+'d':'',h?h+'h':'',m?m+'m':'',sec?sec+'s':''].filter(Boolean).join(' ');
  }
  function plus(s){return s?'+'+span(s):'0m';}
  function msg(where,value){txt(where,value);$(where).hidden=!value;}
  function announce(s){txt('announce',s);}
  let plan,v,focus,hold,at,selected,page=0,expanded=false,fileVersion=0;
  const PAGE=14;
  function importText(s,example=false){
    const next=Latch.parse(s),q=next.scenario,view=Latch.forecast(next,q.focus,q.holdMinutes);
    const cursor=clamp(q.inspectAt??view.first,view.first,view.last);
    plan=next;v=view;focus=q.focus;hold=q.holdMinutes;at=cursor;
    selected=example&&plan.byId.has('open-route')?'open-route':focus;
    page=0;expanded=false;$('search').value='';msg('control-error','');msg('time-error','');
    $('focus').replaceChildren(...plan.ops.map(o=>{const opt=el('option','',o.label+' · '+o.id);opt.value=o.id;return opt;}));
    renderAll();
    const note=q.inspectAt!==null&&q.inspectAt!==at?' Inspection cursor moved to the nearest point on the timeline.':'';
    announce('Opened '+plan.title+'. '+plan.ops.length+' operations.'+note);
  }
  function changeScenario(key,h){
    let next;try{next=Latch.forecast(plan,key,h);}catch(error){msg('control-error',error.message);$('focus').value=focus;$('hold').value=String(hold);return;}
    v=next;focus=key;hold=h;at=clamp(at,v.first,v.last);msg('control-error','');msg('time-error','');renderAll();
    announce('Scenario updated. '+v.downstreamMoved+' dependent operations move later.');
  }
  function renderAll(){
    txt('desk-title',plan.title);txt('board-meta',plan.ops.length+' operations  /  fixed minimum '+span(plan.minimum)+'  /  '+(date(v.first)===date(v.last)?date(v.first):date(v.first)+' to '+date(v.last))+' UTC');
    txt('held',plus(hold*60));txt('later',String(v.downstreamMoved));txt('absorbed',String(v.absorbed));
    const last=Math.max(...v.run.map(o=>o.release));txt('last',time(last));$('last').title=stamp(last);
    $('focus').value=focus;$('hold').value=String(hold);$('baseline').disabled=!hold;
    const ticks=[0,.25,.5,.75,1].map(f=>{const t=Math.round(v.first+(v.last-v.first)*f);const item=el('span','',time(t));item.title=stamp(t);if(date(v.first)!==date(v.last))item.textContent=date(t).slice(5)+' '+time(t);return item;});
    $('ticks').replaceChildren(...ticks);renderRows();renderCursor();renderSheet();
  }
  function matches(){
    const q=$('search').value.trim().toLowerCase();
    return plan.ops.map(o=>v.rows.get(o.id)).filter(o=>(o.label+' '+o.id).toLowerCase().includes(q));
  }
  function pct(t){return clamp((t-v.first)/(v.last-v.first)*100,0,100);}
  function segment(rail,cls,a,b){if(a===b)return;const n=el('i','segment '+cls);n.style.left=pct(a)+'%';n.style.width=(pct(b)-pct(a))+'%';rail.append(n);}
  function marker(rail,cls,t){const n=el('i',cls);n.style.left=pct(t)+'%';rail.append(n);}
  function renderRows(){
    const match=matches();page=clamp(page,0,Math.max(0,Math.ceil(match.length/PAGE)-1));
    const box=$('tracks');const frag=document.createDocumentFragment();
    for(const o of match.slice(page*PAGE,(page+1)*PAGE)){
      const btn=el('button','track');btn.type='button';btn.dataset.id=o.id;btn.setAttribute('aria-pressed',String(o.id===selected));
      btn.setAttribute('aria-label',o.label+', '+o.id+'. Baseline '+stamp(o.base)+', scenario '+stamp(o.release)+'. '+(o.shift?plus(o.shift)+' later.':'Unchanged.')+' Inspect operation.');
      const lab=el('span','lab');lab.append(el('strong','row-name',o.label),el('span','rowkey',o.id+(o.pred?' · after '+o.pred:'')));
      const rail=el('span','rail');rail.setAttribute('aria-hidden','true');
      segment(rail,'timer',o.queued,o.ready);segment(rail,'hold',o.ready,o.release);
      marker(rail,'post qmark',o.queued);marker(rail,'post bmark',o.base);marker(rail,'post smark',o.release);marker(rail,'needle',at);
      btn.append(lab,rail,el('span','delta'+(o.shift?' gain':''),o.shift?plus(o.shift):'No shift'));frag.append(btn);
    }
    box.replaceChildren(frag);$('not-found').hidden=!!match.length;$('pages').hidden=match.length<=PAGE;
    txt('page',(page+1)+' / '+Math.max(1,Math.ceil(match.length/PAGE)));$('prev').disabled=page===0;$('next').disabled=(page+1)*PAGE>=match.length;
  }
  function select(key,moveToDetail=false){
    if(!v.rows.has(key))return;selected=key;
    for(const b of $('tracks').children)b.setAttribute('aria-pressed',String(b.dataset.id===selected));
    renderDetail();if(moveToDetail)$('detail-title').focus();
    announce('Inspecting '+plan.byId.get(key).label+'. '+Latch.state(v.rows.get(key),at,v).gate+'.');
  }
  function renderCursor(){
    const s=$('cursor');s.min=String(v.first);s.max=String(v.last);s.value=String(at);s.setAttribute('aria-valuetext',stamp(at));
    txt('cursor-key','Cursor '+time(at));txt('cursor-stamp',stamp(at));txt('start-time',time(v.first)+' UTC');txt('end-time',time(v.last)+' UTC');
    const local=n=>Latch.iso(n).slice(0,-1);
    $('at').min=local(v.first);$('at').max=local(v.last);$('at').value=local(at);
    for(const line of $('tracks').querySelectorAll('.needle'))line.style.left=pct(at)+'%';
    renderDetail();
  }
  function renderDetail(){
    const o=v.rows.get(selected),s=Latch.state(o,at,v),p=o.pred===null?null:v.rows.get(o.pred);
    txt('detail-title',o.label);txt('detail-id',o.id);txt('state-tag',s.gate);$('state-tag').dataset.code=s.code;
    const why=s.code==='blocked'?'The timer is Ready, but '+p.label+' is not projected Done until '+stamp(p.release)+'.':
      s.code==='waiting'?'The timer has not elapsed. It becomes Ready at '+stamp(o.ready)+'.':
      s.code==='ready'?'The timer and predecessor gates are clear. The executor is not expected before '+stamp(o.intent)+'.':
      s.code==='done'?'This call would be Done at the cursor if the ordered run sheet succeeded. This is not an on-chain receipt.':
      'The operation is not queued at the inspection time; its planned queue time is '+stamp(o.queued)+'.';
    txt('explain',why);
    const items=[['Clock state',s.clock+(s.clock==='Done'?' (projected)':'')],['Predecessor',p?p.label:'None'],['Timer ready',stamp(o.ready)],['Held request',stamp(o.intent)],['Baseline slot',stamp(o.base)],['Scenario slot',stamp(o.release)]];
    $('detail-grid').replaceChildren(...items.map(([k,val])=>{const d=el('div');d.append(el('dt','',k),el('dd','',val));return d;}));$('jump-gate').hidden=!p;
  }
  function renderSheet(){
    txt('paper-meta',plan.title+' · '+plus(hold*60)+' on '+focus+' · projected operations: '+v.run.length);
    const count=expanded?v.run.length:Math.min(8,v.run.length);
    $('sheet-rows').replaceChildren(...v.run.slice(0,count).map((o,i)=>{
      const d=el('div','run');const t=el('time','',stamp(o.release));t.dateTime=Latch.iso(o.release);
      const what=el('div','run-op');what.append(el('b','',o.label),el('small','run-id',o.id+(o.pred?' · after '+o.pred:'')));
      d.append(el('span','num',String(i+1).padStart(2,'0')),what,t,el('span','why',o.gates.join(' + ')));return d;
    }));
    $('show-more').hidden=v.run.length<=8;txt('show-more',expanded?'Show first 8':'Show all '+v.run.length+' slots');
  }
  function save(name,type,contents){
    const url=URL.createObjectURL(new Blob([contents],{type}));const a=document.createElement('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1500);announce('Prepared '+name+' for download.');
  }
  $('demo').addEventListener('click',()=>importText(JSON.stringify(DEMO),true));
  $('focus').addEventListener('change',()=>changeScenario($('focus').value,hold));
  $('hold').addEventListener('change',()=>{
    const val=$('hold').value;
    if(!/^\d{1,5}$/.test(val)||Number(val)>Latch.MAX_HOLD){msg('control-error','Enter a whole number from 0 to 10,080 minutes. The previous scenario is still displayed.');return;}
    changeScenario(focus,Number(val));
  });
  $('baseline').addEventListener('click',()=>changeScenario(focus,0));$('sample-slip').addEventListener('click',()=>changeScenario(focus,90));
  $('search').addEventListener('input',()=>{page=0;renderRows();announce(matches().length+' matching operations.');});
  $('prev').addEventListener('click',()=>{page--;renderRows();if($('prev').disabled)$('next').focus();});
  $('next').addEventListener('click',()=>{page++;renderRows();if($('next').disabled)$('prev').focus();});
  $('tracks').addEventListener('click',e=>{const b=e.target.closest('button[data-id]');if(b)select(b.dataset.id);});
  $('jump-gate').addEventListener('click',()=>{const p=v.rows.get(selected).pred;if(!p)return;$('search').value='';page=Math.floor(plan.ops.findIndex(o=>o.id===p)/PAGE);renderRows();select(p,true);});
  $('cursor').addEventListener('input',()=>{at=Number($('cursor').value);msg('time-error','');renderCursor();});
  function go(){
    try{let val=$('at').value;if(val.length===16)val+=':00';const t=Latch.utc(val+'Z','Inspection time');if(t<v.first||t>v.last)throw Error('Choose a time inside this timeline: '+stamp(v.first)+' through '+stamp(v.last)+'.');
      at=t;msg('time-error','');renderCursor();announce('Cursor set to '+stamp(at)+'.');
    }catch(error){msg('time-error',error.message);}
  }
  $('jump').addEventListener('click',go);$('at').addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();go();}});
  let printExpanded=false;
  window.addEventListener('beforeprint',()=>{printExpanded=expanded;expanded=true;renderSheet();});
  window.addEventListener('afterprint',()=>{expanded=printExpanded;renderSheet();});
  $('print').addEventListener('click',()=>window.print());
  $('show-more').addEventListener('click',()=>{expanded=!expanded;renderSheet();});
  $('export-csv').addEventListener('click',()=>save('latchyard-run-sheet.csv','text/csv;charset=utf-8',Latch.csv(plan,v,at)));
  $('export-plan').addEventListener('click',()=>save('latchyard-plan.json','application/json',Latch.planJSON(plan,focus,hold,at)));
  $('open').addEventListener('click',()=>{fileVersion++;$('jsontext').value=Latch.planJSON(plan,focus,hold,at);$('jsonfile').value='';txt('file-note','');msg('import-error','');$('editor').showModal();$('jsonfile').focus();});
  const close=()=>{$('editor').close();};$('close').addEventListener('click',close);$('cancel').addEventListener('click',close);
  $('editor').addEventListener('close',()=>{if(!$('editor').open){fileVersion++;$('open').focus();}});
  $('jsontext').addEventListener('input',()=>{fileVersion++;txt('file-note','');msg('import-error','');});
  $('jsonfile').addEventListener('change',async()=>{
    const f=$('jsonfile').files[0];if(!f)return;const ticket=++fileVersion;
    try{if(f.size>Latch.MAX_BYTES)throw Error('Plan exceeds 512 KiB.');
      const s=await f.text();if(ticket!==fileVersion)return;$('jsontext').value=s;txt('file-note','Loaded '+f.name+'. Choose Open this plan to apply.');msg('import-error','');
    }catch(e){if(ticket===fileVersion)msg('import-error',e.message);}
  });
  $('apply').addEventListener('click',()=>{try{importText($('jsontext').value);close();}catch(e){msg('import-error',e.message+' The current plan is unchanged.');}});
  importText(JSON.stringify(DEMO),true);
})();
