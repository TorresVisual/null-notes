"""Progress dashboard from GitHub Issues (the roadmap). Stdlib + `gh`, no build step.
  python scripts/progress.py [out.html]   write a static snapshot (default progress.html)
  python scripts/progress.py --close-done  close the epics and milestone of every phase whose work issues are all closed
  python scripts/progress.py --serve       serve http://localhost:8765; the open page updates itself when issues change
Repo = the current git repo (or $GH_REPO). Milestones are titled "<code> <name>", e.g. "M1 Walking Skeleton".
Labels read: area:*, priority:p0|p1|p2, type:*, blocked. `Depends on: #1, #2` in a body drives "ready" vs "waiting".
Closed milestones are hidden from the phase list (their issues still count in the totals); milestones sort by the number in their code.
Issues without a milestone and type:epic issues are not counted (an epic is just its milestone)."""
import argparse, hashlib, html, json, re, subprocess, threading, time
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone


def gh(*a):
    r = subprocess.run(["gh", *a], capture_output=True, text=True, encoding="utf-8")
    if r.returncode:
        raise RuntimeError(f"gh {a[0]} failed: {r.stderr.strip() or 'exit ' + str(r.returncode)}")
    return json.loads(r.stdout)


DEP = re.compile(r"depends on[:*\s]*([^\n]*)", re.I)


def ms_closed(api):
    return {m["title"] for m in api if m["state"] == "closed"}


def done_phases(issues):
    """{milestone: [open epic numbers]} for open milestones whose work issues are all closed."""
    g = {}
    for i in issues:
        if i["ms"] and not i["msc"]:
            g.setdefault(i["ms"], []).append(i)
    return {m: [i["n"] for i in v if "type:epic" in i["labels"] and i["open"]] for m, v in g.items()
            if any("type:epic" not in i["labels"] for i in v)
            and all(not i["open"] for i in v if "type:epic" not in i["labels"])}


def close_done():
    d = fetch()
    nums = {m["title"]: m["number"] for m in gh("api", "repos/{owner}/{repo}/milestones?per_page=100")}
    for m, epics in done_phases(d["issues"]).items():
        for n in epics:
            subprocess.check_call(["gh", "issue", "close", str(n), "-r", "completed", "-c", f"All issues in milestone {m} are closed."])
        subprocess.check_call(["gh", "api", "-X", "PATCH", f"repos/{{owner}}/{{repo}}/milestones/{nums[m]}", "-f", "state=closed"])
        print(f"closed {m} (epics: {epics})")


def fetch():
    with ThreadPoolExecutor(3) as ex:  # three independent gh calls, so run them side by side
        repo, raw, ms = (f.result() for f in [
            ex.submit(gh, "repo", "view", "--json", "name,url"),
            ex.submit(gh, "issue", "list", "--state", "all", "-L", "1000", "--json",
                      "number,title,state,milestone,labels,url,body,closedAt"),
            ex.submit(gh, "api", "repos/{owner}/{repo}/milestones?state=all&per_page=100")])
    closed_ms = ms_closed(ms)
    issues = []
    for i in raw:
        ms, dep = i["milestone"] or {}, DEP.search(i["body"] or "")
        issues.append({
            "n": i["number"], "t": i["title"], "open": i["state"] == "OPEN", "url": i["url"],
            "ms": ms.get("title"), "msc": ms.get("title") in closed_ms, "msd": ms.get("description") or "",
            "labels": [l["name"] for l in i["labels"]],
            "closed": i["closedAt"] if i["state"] == "CLOSED" else None,
            "deps": sorted({int(n) for n in re.findall(r"#(\d+)", dep.group(1)) if int(n) != i["number"]}) if dep else [],
        })
    digest = hashlib.sha1(json.dumps(issues, sort_keys=True).encode()).hexdigest()[:12]
    return {"name": repo["name"], "url": repo["url"], "digest": digest, "issues": issues,
            "generated": datetime.now(timezone.utc).isoformat()}


# Palette: validated dataviz reference palette (blue accent, status colours reserved). Dark = selected steps, not an inversion.
LIGHT = """--plane:#f9f9f7;--surface:#fcfcfb;--ink:#0b0b0b;--ink2:#52514e;--muted:#898781;--mt:#6b6964;--hair:#e1e0d9;--ring:rgba(11,11,11,.10);
--fill:#2a78d6;--track:#cde2fb;--link:#1c5cab;--crit:#d03b3b;--good:#0ca30c;--goodtext:#006300;--chip:#f0efec"""
DARK = """--plane:#0d0d0d;--surface:#1a1a19;--ink:#f0efec;--ink2:#c3c2b7;--muted:#898781;--mt:#898781;--hair:#2c2c2a;--ring:rgba(255,255,255,.10);
--fill:#3987e5;--track:#245591;--link:#6da7ec;--crit:#ec6a6a;--good:#0ca30c;--goodtext:#0ca30c;--chip:#262624"""

