#!/usr/bin/env python3
"""Rewrites the INSIGHTS block of whoop-daily-log.md: 5 insights on three goals (sleep consistency,
sleep debt, strength time) + 2 emerging trends. Numbers that changed since the previous day are bolded.
Targets: ../whoop-goals.json. State for change-detection: ../insights-state.json.
Usage: update_insights.py            (normal)
       update_insights.py --seed YYYY-MM-DD   (compute as of that date, store as the 'previous day' baseline only)"""
import json,re,os,sys,math,datetime as dt
HERE=os.path.dirname(os.path.abspath(__file__)); A=os.path.dirname(HERE)+os.sep
seed=sys.argv[sys.argv.index('--seed')+1] if '--seed' in sys.argv else None
G=json.load(open(A+'whoop-goals.json'))
CT,DT,SW,SS=G['sleep_consistency_min_pct'],G['sleep_debt_max_min'],G['strength_weekly_min'],G['strength_weekly_sessions']
base=json.load(open(HERE+'/metrics-base-days.json')); sup=json.load(open(A+'metrics-supplement.json'))
d={x['date']:dict(x) for x in base}
for k,v in sup.items(): d.setdefault(k,{'date':k}).update(v)
lp=A+'live-rows.json'
mins=lambda v: None if v is None else round(v/60000,1)
if os.path.exists(lp):
    for r in json.load(open(lp)):
        o=d.setdefault(r['date'],{'date':r['date']})
        for k,v in (('rec',r.get('rec')),('cons',r.get('consistency')),('debtMin',None if r.get('debt_ms') is None else round(r['debt_ms']/60000,1)),('strMin',r.get('strength_min')),('bed',r.get('bed')),('wake',r.get('wake')),
            ('rhr',r.get('rhr')),('hrv',r.get('hrv_milli')),('eff',r.get('eff')),('deepMin',mins(r.get('sws_ms'))),('remMin',mins(r.get('rem_ms'))),('awakeMin',mins(r.get('awake_ms'))),
            ('asleepMin',None if r.get('light_ms') is None else mins(r['light_ms']+r['sws_ms']+r['rem_ms']))):
            if v is not None: o[k]=v
D=[d[k] for k in sorted(d) if not seed or k<=seed]; last=D[-1]; ld=last['date']; L=dt.date.fromisoformat(ld)
# change tracking
sp=A+'insights-state.json'
try: st=json.load(open(sp))
except Exception: st={}
if seed: prev={}
elif st.get('date')==ld: prev=st.get('prev',{})
else: prev=st.get('cur',{})
cur={}
def N(key,text):
    cur[key]=text
    return f"**{text}**" if (key in prev and prev[key]!=text) else text
def win(n,skip=0):
    e=L-dt.timedelta(days=skip); s=e-dt.timedelta(days=n-1)
    return [x for x in D if s.isoformat()<=x['date']<=e.isoformat()]
def avg(v):
    v=[x for x in v if x is not None]; return sum(v)/len(v) if v else None
f0=lambda v:f"{v:.0f}"
def trend(a,b,lowgood=False,tol=1.0):
    if a is None or b is None: return ''
    dv=a-b
    if abs(dv)<tol: return 'flat'
    return 'improving' if (dv<0)==lowgood else 'slipping'
w7,p7=win(7),win(7,7)
cons7=avg([x.get('cons') for x in w7]); consP=avg([x.get('cons') for x in p7])
cn=[x for x in w7 if x.get('cons') is not None]; cmet=sum(1 for x in cn if x['cons']>=CT)
dn=[x for x in w7 if x.get('debtMin') is not None]; dmet=sum(1 for x in dn if x['debtMin']<DT)
debt7=avg([x.get('debtMin') for x in w7]); debtP=avg([x.get('debtMin') for x in p7])
s7=sum(x.get('strMin') or 0 for x in w7); n7=sum(1 for x in w7 if (x.get('strMin') or 0)>0)
lastS=[x['date'] for x in D if (x.get('strMin') or 0)>0]; since=(L-dt.date.fromisoformat(lastS[-1])).days if lastS else None
# 1
i1=(f"**Sleep consistency.** The 7-day average is {N('c_avg',f0(cons7)+'%')} against your {CT}% goal ({N('c_trend',trend(cons7,consP))}; prior 7 days {N('c_prior',f0(consP)+'%')}), "
    f"and {N('c_met',str(cmet))} of the last {len(cn)} nights met the goal"
    +(f"; last night was {N('c_last',str(last['cons'])+'%')}." if last.get('cons') is not None else "."))
