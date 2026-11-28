import json
exec(open('more.py').read().split('# 1 roadmap')[0])
X=[40,230,420,610]; Y=[110,250,390]
def G(id,t,l,s,c,r,w=140): return C(id,t,l,s,X[c],Y[r],w)
# D1 flow
out("video-editing-flow","AI-First Editing Flow",
 [G("s1","external","1 Footage","upload or select",0,0),G("s2","cloud","2 Analyse","footage, audio, speech",1,0),G("s3","cloud","3 Transcribe","speech + scenes",2,0),G("s4","backend","4 Initial plan","Editing Agent, V1",3,0),
  G("s5","cloud","5 Preview V1","Video Worker",3,1),G("s6","frontend","6 Review","storyboard, transcript",2,1),G("s7","frontend","7 Request change","assistant or selection",1,1),G("s8","backend","8 Propose ops","agent, then confirm",0,1),
  G("s9","cloud","9 Preview V2","revised render",0,2),G("s10","frontend","10 Compare","versions side by side",1,2),G("s11","security","11 Approve","explicit, final",2,2),G("s12","external","12 Final render","NAS or Drive",3,2)],
 [E("s1","s2",None,"emphasis"),E("s2","s3"),E("s3","s4",None,"emphasis"),E("s4","s5",None,"emphasis","bottom","top"),E("s5","s6","","default","left","right"),E("s6","s7",None,"default","left","right"),E("s7","s8",None,"emphasis","left","right"),
  E("s8","s9",None,"emphasis","bottom","top"),E("s9","s10"),E("s10","s11",None,"emphasis"),E("s11","s12",None,"emphasis"),E("s10","s7",None,"dashed","top","bottom")],
 [{"dot":"emerald","title":"Steps 1 to 5","items":["Footage is analysed and transcribed","The agent writes the first structured plan","The worker renders preview V1"]},
  {"dot":"amber","title":"Steps 6 to 10","items":["Review, ask for changes, confirm","Each change makes a new version","Compare versions, ask again"]},
  {"dot":"rose","title":"Steps 11 and 12","items":["Final render needs explicit approval","Output goes to NAS or Google Drive"]}])
# D2 architecture
out("video-editing-architecture","Editing Architecture",
 [C("ui","frontend","Video Workspace","preview, storyboard",40,110,150),C("api","backend","API","single writer",270,110),C("redis","messagebus","Redis + BullMQ","media queue",500,110),
  C("vw","backend","Video Worker","executes approved plans",730,110,170),C("nas","database","NAS","footage, previews, renders",960,110,170),
  C("pg","database","PostgreSQL","projects, plans, versions",40,250,170),C("lg","backend","Editing Agent","LangGraph worker",500,250),
  C("tools","cloud","Render engines","FFmpeg, HyperFrames, Remotion",730,250,200),C("drive","external","Google Drive","optional delivery",960,250,170)],
 [E("ui","api",None,"emphasis"),E("api","redis","jobs","emphasis" and "default"),E("redis","vw","media jobs","emphasis"),E("vw","nas","read, write","emphasis"),E("api","pg",None,"default","bottom","top"),E("redis","lg","agent jobs","default","bottom","top",labelDy=24),E("vw","tools",None,"default","bottom","top"),E("nas","drive","after approval","security","bottom","top",labelDy=24)],
 [{"dot":"emerald","title":"Reuses","items":["Same API, queue, worker, NAS and Drive as the pipeline","Video Worker is the existing media-worker"]},
  {"dot":"rose","title":"Hard rules","items":["The agent only proposes structured operations","No rendering in the API or the LangGraph process","Original footage is never written"]},
  {"dot":"cyan","title":"Engines","items":["FFmpeg for cuts, captions, loudness","HyperFrames for motion graphics","Remotion only if a template needs it"]}])
