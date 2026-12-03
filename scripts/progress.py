"""Progress dashboard from GitHub Issues (the roadmap). Stdlib + `gh`, no build step.
  python scripts/progress.py [out.html]   write a static snapshot (default progress.html)
  python scripts/progress.py --close-done  close the epics and milestone of every phase whose work issues are all closed
  python scripts/progress.py --serve       serve http://localhost:8765; the open page updates itself when issues change
Repo = the current git repo (or $GH_REPO). Milestones are titled "<code> <name>", e.g. "M1 Walking Skeleton".
Labels read: area:*, priority:p0|p1|p2, type:*, blocked. `Depends on: #1, #2` in a body drives "ready" vs "waiting".
Closed milestones are hidden from the phase list (their issues still count in the totals); milestones sort by the number in their code.
Issues without a milestone and type:epic issues are not counted (an epic is just its milestone)."""
import argparse, hashlib, html, json, re, subprocess
from datetime import datetime, timezone


def gh(*a):
    return json.loads(subprocess.check_output(["gh", *a], text=True, encoding="utf-8"))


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
    repo = gh("repo", "view", "--json", "name,url")
    raw = gh("issue", "list", "--state", "all", "-L", "1000", "--json",
             "number,title,state,milestone,labels,url,body,closedAt")
    closed_ms = ms_closed(gh("api", "repos/{owner}/{repo}/milestones?state=all&per_page=100"))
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
LIGHT = """--plane:#f9f9f7;--surface:#fcfcfb;--ink:#0b0b0b;--ink2:#52514e;--muted:#898781;--hair:#e1e0d9;--ring:rgba(11,11,11,.10);
--fill:#2a78d6;--track:#cde2fb;--link:#1c5cab;--crit:#d03b3b;--good:#0ca30c;--goodtext:#006300;--chip:#f0efec"""
DARK = """--plane:#0d0d0d;--surface:#1a1a19;--ink:#f0efec;--ink2:#c3c2b7;--muted:#898781;--hair:#2c2c2a;--ring:rgba(255,255,255,.10);
--fill:#3987e5;--track:#0d366b;--link:#6da7ec;--crit:#d03b3b;--good:#0ca30c;--goodtext:#0ca30c;--chip:#262624"""

