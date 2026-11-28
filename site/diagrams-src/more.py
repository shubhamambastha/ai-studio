import json
def C(id,t,l,s,x,y,w=140,tag=None):
    d={"id":id,"type":t,"label":l,"sublabel":s,"pos":[x,y],"size":[w,60]}
    if tag:d["tag"]=tag
    return d
def E(a,b,l=None,v="default",fs="right",ts="left",**k):
    d={"id":f"{a}-{b}","from":a,"to":b,"variant":v}
    if l:d["label"]=l
    if fs:d["fromSide"]=fs
    if ts:d["toSide"]=ts
    d.update(k);return d
def out(n,t,c,e,cards,b=None):
    s={"schema_version":1,"diagram_type":"architecture","meta":{"title":t,"output":f"../diagrams/{n}.html","quality_profile":"showcase"},"components":c,"connections":e,"cards":cards}
    if b:s["boundaries"]=b
    json.dump(s,open(n+".json","w"),indent=1)
def grid(items,x0,y0,dx=190,dy=95,cols=3):
    return [(x0+(i%cols)*dx,y0+(i//cols)*dy) for i in range(len(items))]

# 1 roadmap
rm=[("mvp1","emerald","backend","YouTube + product pipelines","ideas to script, PRD to tickets"),
    ("mvp2","emerald","backend","Footage to edit package","NAS, Drive, render, QC"),
    ("mvp3","emerald","messagebus","n8n, ClickUp, notifications","approval-gated"),
    ("mvp4","emerald","database","Memory, audit, backups","MFA where available"),
    ("nx1","amber","backend","Shot list, Fact-Checker","read-only agents"),
    ("nx2","amber","backend","Instagram drafts","publishing stays manual"),
    ("nx3","amber","database","Feedback memory, agent tests","semantic search"),
    ("lt1","rose","backend","Coding and QA agents","sandboxed repo, human merge"),
    ("lt2","rose","backend","Crop variants","4:5, 9:16, 1:1"),
    ("v21","cyan","security","Agent skill engine","GitHub or ZIP install, sandbox")]
comps=[];wr={"MVP":[],"Next":[],"Later":[],"V2":[]}
rows={"mvp":0,"nx":1,"lt":2,"v2":3}
cnt={}
for id,dot,t,l,s in rm:
    k=id[:2] if id[:2] in("nx","lt","v2") else "mvp"
    i=cnt.get(k,0);cnt[k]=i+1
    comps.append(C(id,t,l,s,40+i*210,110+rows[k]*150,190))
    wr[{"mvp":"MVP","nx":"Next","lt":"Later","v2":"V2"}[k]].append(id)
out("roadmap","Roadmap and Scope",comps,[],
 [{"dot":"emerald","title":"MVP","items":["Build parts 1 to 9 in order","Parts 1 to 5 are the first working slice","Everything outside the app is approval-gated"]},
  {"dot":"amber","title":"Next","items":["Shot list, fact check, Instagram drafts","Feedback memory and agent tests"]},
  {"dot":"rose","title":"Later and V2","items":["Coding and QA agents come after the MVP","The skill engine needs the sandbox host first"]}],
 [{"kind":"region","label":k,"wraps":v} for k,v in wr.items()])

# 2 ui navigation
ui=[("login","Login","owner password + session",0,0),("dash","Dashboard","runs, spend, approvals",1,0),("ws","Workspace home","YouTube, Instagram, Products",2,0),
    ("agents","Agents","list",2,1),("editor","Agent editor","prompt, tools, model",3,1),
    ("start","Pipelines","start form",3,0),("run","Run detail","timeline, live events",4,0),("appr","Approvals inbox","count badge",4,1),
    ("art","Artifacts library","versions, kinds",1,2),("mem","Memory","view, edit, delete",2,2),("hist","Execution history","model and tool calls",3,2),("audit","Audit log","approvals, actions",4,2),("set","Settings","providers, policies",0,2)]
comps=[C(i,"frontend" if i not in("appr",) else "security",l,s,40+c*190,110+r*140,150) for i,l,s,c,r in ui]
conns=[E("login","dash",None,"emphasis"),E("dash","ws","","default"),E("ws","start",None,"emphasis","right","left") if False else E("ws","start",None,"emphasis","right","left"),
       E("start","run",None,"emphasis"),E("run","appr",None,"security","bottom","top"),E("ws","agents",None,"default","bottom","top"),E("agents","editor")]
out("ui-navigation","UI Screens and Navigation",comps,conns,
 [{"dot":"cyan","title":"Desktop","items":["Left sidebar: Dashboard, three workspaces, Approvals with badge","Artifacts, Memory, Audit log, Settings"]},
  {"dot":"amber","title":"Phone","items":["Bottom bar: Home, Approvals, Runs, More","More holds Artifacts, Memory, Audit log, Settings"]},
  {"dot":"emerald","title":"Core loop","items":["Start a run, watch it, decide at the gate","Live events with polling as fallback"]}])

# 3 testing
tr=[("c","Every commit","unit tests"),("d","Change to db/","migration tests"),("p","Every pull request","integration + worker scenarios"),("b","Before every deploy","regression, media, UI end to end"),("m","Monthly or host change","infrastructure tests"),("a","Model change","agent evaluation")]
comps=[];conns=[]
for i,(id,a,b) in enumerate(tr):
    y=90+i*95
    comps.append(C("t_"+id,"external",a,"trigger",40,y))
    comps.append(C("r_"+id,"backend",b.split(" + ")[0] if False else b,"",330,y,260))
    conns.append(E("t_"+id,"r_"+id,None,"emphasis"))
comps.append(C("done","security","Definition of done","tests, docs, logs clean, used once by hand",700,300,200))
conns+= [E("r_p","done",None,"dashed"),E("r_b","done",None,"dashed")]
out("testing-levels","Test Levels and Triggers",comps,conns,
 [{"dot":"emerald","title":"Fast","items":["Unit tests on every commit","Worker scenarios use scripted model responses"]},
  {"dot":"amber","title":"Before deploy","items":["Regression suite on fixed inputs","Media fixtures and Playwright UI paths"]},
  {"dot":"rose","title":"Slow","items":["Backup restore and mounts checked monthly","Agent evaluation before switching a model"]}])

# 4 media presets
out("media-presets","Media Presets and QC",
 [C("src","database","Source footage","read-only on NAS",40,230),
  C("proxy","backend","Proxy","960x540, H.264 Main, CRF 26-28",300,110,200),
  C("master","backend","Master","1920x1080, H.264 High, AAC 192k",300,230,200),
  C("thumb","backend","Thumbnail","1280x720, JPEG or PNG, under 2 MB",300,350,200),
  C("loud","security","Loudness","-14 LUFS starting target",580,230),
  C("qc","security","QC","peak, black frames",580,350),
  C("review","frontend","Dashboard review","gate 1 and gate 2",580,110),
  C("deliver","external","Delivery","Drive or NAS, named by convention",820,230,170)],
 [E("src","proxy"),E("src","master",None,"emphasis"),E("src","thumb",None,"dashed"),E("proxy","review"),E("master","loud",None,"emphasis"),E("loud","qc",None,"emphasis","bottom","top"),E("qc","deliver",None,"emphasis")],
 [{"dot":"cyan","title":"Presets","items":["Master: MP4 faststart, 30 fps, Rec. 709","Proxy for review and editing","Instagram variants are Later"]},
  {"dot":"amber","title":"Checks","items":["Loudness target set in the brand template","QC failure goes to gate 2 with the report"]},
  {"dot":"emerald","title":"Starting values","items":["Tune on the first real render","Record changes in media-specs.md"]}])

# 5 security layers
th=[("net","Access","T3 login, T15 exposure","Tailscale only, one published port",0,0),("web","T5 webhooks","spoofed approvals","shared secret, internal token",1,0),("pub","T12 publishing","unintended post","manual, policy-gated",2,0),
    ("inj","T1 injection","hostile content","allowlisted tools, gated writes",0,1),("ssrf","T4 SSRF","private URLs","host allowlist",1,1),("mem","T13 memory","poisoned facts","approved sources only",2,1),
    ("file","T6 malware","bad video","ClamAV, quarantine",0,2),("path","T7 traversal","../ names","resolve and check root",1,2),("esc","T11 escape","docker socket","no socket, non-root",2,2),
    ("cost","T8 cost","runaway agent","per-run budget, turn limit",0,3),("data","T9 data loss","bad migration","encrypted backups",1,3),("sec","T2 secrets","key in a log","no key in logs or responses",2,3)]
comps=[C(i,"security",l,f"{s}: {c}",40+x*270,90+y*100,250) for i,l,s,c,x,y in th]
out("security-layers","Threats and Controls",comps,[],
 [{"dot":"rose","title":"Boundaries","items":["Only proxy is published, on the Tailscale address","Content from outside is data, never instructions"]},
  {"dot":"amber","title":"Gates","items":["External writes are proposed, then approved","Publishing is manual in the MVP"]},
  {"dot":"emerald","title":"Recovery","items":["Nightly encrypted backups with monthly restore tests","T16 untrusted skills is a v2 concern"]}],
 [{"kind":"region","label":"Access and approvals","wraps":["net","web","pub"]},{"kind":"region","label":"Untrusted input","wraps":["inj","ssrf","mem"]},{"kind":"region","label":"Files and host","wraps":["file","path","esc"]},{"kind":"region","label":"Money and data","wraps":["cost","data","sec"]}])

# 6 skill engine
out("skill-engine","V2 Skill Engine",
 [C("gh","external","GitHub or ZIP","SKILL.md folder",40,110,130),
  C("val","security","Validate","format, duplicates",230,110,130),
  C("lib","database","Skill library","versions, dashboard",420,110,150),
  C("assign","frontend","Assign","enable, update, rollback",420,250,150),
  C("load","backend","Loader","progressive loading",630,110,150),
  C("tools","messagebus","Agent tools","four tools",630,250,150),
  C("graph","backend","LangGraph agent","skill IDs",840,110,130),
  C("sand","cloud","Sandbox host","no network, V2-6",630,390,150),
  C("gate","security","Approval gate","scripts need it",840,390,130)],
 [E("gh","val",None,"emphasis"),E("val","lib",None,"emphasis"),E("lib","load",None,"emphasis"),E("lib","assign",None,"default","bottom","top"),E("load","graph",None,"emphasis"),E("load","tools",None,"default","bottom","top"),E("tools","sand",None,"dashed","bottom","top"),E("sand","gate",None,"security","right","left")],
 [{"dot":"emerald","title":"Without sandbox","items":["V2-1 to V2-5 and V2-8 need no sandbox","Instruction-only skills ship first"]},
  {"dot":"rose","title":"With sandbox","items":["Scripts run only on a separate host","Installing never runs a script","Network off by default"]},
  {"dot":"cyan","title":"Format","items":["Open Agent Skills: SKILL.md plus optional scripts, references, assets"]}])

# 7 ADR stack
out("adr-stack","LangChain and LangGraph Decision",
 [C("lg","backend","LangGraph.js","runtime: state, checkpoints, gates",40,150,170),
  C("prov","security","Provider layer","our thin layer, secrets from backend",270,150,170),
  C("lc","backend","LangChain.js","chat models, tools, parsing, loaders",500,150,190),
  C("anth","cloud","Anthropic","Claude",750,60),C("oai","cloud","OpenAI","also embeddings",750,150),C("gem","cloud","Google Gemini","",750,240),C("compat","cloud","OpenAI-compatible","base URL + key",750,330),
  C("pg","database","PostgreSQL","observability, cost, checkpoints",270,330,170),
  C("ls","external","LangSmith","not used, worker refuses to start if tracing is set",40,330,200)],
 [E("lg","prov",None,"emphasis"),E("prov","lc",None,"emphasis"),E("lc","anth"),E("lc","oai"),E("lc","gem"),E("lc","compat"),E("prov","pg","cost, calls","default","bottom","top",labelDy=24),E("ls","pg",None,"security","right","left")],
 [{"dot":"emerald","title":"Decision","items":["LangGraph.js runs agents and workflows","LangChain.js used selectively behind our provider layer"]},
  {"dot":"rose","title":"No LangSmith","items":["Tracing env vars must be unset or false","Checked at worker startup"]},
  {"dot":"cyan","title":"Observability","items":["Application-owned in PostgreSQL","Prompts stored as hash and size","OpenTelemetry optional, off at first"]}])

# 8 worker internals
out("worker-internals","LangGraph Worker Internals",
 [C("q","messagebus","Queue consumer","Redis jobs",40,110),
  C("api","backend","Internal client","API internal endpoints",40,260),
  C("graph","backend","Graph run","thread_id = run id",260,110),
  C("agent","backend","Agent step","LLM + tools, turn limit",480,110),
  C("model","cloud","Provider layer","retries with backoff",700,110),
  C("gate","security","Gate","interrupt, wait for decision",480,260),
  C("cp","database","Postgres checkpointer","resume after crash",260,260),
  C("guard","security","Boundary checks","cancelRequested, budget",260,410),
  C("ev","messagebus","Events","POST /internal/events",40,410)],
 [E("q","graph",None,"emphasis"),E("graph","agent",None,"emphasis"),E("agent","model"),E("agent","gate",None,"security","bottom","top"),E("graph","cp",None,"default","bottom","top"),E("cp","guard",None,"default","bottom","top"),E("guard","ev",None,"dashed","left","right"),E("ev","api",None,"dashed","top","bottom")],
 [{"dot":"emerald","title":"Runs","items":["Jobs from Redis become graph runs","Checkpoints let a restarted worker resume"]},
  {"dot":"amber","title":"Guards","items":["Budget and cancel checked at every node boundary","Rework loop capped at two per gate"]},
  {"dot":"cyan","title":"Visibility","items":["Events go to the API, which streams them to the UI","Retry policy per node"]}])
