// Shared helpers: encrypted token file + WHOOP API client + record transform. No secrets are ever written in clear text.
import fs from 'fs'; import crypto from 'crypto';
export const API='https://api.prod.whoop.com';
const keyOf=()=>{ const k=process.env.TOKEN_KEY; if(!k) throw new Error('TOKEN_KEY secret is not set'); return crypto.createHash('sha256').update(k).digest(); };
export function saveToken(file,refresh_token){
  const iv=crypto.randomBytes(12), c=crypto.createCipheriv('aes-256-gcm',keyOf(),iv);
  const enc=Buffer.concat([c.update(JSON.stringify({refresh_token}),'utf8'),c.final()]);
  fs.writeFileSync(file,Buffer.concat([iv,c.getAuthTag(),enc]).toString('base64')); }
export function loadToken(file){
  const b=Buffer.from(fs.readFileSync(file,'utf8').trim(),'base64'), d=crypto.createDecipheriv('aes-256-gcm',keyOf(),b.subarray(0,12));
  d.setAuthTag(b.subarray(12,28)); return JSON.parse(Buffer.concat([d.update(b.subarray(28)),d.final()]).toString('utf8')).refresh_token; }
export async function tokenRequest(params){
  const body=new URLSearchParams({client_id:process.env.WHOOP_CLIENT_ID,client_secret:process.env.WHOOP_CLIENT_SECRET,...params});
  const r=await fetch(API+'/oauth/oauth2/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body});
  const t=await r.text(); if(!r.ok) throw new Error(`WHOOP token endpoint ${r.status}: ${t.slice(0,300)}`);
  return JSON.parse(t); }
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
export async function getAll(pathname,access,start,end){
  const out=[]; let next=null;
  do{ const u=new URL(API+pathname); u.searchParams.set('start',start); u.searchParams.set('end',end); u.searchParams.set('limit','25'); if(next) u.searchParams.set('nextToken',next);
    let r,tries=0; for(;;){ r=await fetch(u,{headers:{Authorization:'Bearer '+access}}); if(r.status===429||r.status>=500){ if(++tries>5) break; await sleep(2000*tries); continue; } break; }
    if(!r.ok) throw new Error(`WHOOP ${pathname} ${r.status}: ${(await r.text()).slice(0,300)}`);
    const j=await r.json(); out.push(...(j.records||[])); next=j.next_token||null; await sleep(300);
  }while(next); return out; }

// ---- transform raw WHOOP records into the dashboard's daily rows (same shape the old scheduled task wrote) ----
const offMin=s=>{ const m=/^([+-])(\d\d):(\d\d)$/.exec(s||''); return m?(m[1]==='-'?-1:1)*(+m[2]*60+ +m[3]):null; };
const local=(iso,off)=>new Date(new Date(iso).getTime()+off*60000).toISOString();
const etDate=iso=>new Date(iso).toLocaleDateString('sv-SE',{timeZone:'America/New_York'});
const STRENGTH=new Set(['weightlifting','strength-trainer','strength_trainer','powerlifting','strength trainer']);
export function toRows({recovery=[],sleep=[],cycles=[],workouts=[]}){
  const sleepById=new Map(sleep.filter(s=>!s.nap&&s.score).map(s=>[s.id,s]));
  const cycByStart=new Map(cycles.map(c=>[String(c.start).slice(0,19),c]));
  const wk=workouts.filter(w=>w.sport_name&&STRENGTH.has(String(w.sport_name).toLowerCase())&&w.start&&w.end).map(w=>{
    const off=offMin(w.timezone_offset)??-300; return {date:local(w.start,off).slice(0,10),min:(new Date(w.end)-new Date(w.start))/60000}; });
  const rows=[];
  for(const r of recovery){ if(!r.score||r.score_state!=='SCORED') continue;
    const s=sleepById.get(r.sleep_id); if(!s||!s.score||!s.score.stage_summary) continue;
    const c=cycByStart.get(String(s.start).slice(0,19))||null;
    const off=offMin(c&&c.timezone_offset)??offMin(s.timezone_offset)??-300;
    const bedL=local(s.start,off), wakeL=local(s.end,off), st=s.score.stage_summary, date=etDate(s.end);
    const sc=c&&c.score||{};
    rows.push({date,rec:r.score.recovery_score,rhr:r.score.resting_heart_rate,hrv_milli:r.score.hrv_rmssd_milli??null,spo2:r.score.spo2_percentage??null,
      strain:sc.strain??null,kilojoule:sc.kilojoule??null,avgHR:sc.average_heart_rate??null,maxHR:sc.max_heart_rate??null,
      light_ms:st.total_light_sleep_time_milli,sws_ms:st.total_slow_wave_sleep_time_milli,rem_ms:st.total_rem_sleep_time_milli,awake_ms:st.total_awake_time_milli,
      eff:s.score.sleep_efficiency_percentage??null,debt_ms:s.score.sleep_needed?.need_from_sleep_debt_milli??null,perf:s.score.sleep_performance_percentage??null,
      consistency:s.score.sleep_consistency_percentage??null,
      strength_min:+wk.filter(w=>w.date===date).reduce((a,w)=>a+w.min,0).toFixed(1),vo2:null,
      bed:bedL.slice(11,16),wake:wakeL.slice(11,16),bedDate:bedL.slice(0,10),cycle_done:!!(c&&c.end)}); }
  rows.sort((a,b)=>a.date<b.date?-1:1); return rows; }