PAGE = r"""<!doctype html><html lang="en"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>__NAME__ progress</title>
<style>
:root{color-scheme:light dark;__LIGHT__}
@media (prefers-color-scheme:dark){:root:where(:not([data-theme="light"])){__DARK__}}
:root[data-theme=light]{color-scheme:light}:root[data-theme=dark]{color-scheme:dark;__DARK__}
*{box-sizing:border-box}
body{margin:0;background:var(--plane);color:var(--ink);font:15px/1.45 system-ui,-apple-system,"Segoe UI",sans-serif}
main{max-width:1040px;margin:0 auto;padding:28px 20px 64px}
a{color:var(--link);text-decoration:none}a:hover{text-decoration:underline}
button,input,select{font:inherit;color:inherit}
:focus-visible{outline:2px solid var(--fill);outline-offset:2px}
.sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)}
.top{display:flex;justify-content:space-between;align-items:center;gap:12px;margin-bottom:18px}
.eyebrow{color:var(--ink2);font-size:13px;letter-spacing:.04em;text-transform:uppercase}
.right{display:flex;align-items:center;gap:12px}
.pill{display:inline-flex;align-items:center;gap:6px;font-size:13px;color:var(--ink2)}
.dot{width:8px;height:8px;border-radius:50%;background:var(--good)}.pill.off .dot{background:var(--crit)}.pill.snap .dot{background:var(--muted)}
.btn{background:var(--surface);border:0;box-shadow:0 0 0 1px var(--ring);border-radius:8px;padding:5px 10px;cursor:pointer;font-size:13px}
.btn:hover{background:var(--chip)}.btn[aria-pressed=true]{background:var(--ink);color:var(--surface)}
.card{background:var(--surface);border-radius:12px;box-shadow:0 0 0 1px var(--ring)}
h2{font-size:13px;font-weight:600;color:var(--ink2);letter-spacing:.04em;text-transform:uppercase;margin:0 0 10px}
.hero{display:grid;grid-template-columns:minmax(260px,5fr) 8fr;gap:12px;margin-bottom:12px}
.big{padding:20px;display:flex;flex-direction:column}.big .track{margin-top:auto}.big b{font-size:64px;line-height:1;font-weight:600;letter-spacing:-.02em}
.big .of{color:var(--ink2);margin:6px 0 14px}
.tiles{display:grid;grid-template-columns:repeat(4,1fr);gap:12px}
.tile{padding:14px 16px}.tl{color:var(--ink2);font-size:13px}.tv{font-size:28px;font-weight:600;margin-top:2px}
.tile.wide{grid-column:1/-1;display:flex;align-items:center;gap:28px;flex-wrap:wrap}.delta{font-size:13px;color:var(--ink2)}.delta.up{color:var(--goodtext)}
.tv.crit{color:var(--crit)}
.track{height:8px;background:var(--track);border-radius:4px;overflow:hidden}
.track i{display:block;height:100%;background:var(--fill);border-radius:0 4px 4px 0}
.panels{display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-bottom:26px}.panels>:first-child{grid-column:1/-1}
.panel{padding:16px}.panel .more{color:var(--ink2);font-size:13px;padding-top:6px}.empty{color:var(--ink2)}
.item{display:grid;grid-template-columns:18px 44px minmax(0,1fr) auto;align-items:baseline;gap:8px;padding:5px 0}
.ico{width:16px;height:16px;align-self:start;margin-top:3px;color:var(--muted)}.ico svg{display:block;width:16px;height:16px}
.closed .ico{color:var(--good)}.ready .ico{color:var(--fill)}.blocked .ico{color:var(--crit)}
.closed .ttl,.closed .num{color:var(--muted)}.num{font-variant-numeric:tabular-nums}
.ttl{min-width:0;overflow-wrap:anywhere}.wait{color:var(--muted);font-size:12px;margin-left:6px}
.chips{display:flex;gap:6px;flex-wrap:wrap;justify-content:flex-end}
.chip{font-size:11px;padding:1px 7px;border-radius:999px;background:var(--chip);color:var(--ink2);white-space:nowrap}
.chip.p0{background:var(--ink);color:var(--surface);font-weight:600}
.chip.p1{background:none;box-shadow:inset 0 0 0 1px var(--ink2)}
.chip.blocked{background:none;color:var(--crit);box-shadow:inset 0 0 0 1px var(--crit)}
.chip.cur{background:var(--fill);color:#fff}.chip.done{background:none;color:var(--goodtext)}
.meters{display:grid;gap:4px}
.mrow{display:grid;grid-template-columns:90px minmax(0,1fr) 44px;align-items:center;gap:10px;padding:4px 6px;margin:0 -6px;border:0;background:none;border-radius:8px;cursor:pointer;text-align:left;width:calc(100% + 12px)}
.mrow:hover,.mrow[aria-pressed=true]{background:var(--chip)}.mrow .n{color:var(--ink2);font-size:13px;text-align:right;font-variant-numeric:tabular-nums}
.mrow .a{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.bar{position:sticky;top:0;z-index:5;display:flex;flex-wrap:wrap;gap:8px;align-items:center;padding:10px 0;margin-bottom:10px;background:var(--plane);border-bottom:1px solid var(--hair)}
.bar h2{margin:0 8px 0 0}.inp{background:var(--surface);border:0;box-shadow:0 0 0 1px var(--ring);border-radius:8px;padding:5px 10px;min-width:140px;flex:1 1 160px;max-width:260px}
select.inp{min-width:0;flex:0 0 auto}.seg{display:inline-flex;border-radius:8px;box-shadow:0 0 0 1px var(--ring);overflow:hidden;background:var(--surface)}
.seg .btn{box-shadow:none;border-radius:0}.sp{flex:1}
.ms{margin-bottom:10px;padding:0 16px}
.mh{display:grid;grid-template-columns:16px 34px minmax(0,1fr) minmax(80px,32%) 52px;align-items:center;gap:12px;width:100%;padding:13px 0;border:0;background:none;cursor:pointer;text-align:left}
.mh:hover .name{text-decoration:underline}.caret{color:var(--muted);transition:transform .15s}[aria-expanded=true] .caret{transform:rotate(90deg)}
.code{color:var(--muted);font-weight:600;font-size:13px}.name{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.name .chip{margin-left:8px}
.count{color:var(--ink2);font-size:13px;text-align:right;font-variant-numeric:tabular-nums}
.mb{border-top:1px solid var(--hair);padding:6px 0 10px}.mb>p{color:var(--ink2);font-size:13px;margin:6px 0 4px}
ul{list-style:none;margin:0;padding:0}
#tip{position:fixed;z-index:9;pointer-events:none;background:var(--ink);color:var(--surface);border-radius:8px;padding:6px 10px;font-size:13px;box-shadow:0 4px 16px rgba(0,0,0,.2)}
#tip b{font-weight:600}#tip span{opacity:.75;margin-left:6px}
footer{color:var(--muted);font-size:13px;margin-top:24px}
@media (max-width:700px){.hero,.panels{grid-template-columns:1fr}.tiles{grid-template-columns:repeat(2,1fr)}.item{grid-template-columns:18px 40px minmax(0,1fr)}.item .chips{grid-column:3;justify-content:flex-start}
.mh{grid-template-columns:16px 30px minmax(0,1fr) 44px}.mh .track{grid-column:2/-1;order:5}.big b{font-size:52px}}
@media (prefers-reduced-motion:reduce){*{transition:none!important}}
</style>
<main>
<header class="top"><div class="eyebrow">__NAME__ · roadmap progress</div>
<div class="right"><span id="live" class="pill"><i class="dot"></i><span></span></span><button id="theme" class="btn" title="Colour theme">Auto</button></div></header>
<section id="hero" class="hero" aria-label="Overall progress"></section>
<section id="panels" class="panels"></section>
<div id="bar" class="bar" role="search"></div>
<section id="list"></section>
<footer>Generated from <a id="src" href="#">GitHub Issues</a>. The issues are the source of truth.</footer>
</main>
<div id="tip" role="tooltip" hidden></div>
<script>
let D=__DATA__;const LIVE=__LIVE__,S=sessionStorage,$=s=>document.querySelector(s);
const U=JSON.parse(S.ms||"{}"),F={q:"",st:"all",pri:"",area:""};let M;
const h=(t,a={},...k)=>{const e=document.createElement(t);for(const[n,v]of Object.entries(a)){const aria=n.startsWith("aria-");if(v==null||v===false&&!aria)continue;
 if(n.startsWith("on"))e.addEventListener(n.slice(2),v);else e.setAttribute(n,aria?String(v):v===true?"":v)}for(const c of k.flat())if(c!=null&&c!==false)e.append(c);return e};
const sv=(t,a)=>{const e=document.createElementNS("http://www.w3.org/2000/svg",t);for(const k in a)e.setAttribute(k,a[k]);return e};
const I={closed:'<circle cx="8" cy="8" r="6.5" fill="currentColor"/><path d="M5 8.3l2 2 4-4.3" fill="none" stroke="var(--surface)" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>',
 ready:'<circle cx="8" cy="8" r="5" fill="none" stroke="currentColor" stroke-width="1.8"/>',
 waiting:'<circle cx="8" cy="8" r="5" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M6.6 6v4M9.4 6v4" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>',
 blocked:'<circle cx="8" cy="8" r="5" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M4.5 11.5l7-7" stroke="currentColor" stroke-width="1.5"/>'};
const ico=s=>{const e=h("span",{class:"ico"});e.innerHTML='<svg viewBox="0 0 16 16" aria-hidden="true">'+I[s]+"</svg>";return e};  // static trusted markup only
const lab=(i,p)=>(i.labels.find(l=>l.startsWith(p))||"").slice(p.length);
const code=t=>+(t.match(/\d+/)||[1e9])[0];
const rank=p=>({p0:0,p1:1,p2:2})[p]??3,num=(a,b)=>a.localeCompare(b,undefined,{numeric:true});
const ago=t=>{const m=(Date.now()-new Date(t))/6e4;return m<1?"just now":m<60?(m|0)+"m ago":m<1440?(m/60|0)+"h ago":(m/1440|0)+"d ago"};
const track=(d,n,tip)=>h("div",{class:"track",role:"progressbar","aria-valuemin":0,"aria-valuemax":n,"aria-valuenow":d,"data-tip":tip,tabindex:0},h("i",{style:`width:${n?100*d/n:0}%`}));

function model(){
  const iss=D.issues.filter(i=>i.ms&&!i.labels.includes("type:epic")),by=new Map(iss.map(i=>[i.n,i]));  // deps on unplanned issues (e.g. the pinned #1) never block
  for(const i of iss){i.pri=lab(i,"priority:");i.area=lab(i,"area:");i.waits=i.deps.filter(d=>by.get(d)?.open);
    i.state=!i.open?"closed":i.labels.includes("blocked")?"blocked":i.waits.length?"waiting":"ready"}
  const g=new Map;for(const i of iss){if(!g.has(i.ms))g.set(i.ms,{t:i.ms,desc:i.msd,items:[]});g.get(i.ms).items.push(i)}
  const ms=[...g.values()].sort((a,b)=>code(a.t)-code(b.t)||num(a.t,b.t));  // P0..P3 then M6..M9: order by the number, not the letter
  for(const m of ms){m.closed=m.items.some(i=>i.msc);m.done=m.items.filter(i=>!i.open).length;m.total=m.items.length}
  const cur=ms.find(m=>!m.closed&&m.done<m.total);if(cur)cur.cur=true;
  return{iss,ms:ms.filter(m=>!m.closed),cur};  // closed milestones stay in the totals but get no row
}
const cmp=(a,b)=>(!a.open-!b.open)||rank(a.pri)-rank(b.pri)||a.n-b.n;
function row(i,msCode){
  const w=i.waits.length>0&&i.open&&i.state!=="blocked";
  return h("li",{class:"item "+i.state},ico(i.state),h("a",{class:"num",href:i.url},"#"+i.n),
    h("span",{class:"ttl"},h("span",{class:"sr"},i.state+": "),i.t,w&&h("span",{class:"wait"},"waits on "+i.waits.map(x=>"#"+x).join(", "))),
    h("span",{class:"chips"},i.state==="blocked"&&h("span",{class:"chip blocked"},"blocked"),i.pri&&h("span",{class:"chip "+i.pri},i.pri),
      msCode&&h("span",{class:"chip"},msCode),!msCode&&i.area&&h("span",{class:"chip"},i.area)));
}
function spark(iss){
  const t0=new Date;t0.setHours(0,0,0,0);const days=[...Array(14)].map((_,k)=>{const d=new Date(t0);d.setDate(d.getDate()-13+k);return{d,n:0}});
  for(const i of iss)if(i.closed){const c=new Date(i.closed);c.setHours(0,0,0,0);const x=days.find(y=>+y.d===+c);if(x)x.n++}
  const mx=Math.max(1,...days.map(x=>x.n)),svg=sv("svg",{viewBox:"0 0 138 38",width:138,height:38,role:"img","aria-label":"Issues closed per day, last 14 days"});
  days.forEach((x,k)=>{const H=Math.max(2,30*x.n/mx),r=Math.min(3,H/2),X=k*10,Y=36-H,last=k===13;
    svg.append(sv("path",{d:`M${X} 36V${Y+r}a${r} ${r} 0 0 1 ${r} ${-r}h${6-2*r}a${r} ${r} 0 0 1 ${r} ${r}V36z`,fill:last?"var(--fill)":"var(--muted)","fill-opacity":last?1:.55}));
    svg.append(sv("rect",{x:X-2,y:0,width:10,height:38,fill:"transparent",tabindex:0,"data-tip":`${x.n} closed|${x.d.toLocaleDateString(undefined,{month:"short",day:"numeric"})}`}))});
  const a=days.slice(7).reduce((s,x)=>s+x.n,0),b=days.slice(0,7).reduce((s,x)=>s+x.n,0);return{svg,a,b};
}
function overview(){
  const{iss,ms}=M,closed=iss.filter(i=>!i.open).length,n=iss.length,live=iss.filter(i=>i.open),cnt=s=>live.filter(i=>i.state===s).length;
  const sp=spark(iss),d=sp.a-sp.b;
  const tile=(l,v,c)=>h("div",{class:"card tile"},h("div",{class:"tl"},l),h("div",{class:"tv "+(c||"")},v));
  $("#hero").replaceChildren(
    h("div",{class:"card big"},h("b",{},(n?Math.round(100*closed/n):0)+"%"),h("div",{class:"of"},`${closed} of ${n} issues closed`),track(closed,n,`${closed} closed|${live.length} open`)),
    h("div",{class:"tiles"},tile("Ready to start",cnt("ready")),tile("Open",live.length),tile("Blocked",cnt("blocked"),cnt("blocked")?"crit":""),
      tile("P0 open",live.filter(i=>i.pri==="p0").length),
      h("div",{class:"card tile wide"},h("div",{},h("div",{class:"tl"},"Closed in the last 7 days"),h("div",{class:"tv"},sp.a)),sp.svg,
        h("div",{class:"delta "+(d>0?"up":"")},(d>0?"▲ ":d<0?"▼ ":"")+(d?Math.abs(d)+(d>0?" more":" fewer"):"same")+" than the 7 days before"))));
  const ready=iss.filter(i=>i.state==="ready").sort((a,b)=>ms.findIndex(m=>m.t===a.ms)-ms.findIndex(m=>m.t===b.ms)||rank(a.pri)-rank(b.pri)||a.n-b.n);
  const recent=iss.filter(i=>i.closed).sort((a,b)=>b.closed.localeCompare(a.closed)).slice(0,5);
  const ar=new Map;for(const i of iss){const k=i.area||"other";ar.has(k)||ar.set(k,{k,d:0,n:0});const o=ar.get(k);o.n++;o.d+=!i.open}
  const areas=[...ar.values()].sort((a,b)=>(b.n-b.d)-(a.n-a.d)||a.k.localeCompare(b.k));
  const panel=(t,...k)=>h("div",{class:"card panel"},h("h2",{},t),...k);
  $("#panels").replaceChildren(
    panel("Up next",ready.length?h("ul",{},ready.slice(0,6).map(i=>row(i,i.ms.split(" ")[0]))):h("p",{class:"empty"},live.length?"Nothing is ready: every open issue waits on another.":"Everything is closed."),
      ready.length>6&&h("div",{class:"more"},`+${ready.length-6} more ready`)),
    panel("Recently closed",recent.length?h("ul",{},recent.map(i=>h("li",{class:"item closed"},ico("closed"),h("a",{class:"num",href:i.url},"#"+i.n),h("span",{class:"ttl"},i.t),h("span",{class:"chips"},h("span",{class:"chip"},ago(i.closed)))))):h("p",{class:"empty"},"Nothing closed yet.")),
    panel("Progress by area",h("div",{class:"meters"},areas.map(a=>h("button",{class:"mrow","aria-pressed":F.area===a.k,onclick:()=>{F.area=F.area===a.k?"":a.k;sync();list();$("#bar").scrollIntoView({behavior:"smooth"})}},
      h("span",{class:"a"},a.k),track(a.d,a.n,`${a.d} closed|${a.n-a.d} open`),h("span",{class:"n"},a.d+"/"+a.n))))));
}
const match=i=>(!F.q||(i.t+" #"+i.n).toLowerCase().includes(F.q))&&(!F.pri||i.pri===F.pri)&&(!F.area||(i.area||"other")===F.area)&&
  (F.st==="all"||(F.st==="open"?i.open:i.state===F.st));
const act=()=>F.q||F.st!=="all"||F.pri||F.area;
const isOpen=m=>m.t in U?U[m.t]:!!m.cur;
function list(){
  const L=$("#list");L.replaceChildren();tg.textContent=M.ms.some(m=>!isOpen(m))?"Expand all":"Collapse all";
  for(const m of M.ms){
    const items=m.items.filter(match).sort(cmp);if(act()&&!items.length)continue;
    const open=!!act()||isOpen(m),[code,...nm]=m.t.split(" "),done=m.closed||m.done===m.total;
    L.append(h("div",{class:"card ms"},
      h("button",{class:"mh","aria-expanded":open,onclick:()=>{if(act())return;U[m.t]=!open;S.ms=JSON.stringify(U);list()}},
        h("span",{class:"caret"},"▸"),h("span",{class:"code"},code),
        h("span",{class:"name"},nm.join(" "),m.cur&&h("span",{class:"chip cur"},"current"),done&&h("span",{class:"chip done"},"✓ done")),
        track(m.done,m.total,`${m.done} closed|${m.total-m.done} open`),h("span",{class:"count"},m.done+"/"+m.total)),
      open&&h("div",{class:"mb"},m.desc&&h("p",{},m.desc),h("ul",{},items.map(i=>row(i))))));
  }
  if(!L.children.length)L.append(h("p",{class:"empty"},"No issues match these filters."));
}
const bar=$("#bar"),q=h("input",{class:"inp",type:"search",placeholder:"Search title or #number","aria-label":"Search issues",oninput:e=>{F.q=e.target.value.toLowerCase();list()}}),
  pri=h("select",{class:"inp","aria-label":"Priority",onchange:e=>{F.pri=e.target.value;list()}},h("option",{value:""},"Any priority"),["p0","p1","p2"].map(p=>h("option",{value:p},p))),
  area=h("select",{class:"inp","aria-label":"Area",onchange:e=>{F.area=e.target.value;sync();list()}}),
  seg=h("div",{class:"seg",role:"group","aria-label":"Status"}),
  tg=h("button",{class:"btn",onclick:()=>{const v=M.ms.some(m=>!isOpen(m));for(const m of M.ms)U[m.t]=v;S.ms=JSON.stringify(U);list()}});
function sync(){  // filter controls follow the data: area options, status counts
  const live=M.iss.filter(i=>i.open),c={all:M.iss.length,open:live.length,ready:0,blocked:0,closed:M.iss.length-live.length};
  for(const i of live)if(c[i.state]!==undefined)c[i.state]++;
  seg.replaceChildren(...["all","open","ready","blocked","closed"].map(s=>h("button",{class:"btn","aria-pressed":F.st===s,onclick:()=>{F.st=s;sync();list()}},s[0].toUpperCase()+s.slice(1)+" "+c[s])));
  const ks=[...new Set(M.iss.map(i=>i.area||"other"))].sort();area.replaceChildren(h("option",{value:""},"Any area"),ks.map(k=>h("option",{value:k},k)));area.value=F.area;
  for(const b of document.querySelectorAll(".mrow"))b.setAttribute("aria-pressed",b.firstChild.textContent===F.area);
}
bar.append(h("h2",{},"Issues"),q,seg,pri,area,h("span",{class:"sp"}),tg);
function render(){M=model();overview();sync();list();$("#src").href=D.url+"/issues"}

const live=$("#live");
function pill(kind,text){live.className="pill "+kind;live.lastChild.textContent=text}
if(LIVE){pill("","Live");
  setInterval(async()=>{try{const d=await(await fetch("/data",{cache:"no-store"})).json();pill("","Live · checked "+new Date().toLocaleTimeString());
    if(d.digest!==D.digest){D=d;render()}}catch{pill("off","Offline, retrying")}},5000)}
else pill("snap","Snapshot · "+new Date(D.generated).toLocaleString());
setInterval(()=>M&&overview(),60000);  // keeps "5m ago" honest

const th=$("#theme"),T=["auto","light","dark"];let ti=T.indexOf(localStorage.theme||"auto");
const applyTheme=()=>{const t=T[ti];t==="auto"?delete document.documentElement.dataset.theme:document.documentElement.dataset.theme=t;th.textContent=t[0].toUpperCase()+t.slice(1)};
th.onclick=()=>{ti=(ti+1)%3;localStorage.theme=T[ti];applyTheme()};applyTheme();

const tip=$("#tip"),show=(el,x,y)=>{const[v,l]=el.getAttribute("data-tip").split("|");tip.replaceChildren(h("b",{},v),l&&h("span",{},l));tip.hidden=false;
  tip.style.left=Math.max(8,Math.min(x+12,innerWidth-tip.offsetWidth-8))+"px";tip.style.top=(y+16)+"px"};
document.addEventListener("pointermove",e=>{const el=e.target.closest?.("[data-tip]");el?show(el,e.clientX,e.clientY):tip.hidden=true});
document.addEventListener("focusin",e=>{const el=e.target.closest?.("[data-tip]");if(el){const r=el.getBoundingClientRect();show(el,r.left,r.bottom)}});
document.addEventListener("focusout",()=>tip.hidden=true);
render();
</script></html>"""


def page(data, live):
    return (PAGE.replace("__LIGHT__", LIGHT).replace("__DARK__", DARK).replace("__NAME__", html.escape(data["name"]))
            .replace("__LIVE__", "true" if live else "false")
            .replace("__DATA__", json.dumps(data).replace("</", "<\\/")))  # "</" would end the <script> early


def serve(port):
    import http.server, threading, time, webbrowser
    cache, lock = {"t": 0.0, "v": None}, threading.Lock()

    def current():  # at most one `gh` fetch per 10 s however many tabs poll; keep serving stale if gh fails
        with lock:
            if time.time() - cache["t"] > 10:
                try:
                    cache["v"] = fetch()
                except Exception:
                    if cache["v"] is None:
                        raise
                cache["t"] = time.time()
            return cache["v"]

    class H(http.server.BaseHTTPRequestHandler):
        def do_GET(self):
            d = current()
            body, kind = (json.dumps(d), "application/json") if self.path == "/data" else (page(d, True), "text/html")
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
        port = 20000 + zlib.crc32(current()["name"].encode()) % 20000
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