PAGE = r"""<!doctype html><html lang="en"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>__NAME__ progress</title>
<style>
:root{color-scheme:light dark;__LIGHT__}
@media (prefers-color-scheme:dark){:root:where(:not([data-theme="light"])){__DARK__}}
:root[data-theme=light]{color-scheme:light}:root[data-theme=dark]{color-scheme:dark;__DARK__}
*{box-sizing:border-box}[hidden]{display:none!important}
body{margin:0;background:var(--plane);color:var(--ink);font:15px/1.45 system-ui,-apple-system,"Segoe UI",sans-serif;font-variant-numeric:tabular-nums}
::placeholder{color:var(--mt);opacity:1}
main{max-width:1040px;margin:0 auto;padding:28px 20px 64px;display:flex;flex-direction:column}
#list{display:contents}.hero{order:1}#legend{order:2}.ms.cur{order:3}.panels{order:4}.bar{order:5}.ms,.empty{order:6}footer{order:7}  /* the current phase sits right under the hero, inside the first viewport */
a{color:var(--link);text-decoration:none}a:hover{text-decoration:underline}
button,input,select{font:inherit;color:inherit}
:focus-visible{outline:2px solid var(--fill);outline-offset:2px}
.mhh{margin:0;font:inherit}.sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)}
.top{display:flex;justify-content:space-between;align-items:flex-start;gap:12px;margin-bottom:18px}
.hd{display:flex;flex-direction:column;gap:4px;min-width:0;margin-right:auto}
.eyebrow{color:var(--ink2);font-size:13px;font-weight:400;line-height:1.45;letter-spacing:.04em;text-transform:uppercase;margin:0}
.pill{display:inline-flex;align-items:flex-start;gap:6px;font-size:13px;color:var(--ink2)}
.dot{flex:none;width:8px;height:8px;margin-top:6px;border-radius:50%;background:var(--good)}.pill.off .dot{background:var(--crit)}.pill.snap .dot{background:var(--muted)}.pill.old{color:var(--ink);font-weight:600}.nb{white-space:nowrap}
.btn{display:inline-flex;align-items:center;height:32px;color:var(--ink);background:var(--surface);border:0;box-shadow:0 0 0 1px var(--ring);border-radius:8px;padding:0 10px;cursor:pointer;font-size:13px}
.btn:hover{background:var(--chip)}.btn[aria-pressed=true]{background:var(--ink);color:var(--surface)}
.card{background:var(--surface);border-radius:12px;box-shadow:0 0 0 1px var(--ring)}
h2{font-size:13px;font-weight:600;color:var(--ink2);letter-spacing:.04em;text-transform:uppercase;margin:0 0 10px}
.hero{display:grid;grid-template-columns:minmax(260px,5fr) 8fr;gap:12px;margin-bottom:12px}
.big{padding:20px;display:flex;flex-direction:column}.big .track{margin-top:auto}.big b{font-size:64px;line-height:1;font-weight:600;letter-spacing:-.02em}
.big .of{color:var(--ink2);margin:6px 0 14px}
.tiles{display:grid;grid-template-columns:repeat(3,1fr);gap:12px}
.tile{padding:14px 16px;text-align:left;border:0;font:inherit;color:inherit}button.tile{cursor:pointer}button.tile:hover{background:var(--chip)}button.tile[aria-pressed=true]{background:var(--ink);color:var(--surface)}button.tile[aria-pressed=true] .tl,button.tile[aria-pressed=true] .tv.crit,button.tile[aria-pressed=true] .hint{color:var(--surface)}.hint{font-size:12px;color:var(--mt);margin-top:4px}button.tile[aria-pressed=false]:not(:hover):not(:focus-visible) .hint,button.tile[aria-disabled=true] .hint{visibility:hidden}button.tile[aria-disabled=true]{cursor:default;color:var(--mt)}button.tile[aria-disabled=true]:hover{background:var(--surface)}button.tile[aria-disabled=true] .tv{color:var(--mt)}.ms.cur .item.ready .ttl{font-weight:600}.tl{color:var(--ink2);font-size:13px}.tv{font-size:1.5rem;font-weight:600;margin-top:2px}
.tile.wide{grid-column:1/-1;display:flex;align-items:center;gap:12px 28px;flex-wrap:wrap}.tile.wide .lv{display:flex;align-items:baseline;gap:14px}.tile.wide .tv{margin-top:0}.tile.wide .trend{margin-left:auto;display:flex;align-items:center;gap:20px;flex-wrap:wrap}.delta{font-size:13px;color:var(--ink2)}.delta.up{color:var(--goodtext)}
.tv.crit{color:var(--crit)}
.track{height:8px;background:var(--track);border-radius:4px;overflow:hidden}
.track i{display:block;height:100%;background:var(--fill);border-radius:0 4px 4px 0}
.panels{display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-bottom:26px}.panels>:first-child{grid-column:1/-1}
.panel{padding:16px}.panel .more{color:var(--ink2);font-size:13px;padding-top:6px}.empty{color:var(--ink2)}
.item{display:grid;grid-template-columns:18px 44px minmax(0,1fr) auto;align-items:baseline;gap:8px;padding:5px 0}
.ico{width:16px;height:16px;align-self:start;margin-top:3px;color:var(--muted)}.ico svg{display:block;width:16px;height:16px}
.closed .ico{color:var(--good)}.ready .ico{color:var(--fill)}.blocked .ico{color:var(--crit)}
.closed .ttl,.closed .num{color:var(--mt)}.num{font-variant-numeric:tabular-nums}
.ttl{min-width:0;overflow-wrap:anywhere}.wait{color:var(--mt);font-size:13px;margin-left:6px}.stall{margin:0 0 6px;color:var(--ink2)}.stall b{color:var(--ink);font-weight:600}
.chips{display:flex;gap:6px;flex-wrap:wrap;justify-content:flex-end}
.chip{font-size:11px;padding:1px 7px;border-radius:999px;background:var(--chip);color:var(--ink2);white-space:nowrap}
.chip.p0{background:var(--ink);color:var(--surface);font-weight:600}
.chip.p1{background:none;box-shadow:inset 0 0 0 1px var(--ink2)}
.chip.blocked{background:none;color:var(--crit);box-shadow:inset 0 0 0 1px var(--crit)}
.chip.cur{background:var(--link);color:var(--plane)}.chip.done{background:none;color:var(--goodtext)}
.meters{display:grid;gap:4px}.meters .track{height:4px}.fin-areas{color:var(--ink2);font-size:13px;margin:8px 0 0}
.grp{color:var(--mt);font-size:13px;margin:0 0 2px}.grp+ul+.grp{margin-top:8px}
.mrow{display:grid;grid-template-columns:90px minmax(0,1fr) 56px;align-items:center;gap:10px;padding:4px 6px;margin:0 -6px;border:0;background:none;color:var(--ink);border-radius:8px;cursor:pointer;text-align:left;width:calc(100% + 12px)}
.mrow:hover,.mrow[aria-pressed=true]{background:var(--chip)}.mrow[aria-pressed=true]{box-shadow:0 0 0 1px var(--ink2);font-weight:600}h2 .cue{font-weight:400;text-transform:none;letter-spacing:0;color:var(--mt);margin-left:8px}.mrow .n{color:var(--ink2);font-size:13px;text-align:right;font-variant-numeric:tabular-nums}
.mrow .a{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.bar{position:sticky;top:0;z-index:5;display:flex;flex-wrap:wrap;gap:8px;align-items:center;padding:10px 0;margin-bottom:10px;background:var(--plane);border-bottom:1px solid var(--hair)}
.bar h2{margin:0 8px 0 0}.cl{display:flex;gap:8px;align-items:center;flex-wrap:wrap}@media (min-width:701px){.cl+.cl{padding-left:12px;border-left:1px solid var(--hair)}}.inp{height:32px;background:var(--surface);border:0;box-shadow:0 0 0 1px var(--ring);border-radius:8px;padding:0 10px;min-width:140px;flex:1 1 160px;max-width:260px}
select.inp{min-width:0;flex:0 0 auto}.seg{display:inline-flex;border-radius:8px;box-shadow:0 0 0 1px var(--ring);background:var(--surface)}
.seg .btn{box-shadow:none;border-radius:0}.seg .btn:first-child{border-radius:8px 0 0 8px}.seg .btn:last-child{border-radius:0 8px 8px 0}.seg .btn:focus-visible{position:relative;z-index:1}  /* no overflow:hidden here: it would clip the focus ring */.lg{display:inline-flex;align-items:center;gap:4px;margin-right:12px;white-space:nowrap}.lg .ico{margin:0}.tail{white-space:normal}.fin .mh{grid-template-columns:16px minmax(0,1fr) 52px}.fin .mh .name{color:var(--ink2)}
.ms{margin:0 0 10px;padding:0 16px}.ms.cur{margin-bottom:12px}
.mh{display:grid;grid-template-columns:16px 34px minmax(0,1fr) minmax(80px,32%) 52px;align-items:center;gap:12px;width:100%;padding:13px 0;border:0;background:none;color:var(--ink);cursor:pointer;text-align:left}
.mh:hover .name{text-decoration:underline}.mh:disabled{cursor:default}.mh:disabled:hover .name{text-decoration:none}.caret.off{visibility:hidden}.res{color:var(--ink2);font-size:13px}.caret{color:var(--muted);transition:transform .15s}[aria-expanded=true] .caret{transform:rotate(90deg)}
.code{color:var(--mt);font-weight:600;font-size:13px}.name{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.name .chip{margin-left:8px}
.count{color:var(--ink2);font-size:13px;text-align:right;font-variant-numeric:tabular-nums}
.mb{border-top:1px solid var(--hair);padding:6px 0 10px}.mb>p{color:var(--ink2);font-size:13px;margin:6px 0 4px}
ul{list-style:none;margin:0;padding:0}
#tip{position:fixed;z-index:9;pointer-events:none;background:var(--ink);color:var(--surface);border-radius:8px;padding:6px 10px;font-size:13px;box-shadow:0 4px 16px rgba(0,0,0,.2)}
#tip b{font-weight:600}#tip span{opacity:.75;margin-left:6px}
footer{color:var(--mt);font-size:13px;margin-top:24px}#legend{color:var(--mt);font-size:13px;margin:0 0 12px}
.top{flex-wrap:wrap}
@media (max-width:700px){.tail{display:none}.bar{position:static}
.hero,.panels{grid-template-columns:1fr}.tiles{grid-template-columns:repeat(3,1fr)}.tile{padding:12px}.item{grid-template-columns:18px 40px minmax(0,1fr)}.item .chips{grid-column:3;justify-content:flex-start}
.mh{grid-template-columns:16px 30px minmax(0,1fr) 44px}.mh .track{grid-column:2/-1;order:5}.big b{font-size:52px}}
@media (prefers-reduced-motion:reduce){*{transition:none!important}}
</style>
<main>
<header class="top"><div class="hd"><h1 class="eyebrow">__NAME__ · roadmap progress</h1>
<span id="live" class="pill"><i class="dot"></i><span aria-hidden="true"></span><span id="liveSr" class="sr" role="status"></span></span></div><button id="theme" class="btn" title="Colour theme: click to cycle Auto, Light, Dark">Theme: Auto</button></header>
<section id="hero" class="hero" aria-label="Overall progress"></section>
<p id="legend" hidden></p>
<section id="panels" class="panels"></section>
<div id="bar" class="bar" role="search"></div>
<section id="list"></section>
<footer>Generated from <a id="src" href="#">GitHub Issues</a>. The issues are the source of truth.</footer>
</main>
<div id="tip" role="tooltip" hidden></div>
<script>
let D=__DATA__;const LIVE=__LIVE__,S=sessionStorage,$=s=>document.querySelector(s);
const U=JSON.parse(S.ms||"{}"),F={q:"",st:"all",pri:"",area:""};let M,BY=new Map;
const h=(t,a={},...k)=>{const e=document.createElement(t);for(const[n,v]of Object.entries(a)){const aria=n.startsWith("aria-");if(v==null||v===false&&!aria)continue;
 if(n.startsWith("on"))e.addEventListener(n.slice(2),v);else e.setAttribute(n,aria?String(v):v===true?"":v)}for(const c of k.flat())if(c!=null&&c!==false)e.append(c);return e};
const sv=(t,a)=>{const e=document.createElementNS("http://www.w3.org/2000/svg",t);for(const k in a)e.setAttribute(k,a[k]);return e};
const I={closed:'<circle cx="8" cy="8" r="6.5" fill="currentColor"/><path d="M5 8.3l2 2 4-4.3" fill="none" stroke="var(--surface)" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>',
 ready:'<circle cx="8" cy="8" r="5.2" fill="none" stroke="currentColor" stroke-width="1.6"/><circle cx="8" cy="8" r="2.6" fill="currentColor"/>',
 waiting:'<circle cx="8" cy="8" r="5" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M6.5 5.8v4.4M9.5 5.8v4.4" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
 blocked:'<circle cx="8" cy="8" r="5" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M4.5 11.5l7-7" stroke="currentColor" stroke-width="1.5"/>'};
const ico=s=>{const e=h("span",{class:"ico"});e.innerHTML='<svg viewBox="0 0 16 16" aria-hidden="true">'+I[s]+"</svg>";return e};  // static trusted markup only
const lab=(i,p)=>(i.labels.find(l=>l.startsWith(p))||"").slice(p.length);
const code=t=>+(t.match(/\d+/)||[1e9])[0];
const rank=p=>({p0:0,p1:1,p2:2})[p]??3,num=(a,b)=>a.localeCompare(b,undefined,{numeric:true});
const ago=t=>{const m=(Date.now()-new Date(t))/6e4;return m<1?"just now":m<60?(m|0)+"m ago":m<1440?(m/60|0)+"h ago":(m/1440|0)+"d ago"};
const track=(d,n,tip,inBtn)=>h("div",inBtn?{class:"track","aria-hidden":"true","data-tip":tip}:{class:"track",role:"progressbar","aria-label":"Issues closed","aria-valuemin":0,"aria-valuemax":n,"aria-valuenow":d,"data-tip":tip},h("i",{style:`width:${n?100*d/n:0}%`}));  // inside a button the text already says it; never focusable
const rm=matchMedia("(prefers-reduced-motion:reduce)"),toBar=()=>{if($("#bar").getBoundingClientRect().top>innerHeight*.5)$("#bar").scrollIntoView({behavior:rm.matches?"auto":"smooth"})};  // only when the list is off-screen

function model(){
  const iss=D.issues.filter(i=>i.ms&&!i.labels.includes("type:epic")),by=BY=new Map(iss.map(i=>[i.n,i]));  // deps on unplanned issues (e.g. the pinned #1) never block
  for(const i of iss){i.pri=lab(i,"priority:");i.area=lab(i,"area:");i.waits=i.deps.filter(d=>by.get(d)?.open);
    i.state=!i.open?"closed":i.labels.includes("blocked")?"blocked":i.waits.length?"waiting":"ready"}
  const g=new Map;for(const i of iss){if(!g.has(i.ms))g.set(i.ms,{t:i.ms,desc:i.msd,items:[]});g.get(i.ms).items.push(i)}
  const ms=[...g.values()].sort((a,b)=>code(a.t)-code(b.t)||num(a.t,b.t));  // P0..P3 then M6..M9: order by the number, not the letter
  for(const m of ms){m.closed=m.items.some(i=>i.msc);m.done=m.items.filter(i=>!i.open).length;m.total=m.items.length}
  const cur=ms.find(m=>!m.closed&&m.done<m.total);if(cur){cur.cur=true;if(!cur.items.some(i=>i.state==="ready")){const nx=ms.find(m=>code(m.t)>code(cur.t)&&!m.closed&&m.done<m.total);if(nx)nx.nx=true}}  // stalled: open the next phase with open work too
  return{iss,vis:iss.filter(i=>!i.msc),ms:ms.filter(m=>!m.closed),cur};  // closed milestones stay in the totals but get no row
}
const cmp=(a,b)=>(!a.open-!b.open)||rank(a.pri)-rank(b.pri)||a.n-b.n;
const nl=ns=>ns.flatMap((n,k)=>[k?", ":"",BY.get(n)?h("a",{href:BY.get(n).url},"#"+n):"#"+n]);
function stall(){  // current milestone has nothing ready: name the open issues everything else waits on (Depends on data only)
  const c=M.cur;if(!c||c.items.some(i=>i.state==="ready"))return;
  const r=new Set;for(const i of c.items)if(i.state==="waiting")for(const w of i.waits)if(BY.get(w)?.state!=="waiting")r.add(w);
  return r.size&&h("p",{class:"stall"},h("b",{},c.t.split(" ")[0]+" stalled:")," waiting on ",nl([...r].sort((a,b)=>a-b)));
}
function row(i,msCode){
  const w=i.waits.length>0&&i.open&&i.state!=="blocked";
  return h("li",{class:"item "+i.state},ico(i.state),h("a",{class:"num",href:i.url},"#"+i.n),
    h("span",{class:"ttl"},h("span",{class:"sr"},i.state+": "),i.t,w&&h("span",{class:"wait"},"waits on ",nl(i.waits))),
    h("span",{class:"chips"},i.state==="blocked"&&h("span",{class:"chip blocked"},"blocked"),i.pri&&h("span",{class:"chip "+i.pri},i.pri),
      msCode&&h("span",{class:"code"},msCode),!msCode&&i.area&&h("span",{class:"chip"},i.area)));
}
function spark(iss){
  const t0=new Date;t0.setHours(0,0,0,0);const days=[...Array(14)].map((_,k)=>{const d=new Date(t0);d.setDate(d.getDate()-13+k);return{d,n:0}});
  for(const i of iss)if(i.closed){const c=new Date(i.closed);c.setHours(0,0,0,0);const x=days.find(y=>+y.d===+c);if(x)x.n++}
  const mx=Math.max(1,...days.map(x=>x.n)),svg=sv("svg",{viewBox:"0 0 138 38",width:138,height:38,role:"img",tabindex:0});
  days.forEach((x,k)=>{const H=Math.max(2,30*x.n/mx),r=Math.min(3,H/2),X=k*10,Y=36-H,last=k===13;
    svg.append(sv("path",{d:`M${X} 36V${Y+r}a${r} ${r} 0 0 1 ${r} ${-r}h${6-2*r}a${r} ${r} 0 0 1 ${r} ${r}V36z`,fill:last?"var(--fill)":"var(--muted)","fill-opacity":last?1:.55}));
    svg.append(sv("rect",{x:X-2,y:0,width:10,height:38,fill:"transparent","data-tip":`${x.n} closed|${x.d.toLocaleDateString(undefined,{month:"short",day:"numeric"})}`}))});
  const tot=days.reduce((s,x)=>s+x.n,0);svg.setAttribute("aria-label",`Issues closed per day, last 14 days: ${tot} in total, most in one day ${mx}`);svg.dataset.tip=`${tot} closed|last 14 days`;  // the one focus stop of the chart
  const a=days.slice(7).reduce((s,x)=>s+x.n,0),b=days.slice(0,7).reduce((s,x)=>s+x.n,0);return{svg:days.filter(x=>x.n).length>=3?svg:null,a,b};  // a one-day spike is no trend: show the number and delta only
}
function overview(){
  const{iss,ms}=M,closed=iss.filter(i=>!i.open).length,n=iss.length,live=iss.filter(i=>i.open),cnt=s=>live.filter(i=>i.state===s).length;
  const sp=spark(iss),d=sp.a-sp.b;
  const tile=(l,v,c,k,set)=>h("button",{class:"card tile","data-k":k,"data-fk":"tile:"+k,"aria-pressed":tOn(k),"aria-disabled":!v&&!tOn(k),onclick:()=>{if(!v&&!tOn(k))return;set(!tOn(k));sync();list();toBar()}},h("div",{class:"tl"},l),h("div",{class:"tv "+(c||"")},v),h("div",{class:"hint"},tOn(k)?"Filtering · clear":"Click to filter"));  // a zero tile would open an empty list: inert, hint only on hover/focus
  const tf=(st,pr)=>on=>{F.st=on?st:"all";F.pri=on&&pr?pr:"";};  // a tile is the status/priority filter, not a second readout
  $("#hero").replaceChildren(
    h("div",{class:"card big"},h("b",{},(n?Math.round(100*closed/n):0)+"%"),h("div",{class:"of"},`${closed} of ${n} issues closed`),track(closed,n,`${closed} closed|${live.length} open`)),
    h("div",{class:"tiles"},tile("Ready to start",cnt("ready"),"","ready",tf("ready")),tile("Blocked",cnt("blocked"),cnt("blocked")?"crit":"","blocked",tf("blocked")),
      tile("p0 open",live.filter(i=>i.pri==="p0").length,"","p0",tf("open","p0")),
      (sp.a!==closed||sp.svg||sp.b>0)&&h("div",{class:"card tile wide"},h("div",{class:"lv"},h("div",{class:"tl"},"Closed in the last 7 days"),h("div",{class:"tv"},sp.a)),
        (sp.svg||sp.b>0)&&h("div",{class:"trend"},sp.svg,sp.b>0&&h("div",{class:"delta "+(d>0?"up":"")},(d>0?"▲ ":d<0?"▼ ":"")+(d?Math.abs(d)+(d>0?" more":" fewer"):"same")+" than the 7 days before")))));  // no prior week to compare: no delta
  const cur=M.cur,inCur=i=>cur&&i.ms===cur.t,ready0=iss.filter(i=>i.state==="ready"),ready=ready0.filter(i=>!inCur(i)).sort((a,b)=>ms.findIndex(m=>m.t===a.ms)-ms.findIndex(m=>m.t===b.ms)||rank(a.pri)-rank(b.pri)||a.n-b.n);
  const recent=iss.filter(i=>i.closed).sort((a,b)=>b.closed.localeCompare(a.closed)).slice(0,5),rg=[];
  for(const i of recent){const k=new Date(i.closed).toDateString(),g=rg.at(-1);g&&g.k===k?g.l.push(i):rg.push({k,t:i.closed,l:[i]})}  // one header per day, not a chip per row
  const ar=new Map;for(const i of iss){const k=i.area||"no area";ar.has(k)||ar.set(k,{k,d:0,n:0});const o=ar.get(k);o.n++;o.d+=!i.open}
  const all=[...ar.values()],done=all.filter(a=>a.d===a.n).map(a=>a.k),areas=all.filter(a=>a.d<a.n).sort((a,b)=>(b.n-b.d)-(a.n-a.d)||a.k.localeCompare(b.k));
  const panel=(t,...k)=>h("div",{class:"card panel"},h("h2",{},t,t==="Progress by area"&&h("span",{class:"cue"},"click a row to filter")),...k);
  $("#panels").replaceChildren(
    panel("Up next",stall(),cur&&ready0.some(inCur)&&h("p",{class:"stall"},ready0.filter(inCur).length>3?ready0.filter(inCur).length+" issues":nl(ready0.filter(inCur).map(i=>i.n))," ready in "+cur.t.split(" ")[0]+", the current phase above."),ready.length?h("ul",{},ready.slice(0,6).map(i=>row(i,i.ms.split(" ")[0]))):!(cur&&ready0.some(inCur))&&h("p",{class:"empty"},live.length?"Nothing is ready: every open issue waits on another.":"Everything is closed."),
      ready.length>6&&h("div",{class:"more"},`+${ready.length-6} more ready`)),
    panel("Recently closed",recent.length?rg.flatMap(g=>[h("p",{class:"grp"},new Date(g.t).toLocaleDateString(undefined,{weekday:"short",month:"short",day:"numeric"})+" · "+ago(g.t)),
      h("ul",{},g.l.map(i=>h("li",{class:"item closed"},ico("closed"),h("a",{class:"num",href:i.url},"#"+i.n),h("span",{class:"ttl"},i.t))))]):h("p",{class:"empty"},"Nothing closed yet.")),
    panel("Progress by area",h("div",{class:"meters"},areas.map(a=>h("button",{class:"mrow","data-fk":"area:"+a.k,"aria-pressed":F.area===a.k,onclick:()=>{F.area=F.area===a.k?"":a.k;sync();list();toBar()}},
      h("span",{class:"a"},a.k),track(a.d,a.n,`${a.d} closed|${a.n-a.d} open`,1),h("span",{class:"n"},a.d+"/"+a.n)))),
      done.length>0&&h("p",{class:"fin-areas"},done.length+" finished: "+done.join(", "))));
}
const match=i=>(!F.q||(i.t+" #"+i.n).toLowerCase().includes(F.q))&&(!F.pri||i.pri===F.pri)&&(!F.area||(i.area||"no area")===F.area)&&
  (F.st==="all"||(F.st==="open"?i.open:i.state===F.st));
const tOn=k=>k==="p0"?F.st==="open"&&F.pri==="p0":F.st===k&&!F.pri;
const act=()=>F.q||F.st!=="all"||F.pri||F.area;
const isOpen=m=>m.t in U?U[m.t]:!!(m.cur||m.nx);
function list(){
  const L=$("#list");L.replaceChildren();tg.textContent=M.ms.some(m=>!isOpen(m))?"Expand all":"Collapse all";
  const fin=M.ms.filter(m=>m.done===m.total),fo=!!act()||!!U.__fin;  // finished phases sink below the open ones, behind one summary row
  const card=m=>{
    const items=m.items.filter(match).sort(cmp);if(act()&&!items.length)return;
    const fl=!!act(),open=fl||isOpen(m),[code,...nm]=m.t.split(" "),done=m.closed||m.done===m.total;
    L.append(h("div",{class:"card ms"+(m.cur&&!fl?" cur":"")},
      h("h3",{class:"mhh"},h("button",{class:"mh","data-fk":"mh:"+m.t,"aria-expanded":fl?null:open,disabled:fl,onclick:()=>{U[m.t]=!open;S.ms=JSON.stringify(U);list()}},  // while filtering every phase shows its matches: no toggle, no caret
        h("span",{class:"caret"+(fl?" off":"")},"▸"),h("span",{class:"code"},code),
        h("span",{class:"name"},nm.join(" "),m.cur&&h("span",{class:"chip cur"},"current"),done&&h("span",{class:"chip done"},"✓ done")),
        track(m.done,m.total,`${m.done} closed|${m.total-m.done} open`,1),h("span",{class:"count"},fl?items.length+" of "+m.total:m.done+"/"+m.total))),
      open&&h("div",{class:"mb"},m.desc&&h("p",{},m.desc),h("ul",{},items.map(i=>row(i))))))};
  M.ms.filter(m=>!fin.includes(m)).forEach(card);
  if(fin.length&&!act()){const d=fin.reduce((s,m)=>s+m.done,0),t=fin.reduce((s,m)=>s+m.total,0),c=m=>m.t.split(" ")[0];
    L.append(h("div",{class:"card ms fin"},h("h3",{class:"mhh"},h("button",{class:"mh","data-fk":"mh:fin","aria-expanded":fo,onclick:()=>{U.__fin=!fo;S.ms=JSON.stringify(U);list()}},
      h("span",{class:"caret"},"▸"),h("span",{class:"name"},(fin.length>1?c(fin[0])+" to "+c(fin.at(-1)):c(fin[0]))+" done"),h("span",{class:"count"},d+"/"+t)))))}
  if(fo)fin.forEach(card);
  if(!L.children.length)L.append(h("p",{class:"empty"},"No issues match these filters."));
  res.textContent=act()?M.vis.filter(match).length+" of "+M.vis.length+" match":"";res.title=M.vis.length<M.iss.length?`Counts cover the ${M.vis.length} issues in open phases; ${M.iss.length-M.vis.length} more sit in closed phases and are not listed.`:"";clr.hidden=!act();
  const p=new URLSearchParams;for(const k in F)if(F[k]&&F[k]!=="all")p.set(k,F[k]);  // filters live in the URL hash, so a reload or bookmark keeps them
  history.replaceState(null,"",p.size?"#"+p:location.pathname+location.search);
  legend();
}
const bar=$("#bar"),q=h("input",{class:"inp",type:"search",placeholder:"Search ( / )","aria-label":"Search issues by title or number",oninput:e=>{F.q=e.target.value.toLowerCase();list()},onkeydown:e=>{if(e.key==="Escape"){if(q.value){q.value=F.q="";list()}else q.blur()}}}),
  pri=h("select",{class:"inp","aria-label":"Priority",onchange:e=>{F.pri=e.target.value;sync();list()}},h("option",{value:""},"Any priority"),["p0","p1","p2"].map(p=>h("option",{value:p},p))),
  area=h("select",{class:"inp","aria-label":"Area",onchange:e=>{F.area=e.target.value;sync();list()}}),
  seg=h("div",{class:"seg",role:"group","aria-label":"Status"}),res=h("span",{class:"res",role:"status"}),
  clearAll=()=>{Object.assign(F,{q:"",st:"all",pri:"",area:""});q.value="";sync();list()},
  clr=h("button",{class:"btn",hidden:true,onclick:()=>{clearAll();q.focus()}},"Clear filters"),
  tg=h("button",{class:"btn",onclick:()=>{const v=M.ms.some(m=>!isOpen(m));for(const m of M.ms)U[m.t]=v;S.ms=JSON.stringify(U);list()}});
function sync(){  // filter controls follow the data: area options, status counts
  const V=M.vis,live=V.filter(i=>i.open),c={all:V.length,open:live.length,ready:0,blocked:0,closed:V.length-live.length};
  for(const i of live)if(c[i.state]!==undefined)c[i.state]++;
  seg.replaceChildren(...["all","open","closed"].map(s=>h("button",{class:"btn","data-fk":"st:"+s,"aria-pressed":F.st===s,onclick:()=>{F.st=s;sync();list()}},s[0].toUpperCase()+s.slice(1)+" "+c[s])));
  const ks=[...new Set(M.iss.map(i=>i.area||"no area"))].sort();area.replaceChildren(h("option",{value:""},"Any area"),ks.map(k=>h("option",{value:k},k)));area.value=F.area;
  pri.value=F.pri;for(const b of document.querySelectorAll(".tile[data-k]")){b.setAttribute("aria-pressed",tOn(b.dataset.k));b.lastChild.textContent=tOn(b.dataset.k)?"Filtering · clear":"Click to filter"}
  for(const b of document.querySelectorAll(".mrow"))b.setAttribute("aria-pressed",b.firstChild.textContent===F.area);
}
bar.append(h("h2",{},"Issues"),h("div",{class:"cl"},q,seg),h("div",{class:"cl"},pri,area,tg),res,clr);
// a rebuild replaces the focused button: put focus back on its twin (matched by data-fk)
const keep=f=>function(){const k=document.activeElement?.dataset?.fk;f.apply(this,arguments);if(k){const e=[...document.querySelectorAll("[data-fk]")].find(e=>e.dataset.fk===k);e&&e!==document.activeElement&&!e.disabled&&e.focus({preventScroll:true})}};
overview=keep(overview);sync=keep(sync);list=keep(list);
function legend(){  // only the keys of what is on screen right now: icons in rows, priority chips, the current chip, the stall line
  const on=s=>document.querySelector(s),L=$("#legend");
  L.replaceChildren(...[...[["closed","closed"],["ready","ready to start"],["waiting","waits on another issue"],["blocked","blocked label"]].filter(([s])=>on(".item."+s)).map(([s,t])=>h("span",{class:"lg "+s},ico(s),t)),
    on(".chip.p0,.chip.p1,.chip.p2")&&h("span",{class:"lg"},"p0, p1, p2: priority, p0 first"),on(".chip.cur")&&h("span",{class:"lg"},"current: first phase with open work"),on(".stall b")&&h("span",{class:"lg"},"stalled: nothing in it is ready")].filter(Boolean));
  L.hidden=!L.children.length;
}
function render(){M=model();overview();sync();list();$("#src").href=D.url+"/issues"}

const live=$("#live");let lastOk="";
function pill(kind,text){live.className="pill "+kind;live.children[1].textContent=text;if(live.dataset.k!==kind){live.dataset.k=kind;$("#liveSr").textContent=text}}  // announce state changes only, not every poll
if(LIVE){pill("","Live");
  (async()=>{for(;;){  // long poll: the server answers when the digest changes (or after ~25 s); a hidden tab asks nothing
    if(document.hidden){await new Promise(r=>document.addEventListener("visibilitychange",r,{once:true}));continue}
    try{const r=await fetch("/data?d="+D.digest,{cache:"no-store"});if(!r.ok)throw 0;const d=await r.json();lastOk=new Date().toLocaleTimeString();pill("","Live · checked "+lastOk);
      if(d.digest!==D.digest){D=d;render()}}catch{pill("off","Offline"+(lastOk?", last checked "+lastOk:"")+", retrying");await new Promise(r=>setTimeout(r,5000))}}})()}
else{const snap=()=>{const t="Snapshot of "+new Date(D.generated).toLocaleString(undefined,{day:"numeric",month:"short",year:"numeric",hour:"2-digit",minute:"2-digit"})+" ("+ago(D.generated)+")";
  pill("snap"+(Date.now()-new Date(D.generated)>864e5?" old":""),t+" · run progress.py --serve for live");live.children[1].replaceChildren(t,h("span",{class:"tail"}," · run ",h("span",{class:"nb"},"progress.py --serve")," for live"))};snap();live.title="A static file: it does not update. Run python scripts/progress.py --serve for a live page.";setInterval(snap,60000)}
setInterval(()=>M&&overview(),60000);  // keeps "5m ago" honest

const th=$("#theme"),T=["auto","light","dark"];let ti=T.indexOf(localStorage.theme||"auto");
const applyTheme=()=>{const t=T[ti];t==="auto"?delete document.documentElement.dataset.theme:document.documentElement.dataset.theme=t;th.textContent="Theme: "+t[0].toUpperCase()+t.slice(1)};
th.onclick=()=>{ti=(ti+1)%3;localStorage.theme=T[ti];applyTheme()};applyTheme();

const tip=$("#tip"),show=(el,x,y)=>{const[v,l]=el.getAttribute("data-tip").split("|");tip.replaceChildren(h("b",{},v),l&&h("span",{},l));tip.hidden=false;
  tip.style.left=Math.max(8,Math.min(x+12,innerWidth-tip.offsetWidth-8))+"px";tip.style.top=(y+16)+"px"};
document.addEventListener("pointermove",e=>{const el=e.target.closest?.("[data-tip]");el?show(el,e.clientX,e.clientY):tip.hidden=true});
document.addEventListener("focusin",e=>{const el=e.target.closest?.("[data-tip]");if(el){const r=el.getBoundingClientRect();show(el,r.left,r.bottom)}});
document.addEventListener("focusout",()=>tip.hidden=true);
document.addEventListener("keydown",e=>{if(e.key==="Escape"&&act()&&!e.target.closest?.("input,select,textarea")){clearAll();return}
  if(e.key!=="/"||e.ctrlKey||e.metaKey||e.altKey||e.target.closest?.("input,select,textarea,[contenteditable]"))return;e.preventDefault();q.focus()});
{const p=new URLSearchParams(location.hash.slice(1));F.q=(p.get("q")||"").toLowerCase();q.value=p.get("q")||"";
  F.st=["open","ready","blocked","closed"].includes(p.get("st"))?p.get("st"):"all";F.pri=["p0","p1","p2"].includes(p.get("pri"))?p.get("pri"):"";F.area=p.get("area")||""}
render();
</script></html>"""


