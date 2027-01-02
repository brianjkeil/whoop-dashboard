// Usage: node build_metrics.mjs <base-days.json> <snapshotsDir> <template.html> <out.html> [supplement.json]
import fs from 'fs';import path from 'path';
const [,, basePath, snapDir, tplPath, outPath, suppPath] = process.argv;
const base = JSON.parse(fs.readFileSync(basePath,'utf8'));
const days = new Map(base.map(d=>[d.date,d]));
const offMin = s => { if(!s) return null; const m=/^([+-])(\d\d):(\d\d)$/.exec(s); return m?(m[1]==='-'?-1:1)*(+m[2]*60+ +m[3]):null; };
const local = (iso,off) => new Date(new Date(iso).getTime()+off*60000).toISOString(); // UTC fields == local wall clock
const files = fs.readdirSync(snapDir).filter(f=>f.endsWith('.json')).sort();
const rec=new Map(), slp=new Map(), cyc=new Map(), cycByStart=new Map();
for(const f of files){ let j; try{ j=JSON.parse(fs.readFileSync(path.join(snapDir,f),'utf8')); }catch{ continue }
  for(const r of j.recovery||[]) if(r.score&&r.score_state==='SCORED') rec.set(r.cycle_id,r);
  for(const s of j.sleep||[]) if(!s.nap&&s.score) slp.set(s.id,s);
  for(const c of j.cycles||[]) if(c.score){ cyc.set(c.id,c); if(c.end) cycByStart.set(String(c.start).slice(0,19),c); } }
let n=0;
for(const r of rec.values()){
  const s=slp.get(r.sleep_id); if(!s) continue; const c=cycByStart.get(String(s.start).slice(0,19))||(cyc.get(r.cycle_id)&&cyc.get(r.cycle_id).end?cyc.get(r.cycle_id):null);
  const off = offMin(c&&c.timezone_offset) ?? offMin(s.timezone_offset) ?? -300;
  const bedL=local(s.start,off), wakeL=local(s.end,off), st=s.score.stage_summary, ms=60000;
  if(!st) continue; const light=st.total_light_sleep_time_milli/ms, sws=st.total_slow_wave_sleep_time_milli/ms, rem=st.total_rem_sleep_time_milli/ms;
  const d={date:wakeL.slice(0,10),rec:r.score.recovery_score,rhr:r.score.resting_heart_rate,hrv:r.score.hrv_rmssd_milli==null?null:+r.score.hrv_rmssd_milli.toFixed(2),
    spo2:r.score.spo2_percentage??null,strain:c?+c.score.strain.toFixed(2):null,kcal:c?Math.round(c.score.kilojoule/4.184):null,
    avgHR:c?c.score.average_heart_rate:null,maxHR:c?c.score.max_heart_rate:null,
    asleepMin:+(light+sws+rem).toFixed(1),lightMin:+light.toFixed(1),deepMin:+sws.toFixed(1),remMin:+rem.toFixed(1),
    awakeMin:+(st.total_awake_time_milli/ms).toFixed(1),eff:s.score.sleep_efficiency_percentage==null?null:+s.score.sleep_efficiency_percentage.toFixed(1),
    debtMin:+((s.score.sleep_needed?.need_from_sleep_debt_milli??0)/ms).toFixed(1),perf:s.score.sleep_performance_percentage??null,cons:s.score.sleep_consistency_percentage??null,
    bed:bedL.slice(11,16),wake:wakeL.slice(11,16),bedDate:bedL.slice(0,10),src:'live'};
  days.set(d.date,d); n++; }
if(suppPath&&fs.existsSync(suppPath)){ const sup=JSON.parse(fs.readFileSync(suppPath,'utf8'));
  for(const [date,vals] of Object.entries(sup)){ let d=days.get(date); if(!d){ if(vals.rec==null) continue; d={date,src:'live'}; days.set(date,d); } for(const [k,v] of Object.entries(vals)) if(v!=null) d[k]=v; } }