# 2
i2=(f"**Sleep debt.** It averages {N('d_avg',f0(debt7)+' min')} against your {DT}-min ceiling ({N('d_trend',trend(debt7,debtP,True,3))} versus {N('d_prior',f0(debtP)+' min')} in the prior 7 days), "
    f"with {N('d_met',str(dmet))} of {len(dn)} nights under the ceiling"
    +(f"; this morning started at {N('d_last',f0(last['debtMin'])+' min')}." if last.get('debtMin') is not None else "."))
# 3
gap=SW-s7
i3=(f"**Strength time.** You have {N('s_7',f0(s7)+' min')} in the last 7 days against your {SW}-min goal ({N('s_n7',str(n7))} of {SS} sessions). "
    +(f"That leaves you {N('s_gap',f0(gap)+' min')} short" if gap>0 else "You have hit the weekly goal")
    +(f", and the last session was {N('s_since',str(since)+' day'+('s' if since!=1 else ''))} ago." if since is not None else "."))
# 4
r90=win(90); idx={x['date']:x for x in D}
def cmp(pred,ok):
    a=[x['rec'] for x in r90 if x.get('rec') is not None and ok(x) and pred(x)]
    b=[x['rec'] for x in r90 if x.get('rec') is not None and ok(x) and not pred(x)]
    return a,b
ca,cb=cmp(lambda x:x['cons']>=CT,lambda x:x.get('cons') is not None)
da,db=cmp(lambda x:x['debtMin']<DT,lambda x:x.get('debtMin') is not None)
sa=[];sb=[]
for x in r90:
    p=idx.get((dt.date.fromisoformat(x['date'])-dt.timedelta(days=1)).isoformat())
    if p and x.get('rec') is not None and p.get('strMin') is not None: (sa if p['strMin']>0 else sb).append(x['rec'])
parts=[]
if ca and cb: parts.append(f"Recovery averages {N('r_ca',f0(avg(ca))+'%')} when consistency meets goal ({N('r_can',str(len(ca)))} days) versus {N('r_cb',f0(avg(cb))+'%')} when it does not ({N('r_cbn',str(len(cb)))})")
if da and db: parts.append(f"{N('r_da',f0(avg(da))+'%')} with debt under the ceiling ({N('r_dan',str(len(da)))}) versus {N('r_db',f0(avg(db))+'%')} above it ({N('r_dbn',str(len(db)))})")
i4="**How the goals relate to recovery (last 90 days).** "+("; ".join(parts)+"." if parts else "Not enough data yet.")
if sa and sb: i4+=f" The morning after a strength day, recovery averages {N('r_sa',f0(avg(sa))+'%')} ({N('r_san',str(len(sa)))} days) versus {N('r_sb',f0(avg(sb))+'%')} after other days ({N('r_sbn',str(len(sb)))})."
# 5
sc={'sleep consistency':cons7/CT,'sleep debt':(DT/debt7 if debt7 else 9),'strength time':s7/SW}
worst=min(sc,key=sc.get); rec7=avg([x.get('rec') for x in w7])
act={'sleep consistency':f"hold bed and wake times within about 30 minutes of each other every night (last night: bed {last.get('bed','n/a')}, wake {last.get('wake','n/a')})",
     'sleep debt':"protect the earlier bedtime on the next two nights to pay the debt down",
     'strength time':f"schedule {max(1,SS-n7)} more strength session{'s' if SS-n7!=1 else ''} before the week ends ({f0(max(gap,0))} min needed)"}
i5=f"**Focus for the next 7 days: {N('focus',worst)}.** It is the goal furthest from target (last 7 days at {N('focus_pct',f0(sc[worst]*100)+'%')} of goal); {act[worst]}. For context, recovery is {N('rec_today',str(last['rec'])+'%')} today against a 7-day average of {N('rec_7',f0(rec7)+'%')}."
# 6-7 emerging
def tmin(s):
    if not s: return None
    h,m=s.split(':'); v=int(h)*60+int(m); return v+1440 if v<720 else v
