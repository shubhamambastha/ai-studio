import json
P={
"agents-later":{"Shot-List Writer":"Next: script to shots","Fact-Checker":"Next: checks claims","Repurposer":"Next: Instagram text","Crop Planner":"Later: 4:5, 9:16, 1:1","Rough-Cut Planner":"MVP: transcript to cut","Coding Agent":"Later: ticket to code","QA Agent":"Later: tests tickets","Branch":"you review and merge","script":"approved script","transcript":"from your footage","ticket_plan":"approved tickets","fact_check":"verdict per claim","instagram_drafts":"captions, hooks, CTA","shot_list":"shots to film"},
"agent-catalog":{"Idea Researcher":"finds video ideas","Competitor Analyst":"scans competitors","Scriptwriter":"writes the script","Market Researcher":"finds market gaps","Stack Advisor":"recommends a stack","Product Manager":"writes the PRD","Story Writer":"writes user stories","Ticket Planner":"plans the tickets","ideas":"video idea list","research":"competitor findings","script":"spoken script","market_research":"market review","stack_options":"stack choices","prd":"requirements doc","user_stories":"stories by epic","ticket_plan":"tickets, estimates"},
"artifact-kinds":{"ideas":"idea list, MVP","research":"competitor scan, MVP","script":"spoken script, MVP","shot_list":"shots to film, Next","brief":"product intake, MVP","market_research":"market review, MVP","stack_options":"stack choices, MVP","prd":"requirements, MVP","ticket_batch":"tickets, MVP","user_stories":"stories, MVP","cut_plan":"edit plan, MVP","instagram_drafts":"captions, Next","fact_check":"claim verdicts, Next"},
"testing-levels":{"unit tests":"pure logic, budget guard, schemas","migration tests":"apply in order, grants match","integration + worker scenarios":"real API and DB, graphs with a fake model","regression, media, UI end to end":"fixed inputs, FFmpeg fixtures, Playwright","infrastructure tests":"mounts, retention, backup restore","agent evaluation":"scored examples before a model switch"},
"integrations-map":{"worker":"runs agents, holds keys","Web search":"MVP, provider search first","YouTube Data API":"MVP, competitor reads","api":"sends webhooks","ClickUp":"MVP, tickets after approval","Telegram":"MVP, approval alerts","media-worker":"MVP, renders video"},
"adr-stack":{"Google Gemini":"Gemini models","Anthropic":"Claude models"},
"checklists-flow":{"Accounts, keys":"API keys, Telegram, ClickUp","Hardware, network":"VM, NAS, Tailscale","Decisions":"scope, channels, accounts","Content":"fill the brand profile","Security, records":"secrets, git, notes","Database, services":"migrated, ports closed","Safety":"approvals, budgets on","Behaviour":"pipelines run end to end","Recovery":"backup restored once","Documents":"docs match the system"},
"drive-flow":{"intake":"copy files to NAS"},
"footage-pipeline":{"qc":"checks, no retry","Cut Planner":"plans the cut","probe":"reads file details","transcribe":"speech to text, optional"},
"product-pipeline":{"intake":"writes the brief","Market Researcher":"finds market gaps","Stack Advisor":"recommends a stack","Product Manager":"writes the PRD","Story Writer":"writes user stories","Ticket Planner":"tickets, plan checks","ClickUp":"creates the tickets"},
"youtube-pipeline":{"load_context":"loads brand memory","Idea Researcher":"finds video ideas","Competitor Analyst":"scans competitors","Scriptwriter":"writes the script","persist_final":"saves final script"},
"ui-navigation":{"Agents":"all agents","Pipelines":"start a run"},
"ui-structure":{"Agents":"list and editor","Pipelines":"start a run"},
"video-editing-data":{"runs":"existing: workflow runs","approvals":"existing: decisions","assets":"existing: files"},
}
for n,m in P.items():
    d=json.load(open(n+'.json'))
    items=d.get('components') or d.get('states') or d.get('nodes') or []
    hit=set()
    for c in items:
        if c['label'] in m: c['sublabel']=m[c['label']]; hit.add(c['label'])
    miss=set(m)-hit
    if miss: print(n,'unmatched',miss)
    json.dump(d,open(n+'.json','w'),indent=1)
# roadmap rewrite
d=json.load(open('roadmap.json'))
txt={"mvp1":("YouTube and product pipelines","ideas to script, PRD to ClickUp tickets"),"mvp2":("Video: footage to final render","NAS, Drive, edit by chat, QC"),
 "mvp3":("Alerts and tickets","Telegram notices, ClickUp via n8n"),"mvp4":("Memory, audit, backups","brand memory, audit log, backups, MFA"),
 "nx1":("Shot list and fact check","plan shots, verify script claims"),"nx2":("Instagram drafts","captions and hooks, you publish"),"nx3":("Learning and testing","feedback memory, agent tests"),
 "lt1":("Coding and QA agents","build tickets on a branch, you merge"),"lt2":("Crop variants","4:5, 9:16 and 1:1 versions"),"v21":("Agent skill engine","install skills from GitHub, run in sandbox")}
for c in d['components']:
    if c['id'] in txt: c['label'],c['sublabel']=txt[c['id']]
    c['size']=[250,60]
    i=['mvp1','mvp2','mvp3','mvp4','nx1','nx2','nx3','lt1','lt2','v21']
    idx=int(c['id'][-1])-1
    c['pos'][0]=40+idx*270
for b in d['boundaries']:
    b['label']={"MVP":"MVP: build now","Next":"Next: after the MVP works","Later":"Later: phase 2","V2":"V2: agent skills"}[b['label']]
d['cards']=[
 {"dot":"emerald","title":"MVP: build now","items":["Parts 1 to 9 of the build guide, in order","Pipelines, video editing, alerts, memory and backups","Everything outside the app needs your approval"]},
 {"dot":"amber","title":"Next: after the MVP works","items":["Shot list: turns the script into shots to film","Fact check: verifies the script's claims against sources","Instagram drafts and feedback memory, you publish by hand"]},
 {"dot":"rose","title":"Later and V2","items":["Coding and QA agents work in a sandbox, you merge","Crop variants for Instagram","V2 skill engine needs the sandbox host first"]}]
json.dump(d,open('roadmap.json','w'),indent=1)
