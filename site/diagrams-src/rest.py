import json
exec(open('more.py').read().split('# 1 roadmap')[0])
X=[40,230,420,610,800]; Y=[110,250,390,530]
def G(id,t,l,s,c,r,w=140): return C(id,t,l,s,X[c],Y[r],w)
# 1 docs map
grp=[("g1","What to build","build guide, FEATURES, FLOWS, plan"),("g2","How it works","architecture, data, API, agents, pipelines"),("g3","Running it","config, integrations, media, ops, security, testing"),("g4","Interface and content","UI screens, brand profile"),("g5","Before you start","checklists, glossary"),("g6","Decisions","ADRs")]
out("docs-map","Documentation Map",[C("start","frontend","README","start here",40,250)]+[C(i,"database",l,s,300,70+k*90,260) for k,(i,l,s) in enumerate(grp)],[E("start",i,None,"emphasis" if i=="g1" else "default") for i,_,_ in grp],
 [{"dot":"emerald","title":"Read first","items":["README, then the plan","FEATURES and FLOWS say what to build","The build guide says in what order"]},{"dot":"amber","title":"Status","items":["Final: agreed, build from it","Draft: written, open to change","Proposal: needs your decision"]},{"dot":"cyan","title":"Keep current","items":["Change an ADR first, then dependent docs","Update the build doc with each code change"]}])
# 2 ADR lifecycle
json.dump({"schema_version":1,"diagram_type":"lifecycle","meta":{"title":"ADR Lifecycle","output":"../diagrams/adr-lifecycle.html","viewBox":[980,660],"quality_profile":"showcase"},
 "lanes":[{"id":"main","label":"Decision path"},{"id":"exits","label":"Not adopted"}],
 "states":[{"id":"write","type":"start","label":"write","sublabel":"next number, slug","lane":"main","col":1,"step":"01","tag":"author"},
  {"id":"proposed","type":"waiting","label":"proposed","sublabel":"under discussion","lane":"main","col":2,"step":"02","tag":"review"},
  {"id":"accepted","type":"success","label":"accepted","sublabel":"in effect","lane":"main","col":3,"step":"03","tag":"decided"},
  {"id":"superseded","type":"neutral","label":"superseded","sublabel":"replaced by a new ADR","lane":"main","col":4,"step":"04","tag":"kept"},
  {"id":"rejected","type":"failure","label":"rejected","sublabel":"kept, with the reason","lane":"exits","col":0,"tag":"terminal"}],
 "transitions":[{"id":"a","from":"write","to":"proposed","variant":"emphasis"},{"id":"b","from":"proposed","to":"accepted","variant":"emphasis"},{"id":"c","from":"accepted","to":"superseded","variant":"default"},{"id":"d","from":"proposed","to":"rejected","variant":"security","fromSide":"bottom","toSide":"top","route":"straight"}],
 "cards":[{"dot":"emerald","title":"Writing","items":["Context, Decision, Consequences, Alternatives, Related","Add it to the index and update affected docs"]},{"dot":"amber","title":"Rule","items":["Never edit an accepted decision","Supersede it with a new ADR and link both"]},{"dot":"rose","title":"Records stay","items":["Rejected and superseded ADRs are kept"]}]},open("adr-lifecycle.json","w"),indent=1)
# 3 postgres setup
out("postgres-setup","PostgreSQL Setup",
 [G("init","backend","init scripts","extension: vector",0,0),G("mig","backend","migrate job","001 to 007",1,0),G("grants","security","grants.sql","roles, privileges",2,0),
  G("db","database","db","pgvector pg16",2,1),G("api","backend","api","role db_app",3,1),G("wk","backend","worker","role db_worker",3,2),
  G("dump","backend","pg_dump + age","nightly, 03:00",2,2),G("nas","database","NAS backups","14 daily dumps",1,2),G("redis","messagebus","redis","queues, no ports",0,1)],
 [E("init","mig",None,"emphasis"),E("mig","grants",None,"emphasis"),E("grants","db",None,"emphasis","bottom","top"),E("db","api",None,"default"),E("db","wk",None,"default","right","left"),E("db","dump",None,"dashed","bottom","top"),E("dump","nas",None,"emphasis","left","right")],
 [{"dot":"emerald","title":"Order","items":["Empty volume runs init scripts once","Migrations apply in order, then grants"]},{"dot":"rose","title":"Roles","items":["Separate roles for api, worker, and n8n","Audit tables cannot be updated or deleted by the app"]},{"dot":"amber","title":"Backups","items":["Encrypted dumps to the NAS, restore tested monthly","Redis and db publish no ports"]}])