const all=[...days.values()].sort((a,b)=>a.date<b.date?-1:1);
// VO2 max estimate (heart-rate-ratio method): 15.3 * HRmax / HRrest, HRmax = 208 - 0.7*age (Tanaka), HRrest = that day's RHR
{ const BORN=new Date('1968-06-24T00:00:00Z').getTime();
  for(const d of all){ if(d.vo2!=null||!d.rhr) continue; const age=(new Date(d.date+'T00:00:00Z').getTime()-BORN)/31557600000;
    d.vo2=+(15.3*(208-0.7*age)/d.rhr).toFixed(1); } }
const stamp=new Date().toLocaleString('sv-SE',{timeZone:'America/New_York'}).slice(0,16);
let card='';
const TIPJS="<script>(function(){if(window.__wtip)return;window.__wtip=1;\nvar t=document.createElement('div');t.setAttribute('aria-hidden','true');t.style.cssText='position:fixed;z-index:9999;pointer-events:none;background:#0f2742;color:#fff;font:600 12px/1.3 -apple-system,system-ui,sans-serif;padding:5px 9px;border-radius:6px;display:none;white-space:nowrap;box-shadow:0 2px 8px rgba(0,0,0,.25)';document.body.appendChild(t);\ndocument.querySelectorAll('svg title').forEach(function(c){var p=c.parentNode;if(p&&p.nodeName.toLowerCase()!=='svg'){p.setAttribute('data-tip',c.textContent);c.remove();}});\nfunction hide(){t.style.display='none'}\nfunction show(e){var n=e.target.closest&&e.target.closest('[data-tip]');if(!n){hide();return}\nt.textContent=n.getAttribute('data-tip');t.style.display='block';var w=t.offsetWidth;\nt.style.left=Math.max(6,Math.min(innerWidth-w-6,e.clientX-w/2))+'px';t.style.top=Math.max(6,e.clientY-t.offsetHeight-14)+'px';}\ndocument.addEventListener('pointermove',show);document.addEventListener('pointerdown',show);document.addEventListener('scroll',hide,true);\n})();</script>";
try{
  const esc=s=>s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
  const md=s=>esc(s).replace(/\*\*(.+?)\*\*/g,'<strong>$1</strong>');
  const log=fs.readFileSync(path.join(snapDir,'..','whoop-daily-log.md'),'utf8'); const m=log.match(/<!-- INSIGHTS:START -->([\s\S]*?)<!-- INSIGHTS:END -->/);
  let goals={sleep_consistency_min_pct:90,sleep_debt_max_min:30,strength_weekly_min:180,strength_weekly_sessions:3};
  try{ goals={...goals,...JSON.parse(fs.readFileSync(path.join(snapDir,'..','whoop-goals.json'),'utf8'))}; }catch{}
  const lines=m?m[1].split('\n').map(l=>l.trim()).filter(Boolean):[];
  const head=(lines.find(l=>l.startsWith('##'))||'## Insights').replace(/^#+\s*/,'');
  const raw=lines.filter(l=>/^\d+\./.test(l)).map(l=>l.replace(/^\d+\.\s*/,''));
  const L=all[all.length-1].date, dayMs=86400000, isoD=ms=>new Date(ms).toISOString().slice(0,10);
  const t0=Date.parse(L+'T00:00:00Z'), byD=new Map(all.map(d=>[d.date,d]));
  const slots=(n,end=t0)=>{const a=[];for(let i=n-1;i>=0;i--){const dd=isoD(end-i*dayMs);a.push({date:dd,d:byD.get(dd)||null})}return a};
  const mean=a=>{const v=a.filter(x=>x!=null);return v.length?v.reduce((s,x)=>s+x,0)/v.length:null};
  const fmtD=s=>new Date(s+'T00:00:00Z').toLocaleDateString('en-US',{month:'short',day:'numeric',timeZone:'UTC'});
  const bars=(arr,key,max,min,isMet,unit,goal)=>{const W=300,H=64,n=arr.length,bw=W/n,gap=Math.max(1.5,bw*.22);let s=`<svg class="spark" viewBox="0 0 ${W} ${H+14}" role="img">`;
    arr.forEach((x,i)=>{const v=x.d?x.d[key]:null; if(v==null){s+=`<rect x="${(i*bw).toFixed(1)}" y="${H-2}" width="${(bw-gap).toFixed(1)}" height="2" rx="1" fill="#e7e0d4"><title>${fmtD(x.date)}: no data</title></rect>`;return}
      const h=Math.max(3,Math.min(1,(v-min)/(max-min))*H),met=isMet(v);
      s+=`<rect x="${(i*bw).toFixed(1)}" y="${(H-h).toFixed(1)}" width="${(bw-gap).toFixed(1)}" height="${h.toFixed(1)}" rx="2" fill="${met?'#2bb3a3':'#b8c4d0'}"><title>${fmtD(x.date)}: ${Math.round(v)}${unit}${met?' (goal met)':''}</title></rect>`});
    const gy=H-Math.min(1,(goal-min)/(max-min))*H; if(goal>0.5) s+=`<line x1="0" x2="${W}" y1="${gy.toFixed(1)}" y2="${gy.toFixed(1)}" stroke="#0f2742" stroke-width="1.2" stroke-dasharray="4 3"/>`;
    s+=`<text x="0" y="${H+11}" class="sx">${fmtD(arr[0].date)}</text><text x="${W}" y="${H+11}" text-anchor="end" class="sx">${fmtD(arr[n-1].date)}</text></svg>`;return s};
  const delta=(now,prev,lowGood,unit,dec=0)=>{if(now==null||prev==null)return'';const d=now-prev;if(Math.abs(d)<Math.pow(10,-dec)/2)return'<span class="dl">no change vs yesterday</span>';const better=(d<0)===lowGood;return `<span class="dl ${better?'up':'dn'}">${d>0?'▲':'▼'} ${Math.abs(d).toFixed(dec)}${unit} vs yesterday · ${better?'better':'worse'}</span>`};
  const pill=(ok,yes,no)=>`<span class="pl ${ok?'ok':'no'}">${ok?'✔ '+yes:'● '+no}</span>`;
  const CT=goals.sleep_consistency_min_pct, DT=goals.sleep_debt_max_min, SW=goals.strength_weekly_min, SS=goals.strength_weekly_sessions;
  // consistency
  const w7=slots(7), w7p=slots(7,t0-dayMs); // every card covers the last 7 days
  const cAvg=mean(w7.map(x=>x.d&&x.d.cons)), cPrev=mean(w7p.map(x=>x.d&&x.d.cons)), cMet=w7.filter(x=>x.d&&x.d.cons!=null&&x.d.cons>=CT).length, cN=w7.filter(x=>x.d&&x.d.cons!=null).length, cLast=byD.get(L)&&byD.get(L).cons;
  // debt
  const dAvg=mean(w7.map(x=>x.d&&x.d.debtMin)), dPrev=mean(w7p.map(x=>x.d&&x.d.debtMin)), dMet=w7.filter(x=>x.d&&x.d.debtMin!=null&&x.d.debtMin<DT).length, dN=w7.filter(x=>x.d&&x.d.debtMin!=null).length, dLast=byD.get(L)&&byD.get(L).debtMin;
  const dMax=Math.max(DT*3,...w7.map(x=>x.d&&x.d.debtMin||0));
  // strength
  const sum=a=>a.reduce((s,x)=>s+((x.d&&x.d.strMin)||0),0);
  const sNow=sum(w7), sPrev=sum(w7p), sSess=w7.filter(x=>x.d&&x.d.strMin>0).length;
  let lastS=null;for(let i=0;i<400;i++){const x=byD.get(isoD(t0-i*dayMs));if(x&&x.strMin>0){lastS=i;break}}
  const sPct=Math.min(100,sNow/SW*100), sMax=Math.max(60,...w7.map(x=>x.d&&x.d.strMin||0));
  const card3=(color,icon,title,status,big,sub,viz,dl,foot)=>`<div class="gc"><div class="gh" style="background:${color}">${icon}${title}${status}</div><div class="gb"><div class="gbig">${big}</div><div class="gsub">${sub}</div>${viz}<div class="gft">${foot}</div>${dl}</div></div>`;
  const ico=d=>`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
  const c1=card3('var(--gold);color:var(--navy)',ico('<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/>'),'SLEEP CONSISTENCY',pill(cAvg>=CT,'On goal','Below goal'),
    `${Math.round(cAvg)}<small>% · 7-day avg</small>`,`Goal: ${CT}% or higher`,bars(w7,'cons',100,40,v=>v>=CT,'%',CT),delta(cAvg,cPrev,false,' pts',1),
    `${cMet} of ${cN} nights met goal${cLast!=null?` · last night ${cLast}%`:''}`);
  const c2=card3('var(--coral);color:#fff',ico('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>'),'SLEEP DEBT',pill(dAvg<DT,'On goal','Above goal'),
    `${Math.round(dAvg)}<small> min · 7-day avg</small>`,`Goal: under ${DT} min`,bars(w7,'debtMin',dMax,0,v=>v<DT,' min',DT),delta(dAvg,dPrev,true,' min',1),
    `${dMet} of ${dN} nights under goal${dLast!=null?` · this morning ${Math.round(dLast)} min`:''}`);
  const c3=card3('var(--navy);color:#fff',ico('<path d="M6 7v10M18 7v10M3 10v4M21 10v4M6 12h12"/>'),'STRENGTH TIME',pill(sNow>=SW,'Goal met','Below goal'),
    `${Math.round(sNow)}<small> of ${SW} min · last 7 days</small>`,`Goal: ${SW} min and ${SS} sessions a week`,
    `<div class="pbar" title="${Math.round(sNow)} of ${SW} min"><i style="width:${sPct.toFixed(0)}%"></i></div>`+bars(w7,'strMin',sMax,0,v=>v>0,' min',0.01),delta(sNow,sPrev,false,' min',0),
    `${sSess} of ${SS} sessions${sNow<SW?` · ${Math.round(SW-sNow)} min to go`:''}${lastS!=null?` · last session ${lastS===0?'today':lastS+' day'+(lastS===1?'':'s')+' ago'}`:''}`);
  // ---- emerging (larger card) ----
  let stt={};try{stt=JSON.parse(fs.readFileSync(path.join(snapDir,'..','insights-state.json'),'utf8')).cur||{}}catch{}
  const FIELD={hrv:'hrv',rhr:'rhr',rec:'rec',deepMin:'deepMin',remMin:'remMin',awakeMin:'awakeMin',eff:'eff',asleepMin:'asleepMin',bedmin:'bedmin',strain:'strain'};
  const val=(d,k)=>{if(!d)return null;if(k==='bedmin'){if(!d.bed)return null;const [h,m]=d.bed.split(':').map(Number);const v=h*60+m;return v<720?v+1440:v}if(k==='strain'&&d.date===L)return null;return d[k]??null};
  const line=(key)=>{const W=420,H=96,pad=6;const pts=slots(7).map(x=>({date:x.date,v:val(x.d,key)}));const vs=pts.map(p=>p.v).filter(v=>v!=null);if(vs.length<5)return'';
    const base=mean(slots(60,t0-7*dayMs).map(x=>val(x.d,key)));const all2=base!=null?vs.concat([base]):vs;let lo=Math.min(...all2),hi=Math.max(...all2);const padv=(hi-lo)*.12||1;lo-=padv;hi+=padv;
    const X=i=>pad+i*(W-2*pad)/6,Y=v=>H-pad-(v-lo)/(hi-lo)*(H-2*pad);const seg=(from,to)=>pts.slice(from,to).map((p,i)=>p.v==null?null:`${X(from+i).toFixed(1)},${Y(p.v).toFixed(1)}`).filter(Boolean).join(' ');
    const fmtv=v=>key==='bedmin'?(()=>{const m=((v%1440)+1440)%1440;return String(Math.floor(m/60)).padStart(2,'0')+':'+String(Math.round(m%60)).padStart(2,'0')})():(Math.abs(v)>=100?Math.round(v):Math.round(v*10)/10);
    let s=`<svg class="trend" viewBox="0 0 ${W} ${H+14}" role="img">`;
    if(base!=null){const by=Y(base).toFixed(1);s+=`<line x1="${pad}" x2="${W-pad}" y1="${by}" y2="${by}" stroke="#0f2742" stroke-width="1.2" stroke-dasharray="4 3"/>`}
    s+=`<polyline points="${seg(0,7)}" fill="none" stroke="#2bb3a3" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>`;
    pts.forEach((p,i)=>{if(p.v!=null)s+=`<circle cx="${X(i).toFixed(1)}" cy="${Y(p.v).toFixed(1)}" r="3.4" fill="#2bb3a3" stroke="#fff" stroke-width="1.5"><title>${fmtD(p.date)}: ${fmtv(p.v)}</title></circle>`});
    return s+`<text x="${pad}" y="${H+11}" class="sx">${fmtD(pts[0].date)}</text><text x="${W-pad}" y="${H+11}" text-anchor="end" class="sx">${fmtD(pts[6].date)}</text></svg><div class="tcap">Dashed line = 60-day baseline${base!=null?' ('+fmtv(base)+(key==='bedmin'?'':'')+')':''} · teal = last 7 days. Hover a dot for the value.</div>`};
  const emRows=raw.slice(5,7).map((r,i)=>{const good=/good sign/.test(r),watch=/worth watching/.test(r);const up=/trending up|drifting later/.test(r);
    return `<div class="er"><div class="et"><span class="ar ${good?'g':watch?'w':''}">${up?'▲':'▼'}</span><div>${md(r)}</div></div>${stt['e'+i+'_key']?line(FIELD[stt['e'+i+'_key']]||stt['e'+i+'_key']):''}</div>`}).join('');
  const emCard=`<div class="gc big2"><div class="gh" style="background:var(--teal);color:#fff">${ico('<path d="M3 17l6-6 4 4 8-8"/><path d="M15 7h6v6"/>')}EMERGING TRENDS<span class="pl ok">Last 7 days vs prior 60</span></div><div class="gb">${emRows||'<div class="gsub">Not enough data yet.</div>'}</div></div>`;
  // ---- focus (larger card) ----
  const paces=[['Sleep consistency',cAvg/CT],['Sleep debt',dAvg>0?DT/dAvg:1],['Strength time',sNow/SW]];
  const worstN=paces.reduce((a,b)=>b[1]<a[1]?b:a)[0];
  const pbars=paces.map(([n,v])=>{const pc=Math.max(0,Math.min(1,v))*100,w=n===worstN;return `<div class="pr${w?' wk':''}"><div class="pn"><span>${n}${w?' <b>· focus</b>':''}</span><span>${Math.round(v*100)}% of goal</span></div><div class="pt" title="${n}: ${Math.round(v*100)}% of goal (last 7 days)"><i style="width:${pc.toFixed(0)}%;background:${w?'#e8765a':'#2bb3a3'}"></i></div></div>`}).join('');
  const sGap=Math.max(0,SW-sNow),sNeed=Math.max(0,SS-sSess);
  const plan=sGap>0?`<div class="plan"><b>To hit the strength goal this week:</b> ${Math.round(sGap)} more minutes${sNeed>0?` (${sNeed===1?'one session of about '+Math.round(sGap)+' min':'about '+Math.round(sGap/sNeed)+' min across '+sNeed+' sessions'})`:''}.</div>`:'<div class="plan"><b>Strength goal met this week.</b> Keep the schedule going.</div>';
  const fCard=`<div class="gc big2"><div class="gh" style="background:var(--navy);color:#fff">${ico('<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="4"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3"/>')}FOCUS · NEXT 7 DAYS<span class="pl no">${worstN}</span></div><div class="gb">${raw[4]?`<div class="ftxt">${md(raw[4])}</div>`:''}<div class="gsub" style="margin-top:12px">Last 7 days against each goal</div>${pbars}${plan}</div></div>`;
  const css=`<style>.sc{margin-top:14px}.sc .gh3{display:flex;justify-content:space-between;align-items:baseline;margin:0 0 8px}.sc h2{margin:0;font-size:15px;font-family:inherit;color:var(--navy);font-weight:600}
  .grid3{display:grid;grid-template-columns:repeat(auto-fit,minmax(270px,1fr));gap:14px}.gc{background:#fff;border:1px solid var(--line);border-radius:12px;overflow:hidden;box-shadow:0 1px 2px rgba(0,0,0,.03)}
  .gh{display:flex;align-items:center;gap:8px;padding:9px 14px;font-weight:700;font-size:12px;letter-spacing:.04em}.gh svg{width:18px;height:18px}.gh .pl{margin-left:auto}
  .pl{font-size:11px;font-weight:700;padding:2px 9px;border-radius:99px;background:#fff;letter-spacing:0}.pl.ok{color:#0b6b5f}.pl.no{color:#a14d1c}
  .gb{padding:12px 14px 12px}.gbig{font-size:34px;font-weight:600;color:var(--ink);line-height:1.1}.gbig small{font-size:13px;color:var(--mute);font-weight:500}.gsub{font-size:12px;color:var(--mute);margin:2px 0 8px}
  .spark{width:100%;height:auto;display:block}.sx{font-size:9px;fill:#5d6b7a}.gft{font-size:12px;color:var(--ink);margin-top:6px}.dl{display:block;font-size:12px;color:var(--mute);margin-top:3px}.dl.up{color:#0b6b5f;font-weight:600}.dl.dn{color:#a14d1c;font-weight:600}
  .pbar{height:10px;border-radius:6px;background:#e7e0d4;margin:0 0 8px;overflow:hidden}.pbar i{display:block;height:100%;background:#2bb3a3;border-radius:6px}
  .focus{background:#fff8e6;border:1px solid #f0dca8;border-radius:10px;padding:10px 14px;margin-top:14px;font-size:14px}.chips{display:grid;grid-template-columns:repeat(auto-fit,minmax(300px,1fr));gap:12px;margin-top:12px}
  .chip{display:flex;gap:10px;background:#fff;border:1px solid var(--line);border-radius:10px;padding:10px 14px;font-size:13px;line-height:1.45}.chip .ar{color:var(--navy);font-size:15px;line-height:1.3}
  details.all{margin-top:12px;background:#fff;border:1px solid var(--line);border-radius:10px;padding:8px 16px}details.all summary{cursor:pointer;font-weight:600;font-size:13px;color:var(--navy)}details.all ol{font-size:13px;line-height:1.55;padding-left:20px}.legend{font-size:11px;color:var(--mute);margin-top:6px}.grid2{display:grid;grid-template-columns:repeat(auto-fit,minmax(380px,1fr));gap:14px;margin-top:14px}.big2 .gb{padding:14px 18px 16px}.er{padding:2px 0 12px}.er+.er{border-top:1px solid var(--line);padding-top:14px}.et{display:flex;gap:10px;font-size:14px;line-height:1.5}.et .ar{font-size:16px;line-height:1.4;color:var(--navy)}.et .ar.g{color:#0b6b5f}.et .ar.w{color:#a14d1c}.trend{width:100%;height:auto;display:block;margin-top:8px}.tcap{font-size:11px;color:var(--mute);margin-top:2px}.ftxt{font-size:15px;line-height:1.55}.pr{margin-top:10px}.pn{display:flex;justify-content:space-between;font-size:13px;color:var(--ink)}.pn b{color:#a14d1c}.pt{height:12px;border-radius:7px;background:#e7e0d4;margin-top:4px;overflow:hidden}.pt i{display:block;height:100%;border-radius:7px}.pr.wk .pn span:first-child{font-weight:700}.plan{margin-top:14px;background:#fff8e6;border:1px solid #f0dca8;border-radius:10px;padding:10px 14px;font-size:14px}</style>`;
  if(raw.length) card=css+`<div class="sc"><div class="gh3"><h2>${esc(head)}</h2></div><div class="grid3">${c1}${c2}${c3}</div><div class="grid2">${fCard}${emCard}</div><div class="legend">Teal bars = goal met that day; grey = not met; dashed line = goal. Hover a bar for the date and value.</div><details class="all"><summary>Read all ${raw.length} insights</summary><ol>${raw.map(r=>'<li>'+md(r)+'</li>').join('')}</ol></details></div>`+TIPJS;
}catch(e){console.error('insights card:',e.message)}
const html=fs.readFileSync(tplPath,'utf8').replace('__DATA__',()=>JSON.stringify(all)).replace('__GENERATED__',stamp).replace('<!--__INSIGHTS__-->',()=>card);
fs.writeFileSync(outPath,html);
console.log(`merged ${n} live days from ${files.length} snapshots; ${all.length} days total, latest ${all[all.length-1].date}`);
