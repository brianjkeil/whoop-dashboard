// Usage (run from anywhere): node refresh_pages.mjs
// Reads WHOOP Data/live-rows.json (written by the daily task), merges it into the permanent stores,
// then rebuilds whoop-dashboard.html (combined) and whoop-sleep-timing.html.
import fs from 'fs'; import path from 'path'; import {fileURLToPath} from 'url'; import {execFileSync} from 'child_process';
const TOOLS=path.dirname(fileURLToPath(import.meta.url)), DATA=path.dirname(TOOLS), HOME=path.dirname(DATA);
const rj=(p,dflt)=>{try{return JSON.parse(fs.readFileSync(p,'utf8'))}catch{return dflt}};
const rowsIn=rj(path.join(DATA,'live-rows.json'),[]);
const suppPath=path.join(DATA,'metrics-supplement.json'), supp=rj(suppPath,{});
const timesPath=path.join(DATA,'whoop-sleep-times.json'), times=rj(timesPath,[]);
const r1=(v,n=1)=>v==null?null:+(+v).toFixed(n), ms=60000;
let upd=0;
for(const r of rowsIn){ if(!r||!r.date||r.rec==null) continue;
  const o={rec:r.rec,rhr:r.rhr,hrv:r1(r.hrv_milli,2),spo2:r1(r.spo2,1),
    asleepMin:(r.light_ms!=null)?r1((r.light_ms+r.sws_ms+r.rem_ms)/ms):null,lightMin:r1(r.light_ms/ms),deepMin:r1(r.sws_ms/ms),remMin:r1(r.rem_ms/ms),
    awakeMin:r1(r.awake_ms/ms),eff:r1(r.eff),debtMin:r1(r.debt_ms/ms),perf:r.perf??null,bed:r.bed??null,wake:r.wake??null,bedDate:r.bedDate??null,cons:r.consistency??null,strMin:r.strength_min==null?null:r1(r.strength_min),vo2:r.vo2??null};
  if(r.cycle_done){ Object.assign(o,{strain:r1(r.strain,2),kcal:r.kilojoule==null?null:Math.round(r.kilojoule/4.184),avgHR:r.avgHR??null,maxHR:r.maxHR??null}); }
  const clean={}; for(const [k,v] of Object.entries(o)) if(v!=null&&!Number.isNaN(v)) clean[k]=v;
  supp[r.date]=Object.assign(supp[r.date]||{},clean); upd++;
  if(r.bed&&r.wake){ const e={date:r.date,bed:r.bed,bedDate:r.bedDate||r.date,wake:r.wake}; const i=times.findIndex(t=>t.date===r.date); if(i>=0)times[i]=e; else times.push(e); } }
times.sort((a,b)=>a.date<b.date?-1:1);
fs.writeFileSync(suppPath,JSON.stringify(Object.fromEntries(Object.entries(supp).sort())));
fs.writeFileSync(timesPath,JSON.stringify(times));
// metrics page
execFileSync('node',[path.join(TOOLS,'build_metrics.mjs'),path.join(TOOLS,'metrics-base-days.json'),path.join(DATA,'Snapshots'),path.join(TOOLS,'metrics-template.html'),path.join(HOME,'whoop-dashboard.html'),suppPath],{stdio:'inherit'});
// sleep timing page
const tpl=fs.readFileSync(path.join(TOOLS,'sleep-timing-template.html'),'utf8');
const D=times.map(t=>[t.date,t.bed,t.wake]);
fs.writeFileSync(path.join(HOME,'whoop-sleep-timing.html'),tpl.replace('__DATA__',JSON.stringify(D)));
console.log(`refresh_pages: merged ${upd} rows; sleep-times ${times.length} nights, latest ${times[times.length-1]?.date}`);