# 4 api modules
out("api-modules","API Structure",
 [G("ui","frontend","web","Next.js",0,0),G("proxy","security","proxy","Tailscale HTTPS",1,0),G("api","backend","api","NestJS modules",2,0),G("redis","messagebus","redis","BullMQ queues",3,0),G("wk","backend","worker","LangGraph",4,0),
  G("sse","messagebus","live events","server-sent events",1,1),G("pg","database","PostgreSQL","only the API writes",2,1),G("int","security","internal endpoints","service token",4,1)],
 [E("ui","proxy",None,"emphasis"),E("proxy","api",None,"emphasis"),E("api","redis","jobs","emphasis"),E("redis","wk",None,"emphasis"),E("api","pg",None,"default","bottom","top"),E("wk","int","results, events","dashed","bottom","top",labelDy=24),E("api","sse",None,"dashed","bottom","top")],
 [{"dot":"emerald","title":"Modules","items":["Auth, workspaces, agents, pipelines, runs","Approvals, artifacts, memories, audit, health"]},{"dot":"cyan","title":"Workers","items":["Jobs go through BullMQ","Workers report through internal endpoints with a token"]},{"dot":"amber","title":"Live status","items":["Events stream to the UI as server-sent events","Execution history is read from the database"]}])
# 5 ui build
pages=[("login","Login","owner session",0,0),("agents","Agents","list and editor",1,0),("pipes","Pipelines","start form",2,0),("live","Live run","SSE, poll 3 s",0,1),("appr","Approvals","approve, rework",1,1),("art","Artifacts","library",2,1),("mem","Memory","view, edit",0,2),("audit","Audit log","filters",1,2),("hist","History","model, tool calls",2,2)]
out("ui-structure","UI Structure",[G(i,"frontend",l,s,c,r) for i,l,s,c,r in pages]+[G("client","backend","API client","one module",3,1),G("api","backend","API","only backend",4,1)],
 [E("pipes","client",None,"default"),E("art","client",None,"default"),E("client","api",None,"emphasis")],
 [{"dot":"cyan","title":"Pattern","items":["Server components for lists","Client components for live run views"]},{"dot":"amber","title":"Live","items":["Subscribe to the event stream","Fall back to polling every 3 seconds"]},{"dot":"emerald","title":"Quality","items":["Responsive and accessible pass in step 13","The UI calls the API only"]}],
 [{"kind":"region","label":"Screens","wraps":[i for i,_,_,_,_ in pages]}])
# 6 n8n
out("n8n-workflows","n8n Workflows",
 [C("api","backend","api","approval events",40,200),C("hook","security","webhook","shared secret",230,200),C("notify","messagebus","notify workflow","approval needed, done, failed",420,110,170),C("cu","messagebus","clickup-create","idempotent",420,290,170),
  C("tg","external","Telegram or email","notification",640,110,170),C("clickup","external","ClickUp","one list",640,290,170),
  C("repo","database","n8n/workflows","exported JSON, no credentials",230,420,190),C("key","security","N8N_ENCRYPTION_KEY","back it up",460,420,190)],
 [E("api","hook",None,"emphasis"),E("hook","notify",None,"emphasis"),E("hook","cu",None,"emphasis"),E("notify","tg"),E("cu","clickup",None,"security")],
 [{"dot":"emerald","title":"Scope","items":["Notifications and ClickUp task creation only","n8n is not the source of workflow truth"]},{"dot":"rose","title":"Safety","items":["Editor behind Tailscale, webhooks need a secret","Large files never go through n8n"]},{"dot":"amber","title":"Repeatable","items":["Workflows exported to the repo, credentials relinked by hand","A retry never creates duplicate tickets"]}])