def page(data, live):
    return (PAGE.replace("__LIGHT__", LIGHT).replace("__DARK__", DARK).replace("__NAME__", html.escape(data["name"]))
            .replace("__LIVE__", "true" if live else "false")
            .replace("__DATA__", json.dumps(data).replace("</", "<\\/")))  # "</" would end the <script> early


def parse_etag(out):
    """ETag of a `gh api -i` answer, or None when it was not a fresh 200 (304 unchanged, error, empty)."""
    lines = out.splitlines()
    if not lines or " 200" not in lines[0]:
        return None
    return next((l.split(":", 1)[1].strip() for l in lines if l.lower().startswith("etag:")), None)


def probe(etag):
    """One cheap call: the newest-updated issue. A 304 (unchanged ETag) is free against the rate limit."""
    h = ["-H", f"If-None-Match: {etag}"] if etag else []
    r = subprocess.run(["gh", "api", "-i", *h, "repos/{owner}/{repo}/issues?state=all&sort=updated&direction=desc&per_page=1"],
                       capture_output=True, text=True, encoding="utf-8")
    return parse_etag(r.stdout)


class Watcher:
    """Keeps the data fresh only while someone asks for it: probes every `every` s for `idle` s after the last request."""

    def __init__(self, probe, fetch, every=2, idle=60):
        self.probe, self.fetch, self.every, self.idle = probe, fetch, every, idle
        self.etag = self.data = self.err = None
        self.seen, self.running, self.cv = 0.0, False, threading.Condition()

    def _loop(self):
        while time.time() - self.seen < self.idle:
            try:
                tag = self.probe(self.etag)  # None = unchanged or gh failed: keep the stale data
                if tag or self.data is None:
                    d = self.fetch()
                    with self.cv:
                        self.data, self.etag, self.err = d, tag, None
                        self.cv.notify_all()
            except Exception as e:
                self.err = str(e)
            time.sleep(self.every)
        with self.cv:
            self.running = False

    def get(self, digest=None, wait=25):
        """Current data; if the caller already has `digest`, hold up to `wait` s for a different one."""
        with self.cv:
            self.seen = time.time()
            if not self.running:
                self.running = True
                threading.Thread(target=self._loop, daemon=True).start()
            end = time.time() + wait
            while self.data is None or self.data["digest"] == digest:
                if end - time.time() <= 0:
                    break
                self.cv.wait(end - time.time())
            self.seen = time.time()
            return self.data


