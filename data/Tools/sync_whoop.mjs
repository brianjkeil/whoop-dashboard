// Pulls the last ~25 days from WHOOP (direct API), writes data/live-rows.json and the daily-log table.
// Usage: node sync_whoop.mjs                      (live; needs WHOOP_CLIENT_ID, WHOOP_CLIENT_SECRET, TOKEN_KEY, data/token.enc)
//        node sync_whoop.mjs --snapshot in.json out.json   (offline test: transform a saved raw pull)
import fs from 'fs'; import path from 'path'; import {fileURLToPath} from 'url';
import {loadToken,saveToken,tokenRequest,getAll,toRows} from './whoop_lib.mjs';
const TOOLS=path.dirname(fileURLToPath(import.meta.url)), DATA=path.dirname(TOOLS);
if(process.argv[2]==='--snapshot'){ const j=JSON.parse(fs.readFileSync(process.argv[3],'utf8')); fs.writeFileSync(process.argv[4],JSON.stringify(toRows(j),null,1)); process.exit(0); }
const tokFile=path.join(DATA,'token.enc');
const t=await tokenRequest({grant_type:'refresh_token',refresh_token:loadToken(tokFile),scope:'offline'});
saveToken(tokFile,t.refresh_token); // WHOOP rotates refresh tokens: persist the new one immediately
const end=new Date(), start=new Date(end.getTime()-26*864e5), S=start.toISOString(), E=end.toISOString();
const [recovery,sleep,cycles,workouts]=[];
const rec=await getAll('/developer/v2/recovery',t.access_token,S,E), slp=await getAll('/developer/v2/activity/sleep',t.access_token,S,E),
      cyc=await getAll('/developer/v2/cycle',t.access_token,S,E), wko=await getAll('/developer/v2/activity/workout',t.access_token,S,E);
console.log(`pulled recovery ${rec.length}, sleep ${slp.length}, cycles ${cyc.length}, workouts ${wko.length}`);
if(!rec.length||!slp.length) throw new Error('WHOOP returned no recovery/sleep records; refusing to overwrite data');
const rows=toRows({recovery:rec,sleep:slp,cycles:cyc,workouts:wko});
if(!rows.length) throw new Error('No scored days derived');
fs.writeFileSync(path.join(DATA,'live-rows.json'),JSON.stringify(rows));
// daily log table (one row per date)
const lp=path.join(DATA,'whoop-daily-log.md'); let log=fs.existsSync(lp)?fs.readFileSync(lp,'utf8'):'<!-- INSIGHTS:START -->\n<!-- INSIGHTS:END -->\n\n| Date | Recovery % | HRV (ms) | RHR | SpO2 % | Day strain | Sleep (h) | Sleep % |\n|---|---|---|---|---|---|---|---|\n';
const f=(v,n)=>v==null?'':(+v).toFixed(n);
for(const r of rows){ const line=`| ${r.date} | ${r.rec} | ${f(r.hrv_milli,1)} | ${r.rhr} | ${f(r.spo2,1)} | ${r.cycle_done?f(r.strain,1):''} | ${f((r.light_ms+r.sws_ms+r.rem_ms)/3600000,1)} | ${r.perf??''} |`;
  const re=new RegExp('^\\| '+r.date+' \\|.*$','m'); if(re.test(log)) log=log.replace(re,line); else log=log.trimEnd()+'\n'+line+'\n'; }
fs.writeFileSync(lp,log);
console.log(`sync_whoop: ${rows.length} days, newest ${rows[rows.length-1].date}`);