# 7 nas layout
rows=[("w0","Intake step","footage","Original files, kept","r0","Workers, read-only"),("w1","Intake downloads","staging","deleted after 7 days","r1","Storage module"),("w2","Scan failures","quarantine","kept until you delete","r2","Nobody, not mounted"),("w3","Render worker","renders","finished outputs, kept","r3","Workers and you"),("w4","Backup job","backups","14 daily copies","r4","Restore only")]
comps=[];conns=[]
for k,(w,wl,f,fs,r,rl) in enumerate(rows):
    y=90+k*95
    comps+= [C(w,"backend",wl,"writes",40,y),C("f"+str(k),"database",f+"/",fs,300,y,170),C(r,"security" if k==2 else "frontend",rl,"reads",560,y)]
    conns+= [E(w,"f"+str(k),None,"emphasis"),E("f"+str(k),r,None,"dashed" if k==2 else "default")]
out("nas-layout","NAS Layout and Access",comps,conns,
 [{"dot":"emerald","title":"Footage","items":["Written by intake only, read-only for workers","Deleting footage needs approval"]},{"dot":"rose","title":"Quarantine","items":["Failed scans go here","No worker can read it"]},{"dot":"amber","title":"Retention","items":["Staging 7 days, scratch 24 hours","Backups 14 daily, nightly dry-run first"]}])
# 8 drive flow
out("drive-flow","Google Drive Flow",
 [G("drive","external","Footage folder","Google Drive",0,0),G("list","backend","list folder","read-only scope",1,0),G("intake","backend","intake","small or large",2,0),G("stage","database","NAS staging","then validate",3,0),
  G("rend","database","NAS renders","approved output",3,1),G("up","backend","delivery upload","needs approval",2,1),G("dest","external","Delivery folder","Google Drive",1,1),
  G("tok","security","refresh token","encrypted on the VM",0,1),G("ea","database","external_actions","idempotency key",2,2)],
 [E("drive","list",None,"emphasis"),E("list","intake",None,"emphasis"),E("intake","stage",None,"emphasis"),E("rend","up",None,"emphasis","left","right"),E("up","dest",None,"security","left","right"),E("up","ea",None,"dashed","bottom","top")],
 [{"dot":"emerald","title":"Intake","items":["List the chosen folder, copy to NAS staging","Validation and scanning follow in part 7"]},{"dot":"amber","title":"Delivery","items":["Upload happens only after approval","Retries use the idempotency key"]},{"dot":"rose","title":"Auth","items":["Scopes: drive.readonly and drive.file","Reauthorize when the token expires (runbook R4)"]}])
# 9 checklists
steps=[("a1","Accounts, keys","before building",0,0),("a2","Hardware, network","before building",1,0),("a3","Decisions","before building",2,0),("a4","Content","brand profile",3,0),
       ("a5","Security, records","before building",3,1),("a6","Build","parts 1 to 9",2,1),("b1","Database, services","first real run",1,1),("b2","Safety","approvals, budgets",0,1),
       ("b3","Behaviour","pipelines work",0,2),("b4","Recovery","backup restored",1,2),("b5","Documents","kept current",2,2),("b6","Go live","first real run",3,2)]
out("checklists-flow","Checklists Flow",[G(i,"security" if i=="b6" else "frontend",l,s,c,r) for i,l,s,c,r in steps],
 [E("a1","a2",None,"emphasis"),E("a2","a3"),E("a3","a4"),E("a4","a5",None,"default","bottom","top"),E("a5","a6",None,"emphasis","left","right"),E("a6","b1",None,"emphasis","left","right"),E("b1","b2",None,"default","left","right"),E("b2","b3",None,"default","bottom","top"),E("b3","b4"),E("b4","b5"),E("b5","b6",None,"emphasis")],
 [{"dot":"emerald","title":"Before building","items":["Accounts and keys, hardware, decisions","Content and security basics"]},{"dot":"amber","title":"Before the first real run","items":["Services, safety, behaviour, recovery","Documents up to date"]},{"dot":"rose","title":"Go live","items":["Only after a restored backup and a port check"]}])
# 10 config map
out("config-map","Where Settings Live",
 [C("dash","frontend","dashboard","policies, model per agent",40,110,170),C("env","security",".env","secrets, every service",40,250,170),C("files","database","config files","models.json, templates",40,390,170),
  C("api","backend","api","policies, budgets, session",400,110,170),C("wk","backend","worker","keys, models, limits",400,250,170),C("mw","backend","media-worker","templates, NAS, Drive",400,390,170)],
 [E("dash","api",None,"dashed"),E("env","wk",None,"emphasis"),E("files","mw",None,"default")],
 [{"dot":"rose","title":".env","items":["Secrets and per-service settings, for every service","Readable only by you, never in git"]},{"dot":"cyan","title":"Files","items":["models.json: allowed models and prices","Brand templates and seed agents"]},{"dot":"amber","title":"Dashboard","items":["Approval policies and per-agent model settings","Stored in the database"]}])