def error_page(err):
    css = ("<style>:root{color-scheme:light dark;" + LIGHT + "}@media (prefers-color-scheme:dark){:root{" + DARK + "}}"
           "body{margin:0;background:var(--plane);color:var(--ink);font:15px/1.45 system-ui,-apple-system,'Segoe UI',sans-serif}"
           "main{max-width:60ch;margin:12vh auto;padding:20px;background:var(--surface);border-radius:12px;box-shadow:0 0 0 1px var(--ring)}"
           "h1{font-size:1.5rem;margin:0 0 12px}code{background:var(--chip);padding:1px 5px;border-radius:6px}</style>")
    return ("<!doctype html><meta charset=utf-8><meta name=viewport content='width=device-width,initial-scale=1'><title>progress unavailable</title>"
            + css + "<main><h1>Could not read the GitHub issues</h1>"
            f"<p><code>{html.escape(err or 'gh gave no answer within 30 s')}</code></p>"
            "<p>Check that <code>gh auth status</code> succeeds and you are online, then reload this page.</p></main>")


def serve(port):
    import http.server, urllib.parse, webbrowser
    watcher = Watcher(probe, fetch)

    class H(http.server.BaseHTTPRequestHandler):
        def do_GET(self):
            u = urllib.parse.urlparse(self.path)
            if u.path == "/data":  # long poll: ?d=<digest the page already has>
                d = watcher.get(urllib.parse.parse_qs(u.query).get("d", [None])[0])
                body, kind = json.dumps(d), "application/json"
            else:
                d = watcher.get(None, 30)
                body, kind = d and page(d, True), "text/html"
            if d is None:  # first fetch has not succeeded (gh failing)
                self.send_response(503)
                self.send_header("Content-Type", "text/html; charset=utf-8")
                self.end_headers()
                self.wfile.write(error_page(watcher.err).encode())
                return
            self.send_response(200)
            self.send_header("Content-Type", kind + "; charset=utf-8")
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            self.wfile.write(body.encode())

        def log_message(self, *a):
            pass

    if port:
        srv = http.server.ThreadingHTTPServer(("127.0.0.1", port), H)  # localhost only
    else:  # stable per-repo port (same bookmark every time); step up if another project already holds it
        import zlib
        port = 20000 + zlib.crc32(gh("repo", "view", "--json", "name")["name"].encode()) % 20000
        while True:
            try:
                srv = http.server.ThreadingHTTPServer(("127.0.0.1", port), H)
                break
            except OSError:
                port += 1
    url = f"http://localhost:{port}"
    print(f"serving {url} (Ctrl+C to stop)")
    webbrowser.open(url)
    srv.serve_forever()


