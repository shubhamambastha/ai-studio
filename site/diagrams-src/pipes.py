import json
X=[40,230,420,610]; Y=[110,250,390]
def C(id,t,label,sub,col,row,tag=None):
    d={"id":id,"type":t,"label":label,"sublabel":sub,"pos":[X[col],Y[row]],"size":[140,60]}
    if tag:d["tag"]=tag
    return d
def E(a,b,label=None,v="default",fs=None,ts=None):
    d={"id":f"{a}-{b}","from":a,"to":b,"variant":v}
    if label:d["label"]=label
    if fs:d["fromSide"]=fs
    if ts:d["toSide"]=ts
    return d
R=lambda a,b,l=None,v="default":E(a,b,l,v,"right","left")
Lf=lambda a,b,l=None,v="default":E(a,b,l,v,"left","right")
def D(a,b,l=None,v="default"):
    e=E(a,b,l,v,"bottom","top")
    if l: e["labelDy"]=24
    return e
def out(name,title,comps,conns,cards):
    json.dump({"schema_version":1,"diagram_type":"architecture","meta":{"title":title,"output":f"../diagrams/{name}.html","quality_profile":"showcase"},"components":comps,"connections":conns,"cards":cards},open(name+".json","w"),indent=1)
out("youtube-pipeline","YouTube Pipeline",
 [C("ctx","backend","load_context","brand memory",0,0),C("idea","backend","Idea Researcher","agent, 3 retries",1,0),C("g1","security","Gate 1","pick idea",2,0,"interrupt"),C("comp","backend","Competitor Analyst","agent",3,0),
  C("script","backend","Scriptwriter","agent",3,1),C("g2","security","Gate 2","approve script",2,1,"interrupt"),C("final","database","persist_final","approved script",1,1),C("notify","messagebus","notify","log and continue",0,1),
  C("cancel","external","Cancelled","owner cancels",2,2)],
 [R("ctx","idea"),R("idea","g1",None,"emphasis"),R("g1","comp","approve","emphasis"),D("comp","script"),Lf("script","g2",None,"emphasis"),Lf("g2","final","approve","emphasis"),Lf("final","notify"),D("g2","cancel","rework = 2","dashed")],
 [{"dot":"emerald","title":"Main path","items":["Context, ideas, competitors, script, persist, notify","Every node checks cancelRequested and the budget"]},
  {"dot":"amber","title":"Two gates","items":["Gate 1 picks the idea, gate 2 approves the script","Reject reruns the previous agent, up to two reworks","Then the owner approves latest or cancels"]},
  {"dot":"rose","title":"Failures","items":["Agent nodes retry up to 3 times","Unreadable competitor items are marked, not fatal","notify failure is logged, the run stays done"]}])
out("product-pipeline","Product Pipeline",
 [C("intake","backend","intake","brief",0,0),C("market","backend","Market Researcher","agent",1,0),C("stack","backend","Stack Advisor","agent",2,0),C("g1","security","Gate 1","choose stack",3,0),
  C("pm","backend","Product Manager","PRD",3,1),C("g2","security","Gate 2","approve PRD",2,1),C("stories","backend","Story Writer","agent",1,1),
  C("tickets","backend","Ticket Planner","plan checks",1,2),C("g3","security","Gate 3","approve tickets",2,2),C("clickup","external","ClickUp","draft tickets",3,2)],
 [R("intake","market"),R("market","stack"),R("stack","g1",None,"emphasis"),D("g1","pm","approve","emphasis"),Lf("pm","g2",None,"emphasis"),Lf("g2","stories","approve","emphasis"),D("stories","tickets"),R("tickets","g3",None,"emphasis"),R("g3","clickup","approve","emphasis")],
 [{"dot":"emerald","title":"Plan","items":["Brief, market, stack, PRD, stories, tickets","One artifact per agent"]},
  {"dot":"amber","title":"Three gates","items":["Choose stack, approve PRD, approve tickets","Gate 3 shows the plan check report","Two reworks per gate, then the owner decides"]},
  {"dot":"cyan","title":"Output","items":["Tickets are drafts until approved","The ClickUp write is a tracked external action"]}])
out("footage-pipeline","Footage Pipeline",
 [C("scan","cloud","validate_and_scan","quarantine bad files",0,0),C("ingest","cloud","ingest","checksums, proxies",1,0),C("probe","cloud","probe","media info",2,0),C("trans","backend","transcribe","optional, skippable",3,0),
  C("cut","backend","Cut Planner","agent",3,1),C("g1","security","Gate 1","approve cut",2,1),C("render","cloud","render","brand template",1,1),
  C("qc","cloud","qc","no retry",1,2),C("g2","security","Gate 2","approve preview",2,2),C("deliver","external","deliver","Drive folder",3,2)],
 [R("scan","ingest"),R("ingest","probe"),R("probe","trans"),D("trans","cut"),Lf("cut","g1",None,"emphasis"),Lf("g1","render","approve","emphasis"),D("render","qc"),R("qc","g2",None,"emphasis"),R("g2","deliver","approve","emphasis")],
 [{"dot":"cyan","title":"Media jobs","items":["scan, ingest, probe, render, qc run on the media worker","NAS pre-flight before each job","Timeout kills the job and cleans scratch"]},
  {"dot":"amber","title":"Gates","items":["Gate 1: cut plan with proxy preview","Gate 2: render with the QC report","Delivery may need approval by policy"]},
  {"dot":"rose","title":"Failures","items":["Bad files are quarantined, the run continues","Transcription can be skipped","QC failure goes to gate 2 with the report"]}])