# 11 artifact kinds
ak=[("ideas","ideas","MVP",0,0),("research","research","MVP",1,0),("script","script","MVP",2,0),("shot","shot_list","Next",3,0),
    ("brief","brief","MVP",0,1),("mkt","market_research","MVP",1,1),("stack","stack_options","MVP",2,1),("prd","prd","MVP",3,1),
    ("tick","ticket_batch","MVP",2,2),("story","user_stories","MVP",3,2),("cut","cut_plan","MVP",0,2),("ig","instagram_drafts","Next",0,3),("fact","fact_check","Next",1,3)]
out("artifact-kinds","Artifact Kinds",[G(i,"database",l,s,c,r) for i,l,s,c,r in ak],
 [E("ideas","research"),E("research","script"),E("script","shot",None,"dashed"),E("brief","mkt"),E("mkt","stack"),E("stack","prd"),E("prd","story",None,"default","bottom","top"),E("story","tick",None,"default","left","right")],
 [{"dot":"cyan","title":"YouTube","items":["ideas, research, script","shot_list, fact_check, instagram_drafts are Next"]},{"dot":"emerald","title":"Products","items":["brief, market_research, stack_options","prd, user_stories, ticket_batch"]},{"dot":"amber","title":"Rules","items":["The worker validates every output against its schema","Footage uses cut_plan"]}])
# 12 glossary
out("glossary-map","Concept Map",
 [G("ws","frontend","Workspace","YouTube, Instagram, Products",0,0,150),G("pl","backend","Pipeline","steps, gates, actions",1,0,150),G("run","backend","Run","one execution",2,0),G("step","backend","Step","agent or action",3,0),
  G("appr","security","Approval","at a gate",2,1),G("agent","backend","Agent","saved configuration",3,1),G("tool","messagebus","Tool call","redacted input",3,2),G("mc","messagebus","Model call","tokens, cost",4,1),
  G("art","database","Artifact","saved output",4,0),G("mem","database","Memory","approved only",4,2),G("ext","external","External action","preview, idempotent",2,2)],
 [E("ws","pl"),E("pl","run",None,"emphasis"),E("run","step",None,"emphasis"),E("run","appr",None,"security","bottom","top"),E("step","agent",None,"default","bottom","top"),E("agent","tool",None,"default","bottom","top"),E("agent","mc",None,"default"),E("step","art",None,"emphasis"),E("art","mem",None,"dashed","bottom","top") if False else E("appr","ext",None,"security","bottom","top")],
 [{"dot":"emerald","title":"Work","items":["A workspace holds pipelines","A run executes a pipeline as steps"]},{"dot":"amber","title":"Control","items":["Gates open approvals","External actions run only after approval"]},{"dot":"cyan","title":"Record","items":["Every model call and tool call is logged","Artifacts feed memory only when approved"]}])
# 13 brand profile
out("brand-profile-use","Brand Profile Use",
 [C("bp","frontend","Brand profile","13 sections you fill in",40,250,170),C("bm","database","Brand memory","per workspace",260,250),
  C("a1","backend","Idea Researcher","voice, pillars",470,60),C("a2","backend","Scriptwriter","voice, structure, pacing",470,160,170),C("a3","backend","Rough-Cut Planner","editing taste",470,260,170),C("a4","backend","Repurposer","Instagram notes",470,360,170),C("a5","backend","Product agents","products notes",470,460,170)],
 [E("bp","bm",None,"emphasis"),E("bm","a1"),E("bm","a2",None,"emphasis"),E("bm","a3"),E("bm","a4"),E("bm","a5")],
 [{"dot":"emerald","title":"Sections","items":["Basics, voice, pillars, structure, editing taste","Titles, do and don't, banned phrases, claims"]},{"dot":"amber","title":"Use","items":["Saved as brand memory","Applied to every output in its workspace"]},{"dot":"cyan","title":"Revise","items":["Keep a revision history at the end of the profile"]}])
