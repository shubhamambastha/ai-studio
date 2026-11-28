import json
def C(id,t,l,s,x,y,w=140,tag=None):
    d={"id":id,"type":t,"label":l,"sublabel":s,"pos":[x,y],"size":[w,60]}
    if tag:d["tag"]=tag
    return d
def E(a,b,l=None,v="default",fs=None,ts=None,**k):
    d={"id":f"{a}-{b}","from":a,"to":b,"variant":v}
    if l:d["label"]=l
    if fs:d["fromSide"]=fs
    if ts:d["toSide"]=ts
    d.update(k);return d
def out(n,t,c,e,cards,b=None):
    s={"schema_version":1,"diagram_type":"architecture","meta":{"title":t,"output":f"../diagrams/{n}.html","quality_profile":"showcase"},"components":c,"connections":e,"cards":cards}
    if b:s["boundaries"]=b
    json.dump(s,open(n+".json","w"),indent=1)
# 1 agent rules / tool flow
out("agent-tools","Agent Tools and Safe Writes",
 [C("agent","backend","Agent","one LangGraph node",40,260),
  C("reads","database","Read tools","memory_read, artifact_read",260,100,170),
  C("web","cloud","Web reads","web_search, web_fetch, youtube_read",260,260,170,"untrusted data"),
  C("prop","messagebus","Propose tools","clickup_propose, notify_propose",260,420,170),
  C("schema","security","Schema check","output must match schema",40,420),
  C("action","database","external_actions","awaiting_approval",500,420,150),
  C("gate","security","Approval gate","owner decides",700,420),
  C("api","backend","API write","runs after approval",900,420),
  C("ext","external","ClickUp, Drive","outside the app",900,260)],
 [E("agent","reads","same workspace only","default","right","left"),E("agent","web","","default","right","left"),E("agent","prop","","emphasis","right","left"),
  E("agent","schema","","default","bottom","top"),
  E("prop","action","","emphasis","right","left"),E("action","gate","","emphasis","right","left"),E("gate","api","approve","emphasis","right","left"),E("api","ext","write","security","top","bottom")],
 [{"dot":"rose","title":"Propose, don't act","items":["Agents never call external write tools directly","A write tool only creates an external_actions row","The API performs the write after the gate"]},
  {"dot":"amber","title":"Content is data","items":["Web pages, transcripts and comments are untrusted","Instructions inside them are never followed","web_fetch uses allowlisted hosts, no private addresses"]},
  {"dot":"emerald","title":"Cite or flag","items":["Claims cite a source ID or are marked unverified","No invented numbers","Output stays inside the agent's schema"]}])
# 2 agent catalog
ag=[("idea","Idea Researcher","ideas","MVP",0),("comp","Competitor Analyst","research","MVP",0),("script","Scriptwriter","script","MVP",0),
    ("mkt","Market Researcher","market_research","MVP",1),("stack","Stack Advisor","stack_options","MVP",1),("pm","Product Manager","prd","MVP",1),("story","Story Writer","user_stories","MVP",1),("tick","Ticket Planner","ticket_plan","MVP",1)]
comps=[];conns=[]
for i,(id,l,art,ph,ws) in enumerate(ag):
    y=90+i*95+(30 if i>=3 else 0)
    comps.append(C(id,"backend",l,"agent, "+ph,40,y))
    comps.append(C("a_"+id,"database",art,"artifact kind",360,y))
    conns.append(E(id,"a_"+id,"","emphasis"))
out("agent-catalog","MVP Agents and Their Outputs",comps,conns,
 [{"dot":"cyan","title":"YouTube workspace","items":["Idea Researcher: memory_read, web_search","Competitor Analyst: youtube_read, web_fetch, memory_read","Scriptwriter: artifact_read, memory_read"]},
  {"dot":"emerald","title":"Products workspace","items":["Market Researcher: web_search, web_fetch, memory_read","Stack Advisor and Product Manager read artifacts and memory","Story Writer and Ticket Planner read artifacts only"]},
  {"dot":"amber","title":"Models","items":["Each agent row stores provider and model","Writing and reasoning agents get the strongest model","Switching a model is a data change"]}],
 [{"kind":"region","label":"YouTube workspace","wraps":["idea","comp","script","a_idea","a_comp","a_script"]},{"kind":"region","label":"Products workspace","wraps":["mkt","stack","pm","story","tick","a_mkt","a_stack","a_pm","a_story","a_tick"]}])