def series(key):
    out={}
    for x in D:
        if key=='bedmin': v=tmin(x.get('bed'))
        elif key=='strain': v=x.get('strain') if x['date']!=ld else None
        else: v=x.get(key)
        if v is not None: out[x['date']]=v
    return out
M=[('hrv','HRV','ms',1,1),('rhr','resting heart rate','bpm',1,-1),('rec','recovery','%',0,1),('deepMin','deep sleep','min',0,1),('remMin','REM sleep','min',0,1),
   ('awakeMin','time awake in bed','min',0,-1),('eff','sleep efficiency','%',1,1),('asleepMin','time asleep','min',0,1),('bedmin','bedtime','',0,0),('strain','day strain','',1,0)]
def avgw(s,end,n): return [s[(end-dt.timedelta(days=i)).isoformat()] for i in range(n) if (end-dt.timedelta(days=i)).isoformat() in s]
cands=[]
for key,name,unit,dec,good in M:
    s=series(key); e=L if key!='strain' else L-dt.timedelta(days=1)
    r7=avgw(s,e,7); bs=avgw(s,e-dt.timedelta(days=7),60)
    if len(r7)<5 or len(bs)<30: continue
    m7=sum(r7)/len(r7); mb=sum(bs)/len(bs); sd=(sum((v-mb)**2 for v in bs)/len(bs))**.5
    if sd==0: continue
    z=(m7-mb)/(sd/math.sqrt(len(r7))); sn=None
    for back in range(7,365):
        w=avgw(s,e-dt.timedelta(days=back),7)
        if len(w)>=5:
            mw=sum(w)/len(w)
            if (z>0 and mw>=m7) or (z<0 and mw<=m7): sn=back; break
    cands.append((abs(z),key,name,unit,dec,good,m7,mb,z,sn))
cands.sort(reverse=True)
def fv(key,v,dec):
    if key=='bedmin': v=v%1440; return f"{int(v//60):02d}:{int(v%60):02d}"
    return f"{v:.{dec}f}"
emerg=[]
for slot,(_,key,name,unit,dec,good,m7,mb,z,sn) in enumerate(cands[:2]):
    up=z>0; k=f"e{slot}"; u=(' '+unit) if unit else ''
    if key=='bedmin':
        verb="later" if up else "earlier"; head=f"**Bedtime is drifting {verb}.**"
        body=f"The 7-day average is {N(k+'_7',fv(key,m7,dec))} versus {N(k+'_b',fv(key,mb,dec))} over the prior 60 days ({N(k+'_d',f'{abs(m7-mb):.0f} min')} {verb})."
    else:
        verb="up" if up else "down"; tone="" if good==0 else (" (a good sign)" if (good>0)==up else " (worth watching)")
        head=f"**{name[0].upper()+name[1:] if key!='hrv' else 'HRV'} is trending {verb}{tone}.**"
        body=f"The 7-day average is {N(k+'_7',fv(key,m7,dec)+u)} versus {N(k+'_b',fv(key,mb,dec)+u)} over the prior 60 days."
    if sn is None: body+=f" That is the {'highest' if up else 'lowest'} 7-day level in over a year of data."
    elif sn>=21: body+=f" That is the {'highest' if up else 'lowest'} 7-day level in {N(k+'_s',str(sn))} days."
    cur[k+'_key']=key
    emerg.append(head+" "+body)
while len(emerg)<2: emerg.append("**Emerging trends.** Not enough data yet for another pattern.")
i6,i7=emerg
if seed:
    json.dump({'date':ld,'prev':{},'cur':cur},open(sp,'w'),indent=1); print('seeded baseline as of',ld); sys.exit(0)
json.dump({'date':ld,'prev':prev,'cur':cur},open(sp,'w'),indent=1)
block="<!-- INSIGHTS:START -->\n## Insights (through %s; bold numbers changed since the previous day)\n1. %s\n2. %s\n3. %s\n4. %s\n5. %s\n6. %s\n7. %s\n<!-- INSIGHTS:END -->\n\n"%(ld,i1,i2,i3,i4,i5,i6,i7)
p=A+'whoop-daily-log.md'; txt=open(p,encoding='utf-8').read()
m=re.search(r'<!-- INSIGHTS:START -->.*?<!-- INSIGHTS:END -->\s*',txt,re.S)
txt=(block+txt[m.end():]) if m else block+txt
open(p,'w',encoding='utf-8').write(txt); print(block)
