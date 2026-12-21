import {readFile,writeFile} from 'node:fs/promises';
const load=name=>readFile(new URL('../'+name,import.meta.url),'utf8');
let html=await load('src/shell.html');
for(const [token,value] of [['STYLE',await load('src/style.css')],['ENGINE',await load('src/engine.js')],['DEMO',JSON.stringify(JSON.parse(await load('examples/harbor-handover.json'))).replaceAll('<','\\u003c')],['APP',await load('src/app.js')]]) {
  const mark='/* @'+token+' */';if(html.split(mark).length!==2)throw Error('Expected marker '+mark+' exactly once.');
  html=html.replace(mark,()=>value.trim());
}
await writeFile(new URL('../Latchyard.html',import.meta.url),html);
console.log('Built Latchyard.html ('+Buffer.byteLength(html)+' bytes).');