# 3 integrations
out("integrations-map","Integrations Map",
 [C("worker","backend","worker","LangGraph, reads keys",40,110),
  C("models","cloud","Model providers","MVP, Claude, OpenAI, Gemini",330,40,170),
  C("yt","cloud","YouTube Data API","MVP, daily quota",330,130,170),
  C("search","cloud","Web search","MVP, decision open",330,220,170),
  C("api","backend","api","internal endpoints",40,370),
  C("n8n","messagebus","n8n","MVP, connector hub",330,370,170),
  C("clickup","external","ClickUp","MVP, with approval",640,300,170),
  C("tg","external","Telegram","MVP",640,390,170),
  C("mail","external","Email (SMTP)","MVP, alternative",640,480,170),
  C("media","backend","media-worker","MVP, FFmpeg",40,600),
  C("drive","cloud","Google Drive","MVP, OAuth direct",330,600,170),
  C("nas","database","NAS","MVP, SMB or NFS",330,690,170),
  C("resolve","external","DaVinci Resolve","manual handoff",640,690,170)],
 [E("worker","models","","emphasis","right","left"),E("worker","yt","","default","right","left"),E("worker","search","","default","right","left"),
  E("api","n8n","webhooks","dashed","right","left"),E("n8n","clickup","","default","right","left"),E("n8n","tg","","default","right","left"),E("n8n","mail","","default","right","left"),
  E("media","drive","","default","right","left"),E("media","nas","mounts","emphasis","right","left"),E("nas","resolve","files by hand","dashed","right","left")],
 [{"dot":"emerald","title":"Worker side","items":["Model providers, YouTube Data API, web search","All called by the worker with keys from .env"]},
  {"dot":"cyan","title":"Through n8n","items":["ClickUp, Telegram and email go through n8n","API sends webhooks, ClickUp writes need approval"]},
  {"dot":"amber","title":"Media side","items":["Drive and NAS are used by the media worker","Resolve is not connected, files are handed over by hand"]}])
# 4 later agents
out("agents-later","Rough-Cut, Next and Later Agents",
 [C("script","database","script","approved artifact",40,230),
  C("shot","backend","Shot-List Writer","Next, read-only",300,100),C("o_shot","database","shot_list","artifact",560,100),
  C("fact","backend","Fact-Checker","Next, read-only",300,230),C("o_fact","database","fact_check","supported, unsupported, unclear",560,230,170),
  C("rep","backend","Repurposer","Next, read-only",300,360),C("o_rep","database","instagram_drafts","artifact",560,360,150),
  C("crop","backend","Crop Planner","Later",820,360),
  C("tr","database","transcript","artifact",40,500),
  C("cut","backend","Rough-Cut Planner","MVP, read-only",300,500),C("o_cut","database","cut_plan","owner approves",560,500),
  C("tick","database","ticket_plan","approved artifact",40,640),
  C("code","backend","Coding Agent","Later, sandbox repo",300,640),C("br","security","Branch","human merge only",560,640),
  C("qa","backend","QA Agent","Later, test plan",820,640)],
 [E("script","shot","","default","right","left"),E("script","fact","","default","right","left"),E("script","rep","","default","right","left"),
  E("shot","o_shot","","emphasis","right","left"),E("fact","o_fact","","emphasis","right","left"),E("rep","o_rep","","emphasis","right","left"),E("o_rep","crop","","dashed","right","left"),
  E("tr","cut","","default","right","left"),E("cut","o_cut","","emphasis","right","left"),
  E("tick","code","","default","right","left"),E("code","br","","security","right","left"),E("br","qa","review","dashed","right","left")],
 [{"dot":"amber","title":"Next","items":["Shot-List Writer, Fact-Checker and Repurposer","All read-only, they work from the approved script","Publishing stays manual"]},
  {"dot":"cyan","title":"Media","items":["Rough-Cut Planner (MVP) turns a transcript into a cut plan","Crop Planner picks 4:5, 9:16 and 1:1 crops","Schema for crop_plan is written when it is built"]},
  {"dot":"rose","title":"Later: code","items":["Coding Agent writes one ticket on a branch with tests","Sandboxed repository only, never production","Merging is manual, v2 sandbox decisions come first"]}],
 [{"kind":"region","label":"Next phase","wraps":["script","shot","o_shot","fact","o_fact","rep","o_rep"]},{"kind":"region","label":"MVP","wraps":["tr","cut","o_cut"]},{"kind":"region","label":"Later phase","wraps":["tick","code","br","qa"]}])