# D3 data model
out("video-editing-data","Editing Data Model",
 [G("proj","frontend","video_projects","one per video",0,0,150),G("scene","frontend","video_scenes","timecodes, thumbnail",1,0,150),G("seg","frontend","transcript_segments","text + source time",2,0,150),G("req","frontend","edit_requests","who asked what",3,0,150),
  G("plan","frontend","edit_plans","current version",0,1,150),G("ver","frontend","edit_plan_versions","parent, immutable",1,1,150),G("ops","frontend","edit_plan_operations","typed, ordered",2,1,150),G("rev","frontend","video_reviews","scene status",3,1,150),
  G("run","database","runs","existing",0,2,150),G("rend","frontend","video_renders","preview or final",1,2,150),G("appr","database","approvals","existing",2,2,150),
  C("asset","database","assets","existing, output files",230,530,150)],
 [E("proj","scene"),E("scene","seg"),E("proj","plan",None,"default","bottom","top"),E("plan","ver"),E("ver","ops"),E("req","ops","caused by","dashed","bottom","right",labelDy=24) if False else E("req","ops",None,"dashed","bottom","right"),
  E("plan","run",None,"dashed","bottom","top"),E("ver","rend",None,"emphasis","bottom","top"),E("appr","rend",None,"security","left","right"),E("rend","asset",None,"default","bottom","top")],
 [{"dot":"cyan","title":"New (blue)","items":["video_projects, scenes, transcript_segments","edit_requests, plans, versions, operations","video_reviews and video_renders"]},
  {"dot":"emerald","title":"Reused (database)","items":["runs, approvals and assets already exist","No new approval or file tables"]},
  {"dot":"amber","title":"Rules","items":["Versions are immutable, restore makes a new version","Every operation links to the request that caused it"]}])
# D4 sequence
json.dump({"schema_version":1,"diagram_type":"sequence","meta":{"title":"Edit Request to Preview","output":"../diagrams/video-editing-sequence.html","viewBox":[820,880],"quality_profile":"showcase"},
 "participants":[{"id":"user","type":"external","label":"Owner","sublabel":"browser"},{"id":"ui","type":"frontend","label":"Workspace","sublabel":"UI"},{"id":"api","type":"backend","label":"API","sublabel":"writer"},{"id":"agent","type":"backend","label":"Agent","sublabel":"LangGraph"},{"id":"redis","type":"messagebus","label":"Redis","sublabel":"BullMQ"},{"id":"vw","type":"backend","label":"Worker","sublabel":"video"},{"id":"nas","type":"database","label":"NAS","sublabel":"media"}],
 "segments":[{"from":150,"to":380,"label":"Propose"},{"from":396,"to":520,"label":"Confirm"},{"from":536,"to":790,"label":"Render"}],
 "messages":[{"from":"user","to":"ui","y":190,"label":"select scene, ask","variant":"emphasis"},{"from":"ui","to":"api","y":232,"label":"POST edit request","variant":"emphasis"},{"from":"api","to":"agent","y":274,"label":"interpret request","variant":"default"},
  {"from":"agent","to":"api","y":316,"label":"structured operations","variant":"emphasis"},{"from":"api","to":"ui","y":358,"label":"proposal and impact","variant":"return"},
  {"from":"user","to":"ui","y":430,"label":"confirm","variant":"emphasis"},{"from":"ui","to":"api","y":472,"label":"new version, not applied yet","variant":"default"},
  {"from":"api","to":"redis","y":560,"label":"enqueue render","variant":"emphasis"},{"from":"redis","to":"vw","y":602,"label":"deliver job","variant":"emphasis"},{"from":"vw","to":"nas","y":644,"label":"read source, write preview","variant":"default"},{"from":"vw","to":"api","y":686,"label":"status and result","variant":"return"},{"from":"api","to":"ui","y":728,"label":"preview ready event","variant":"return"}],
 "cards":[{"dot":"cyan","title":"Propose","items":["The agent returns operations, never edits media","The owner sees the affected scenes first"]},{"dot":"amber","title":"Confirm","items":["Nothing runs before confirmation","A new version is created, the old one stays"]},{"dot":"emerald","title":"Render","items":["The Video Worker renders from the queue","The UI stays responsive and gets events"]}]},open("video-editing-sequence.json","w"),indent=1)