def selftest():
    api = [{"title": "P0 Prove", "state": "closed"}, {"title": "M6 Next", "state": "open"}]
    assert ms_closed(api) == {"P0 Prove"}, ms_closed(api)
    assert ms_closed([]) == set()
    I = lambda n, ms, open_, epic=False: {"n": n, "ms": ms, "open": open_, "msc": False, "labels": ["type:epic"] if epic else []}
    iss = [I(1, "A", False), I(2, "A", True, True), I(3, "B", False), I(4, "B", True), I(5, "C", True, True), I(6, None, True)]
    assert done_phases(iss) == {"A": [2]}, done_phases(iss)  # B has open work, C has no work issues
    assert done_phases([I(1, "A", False), I(2, "A", False, True)]) == {"A": []}  # epic already closed: still close the milestone
    assert parse_etag('HTTP/2.0 200 OK\r\nEtag: W/"a"\r\nX: y\r\n\r\n[]') == 'W/"a"'
    assert parse_etag('HTTP/2.0 304 Not Modified\r\nEtag: W/"a"\r\n\r\n') is None  # unchanged
    assert parse_etag("") is None and parse_etag("HTTP/2.0 502 Bad Gateway\r\n\r\n") is None
    pg = page({"name": "n", "url": "u", "digest": "d", "issues": [], "generated": "g"}, False)
    assert pg.count("tabindex") == 1 and "overflow:hidden;background:var(--surface)" not in pg  # one focus stop (sparkline), no clipped .seg
    assert 'role:"status"' in pg and 'matchMedia("(prefers-reduced-motion' in pg  # live region, reduced-motion scroll
    assert 'placeholder:"Search ( / )"' in pg and 'e.key==="Escape"' in pg and 'class:"tail"' in pg  # discoverable search, Esc, narrow-width header tail
    assert '"all","open","closed"' in pg and "nx=ms.find" in pg  # status segment minus the tile filters; stalled phase opens the next
    assert "M.vis.filter(match)" in pg and "m.cur&&!fl" in pg and '"aria-disabled":!v' in pg and "sp.a!==closed" in pg and 'class:"msl"' not in pg  # counts = rows, one list while filtering, inert zero tile, 7-day tile needs news, one milestone label
    assert '<h1 class="eyebrow">' in pg and 'class="hd"' in pg and 'h("h3",{class:"mhh"}' in pg and pg.count('h("h3"') == 2  # F10 headings, F11 pill under the eyebrow
    assert "<footer>Generated" in pg and '".item."+s' in pg and "--track:#245591" in pg and ".top .pill" not in pg  # F9 legend near the list and only what is shown, F8 dark track
    import time
    cur, calls = {"tag": "a"}, {"probe": 0, "fetch": 0}

    def probe(etag):
        calls["probe"] += 1
        return cur["tag"] if cur["tag"] != etag else None

    def fetch_(): calls["fetch"] += 1; return {"digest": cur["tag"]}
    w = Watcher(probe, fetch_, every=0.01, idle=0.3)
    bad = Watcher(lambda e: "x", lambda: 1 / 0, every=0.01, idle=0.2)
    assert bad.get(None, 0.3) is None and "division" in bad.err and "division" in error_page(bad.err)  # failure is named, not bare 503
    assert "<b>" not in error_page("<b>") and "prefers-color-scheme:dark" in error_page(None) and "--ring" in error_page(None)  # error page wears the page tokens
    assert "--crit:#ec6a6a" in pg and "pill.old" in pg and "p0 open" in pg and '"no area"' in pg and "Priority 0" not in pg  # dark red >=4.5:1, stale snapshot, one priority term
    assert w.get(None, 2)["digest"] == "a"
    cur["tag"] = "b"
    assert w.get("a", 2)["digest"] == "b"  # a change releases a waiting page at once
    assert w.get("b", 0.1)["digest"] == "b" and calls["fetch"] == 2  # unchanged: no refetch
    time.sleep(0.6)
    n = calls["probe"]; time.sleep(0.2)
    assert calls["probe"] == n and not w.running  # nobody asked for idle seconds: no probing
    w.get("b", 0.1)
    assert w.running  # next request wakes it
    print("selftest ok")


if __name__ == "__main__":
    if "--selftest" in __import__("sys").argv:
        raise SystemExit(selftest())
    if "--close-done" in __import__("sys").argv:
        raise SystemExit(close_done())
    ap = argparse.ArgumentParser()
    ap.add_argument("out", nargs="?", default="progress.html")
    ap.add_argument("--serve", action="store_true")
    ap.add_argument("--port", type=int, default=0, help="default: stable port derived from the repo name")
    a = ap.parse_args()
    if a.serve:
        serve(a.port)
    else:
        d = fetch()
        open(a.out, "w", encoding="utf-8").write(page(d, False))
        n = [i for i in d["issues"] if i["ms"] and "type:epic" not in i["labels"]]
        print(f"{a.out}: {sum(not i['open'] for i in n)}/{len(n)} closed")