# D5 lifecycle
json.dump({"schema_version":1,"diagram_type":"lifecycle","meta":{"title":"Edit Version Lifecycle","output":"../diagrams/video-editing-lifecycle.html","viewBox":[980,660],"quality_profile":"showcase"},
 "lanes":[{"id":"main","label":"Version path"},{"id":"exits","label":"Exits"}],
 "states":[{"id":"proposed","type":"start","label":"proposed","sublabel":"operations drafted","lane":"main","col":0,"step":"01","tag":"agent"},
  {"id":"confirmed","type":"active","label":"confirmed","sublabel":"owner said yes","lane":"main","col":1,"step":"02","tag":"gate"},
  {"id":"rendering","type":"active","label":"rendering","sublabel":"Video Worker","lane":"main","col":2,"step":"03","tag":"job"},
  {"id":"preview","type":"waiting","label":"preview_ready","sublabel":"review and compare","lane":"main","col":3,"step":"04","tag":"review"},
  {"id":"approved","type":"success","label":"approved","sublabel":"final render allowed","lane":"main","col":4,"step":"05","tag":"final"},
  {"id":"failed","type":"failure","label":"failed","sublabel":"render error","lane":"exits","col":0,"tag":"retry"},
  {"id":"cancelled","type":"failure","label":"cancelled","sublabel":"owner or system","lane":"exits","col":1,"tag":"terminal"}],
 "transitions":[{"id":"t1","from":"proposed","to":"confirmed","variant":"emphasis"},{"id":"t2","from":"confirmed","to":"rendering","variant":"emphasis"},{"id":"t3","from":"rendering","to":"preview","variant":"emphasis"},{"id":"t4","from":"preview","to":"approved","variant":"emphasis"},
  {"id":"t5","from":"rendering","to":"failed","variant":"security","fromSide":"bottom","toSide":"top","route":"straight"},{"id":"t6","from":"preview","to":"cancelled","variant":"security","fromSide":"bottom","toSide":"top","route":"straight"}],
 "cards":[{"dot":"emerald","title":"Path","items":["proposed, confirmed, rendering, preview_ready, approved","Approval allows the final render only"]},{"dot":"rose","title":"Exits","items":["A failed render can be retried","Cancelled versions are kept, not deleted"]},{"dot":"amber","title":"History","items":["A new request creates a new version","Restore copies an old version forward"]}]},open("video-editing-lifecycle.json","w"),indent=1)
# D6 milestones
out("video-editing-milestones","Editing Milestones",
 [C("p9","cloud","Part 9","video render worker",40,110),C("p5","frontend","Part 5","UI",230,110),C("p4","backend","Part 4","LangGraph worker",420,110),C("p7","database","Part 7","NAS storage",610,110),C("p8","external","Part 8","Google Drive",800,110),
  C("A","frontend","A Foundation","preview, storyboard, transcript",135,300,170),C("B","backend","B Conversational","assistant, operations",345,300,170),C("C","security","C Versioning","history, compare, restore",555,300,170),C("D","external","D Production","jobs, retry, delivery",765,300,170)],
 [E("p9","A",None,"default","bottom","top"),E("p5","A",None,"default","bottom","top"),E("p4","B",None,"default","bottom","top"),E("p7","D",None,"default","bottom","top"),E("p8","D",None,"default","bottom","top"),E("A","B",None,"emphasis"),E("B","C",None,"emphasis"),E("C","D",None,"emphasis")],
 [{"dot":"emerald","title":"Needs first","items":["A needs the UI and a first render","B needs the agent runtime and A","C needs B and preview rendering"]},
  {"dot":"amber","title":"Then","items":["D needs NAS and Drive delivery","D closes with final approval"]},
  {"dot":"cyan","title":"Order","items":["A, B, C, D, never in parallel on the same files"]}])
