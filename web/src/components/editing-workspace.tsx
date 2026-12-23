"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowLeft, Pause, Play, SendHorizontal } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { GatePanel } from "@/components/gate-panel";
import { addVersion, applyProposal, clock, makeProposal, sceneAt, type Line, type Proposal, type SceneStatus, type Version } from "@/lib/editing";
import { DURATION } from "@/lib/mock-editing";
import { DemoNotice } from "@/components/demo-notice";
import { cn } from "@/lib/utils";

const statusTone: Record<SceneStatus, string> = {
  unchanged: "bg-muted text-muted-foreground",
  modified: "bg-accent text-accent-foreground",
  "pending review": "bg-primary/15 text-[#005A8A] dark:text-primary",
  approved: "bg-secondary text-secondary-foreground",
};
const lineActions = ["Remove", "Shorten", "Add zoom", "Add B-roll", "Highlight"] as const;
const examples = ["Make this section shorter", "Add B-roll showing a home server rack", "Make the captions cleaner"];

type Props = { title: string; transcript: Line[]; initialVersions: Version[] };

export function EditingWorkspace({ title, transcript, initialVersions }: Props) {
  const [versions, setVersions] = useState(initialVersions);
  const [viewId, setViewId] = useState(initialVersions[initialVersions.length - 1].id);
  const [selectedScene, setSelectedScene] = useState("s1");
  const [selectedLine, setSelectedLine] = useState<string | null>(null);
  const [time, setTime] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [proposal, setProposal] = useState<Proposal | null>(null);
  const [request, setRequest] = useState("");
  const [notice, setNotice] = useState("");

  const view = versions.find((v) => v.id === viewId) ?? versions[versions.length - 1];
  const latest = versions[versions.length - 1];
  const scenes = view.scenes;
  const here = sceneAt(scenes, time);
  const isPlaying = playing && time < DURATION;

  useEffect(() => {
    if (!isPlaying) return;
    const t = setInterval(() => setTime((x) => Math.min(x + 1, DURATION)), 1000);
    return () => clearInterval(t);
  }, [isPlaying]);

  const seek = (sec: number) => { setTime(sec); setSelectedScene(sceneAt(scenes, sec).id); };
  const propose = (text: string, sceneId: string) => { setProposal(makeProposal(text, scenes, sceneId)); setNotice(""); };
  const sceneLabel = (id: string) => `scene ${scenes.find((s) => s.id === id)?.n}`;

  function approve() {
    if (!proposal) return;
    const next = addVersion(versions, applyProposal(scenes, proposal), `${proposal.action}: ${proposal.request}`, "Just now");
    setVersions(next); setViewId(next[next.length - 1].id); setProposal(null); setRequest("");
    setNotice(`Saved as V${next.length}. The earlier versions are unchanged.`); // real app: the Editing Agent writes a new version and queues a preview render
  }
  function reject(note: string) {
    setProposal(null); setNotice(`Dismissed. Noted for the next try: “${note}”.`);
  }
  function restore(v: Version) {
    const next = addVersion(versions, v.scenes, `Restored from V${v.n}`, "Just now");
    setVersions(next); setViewId(next[next.length - 1].id); setNotice(`Restored V${v.n} as V${next.length}. Nothing was deleted.`);
  }

  const playingLine = [...transcript].reverse().find((l) => l.at <= time)?.id;

  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-4">
      <Link href="/workflows" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:underline"><ArrowLeft className="size-4" /> Workflows</Link>
      <DemoNotice>This cut is a sample. Changes here aren&apos;t saved, and it isn&apos;t one of your runs.</DemoNotice>
      <header className="flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-semibold">{title}</h1>
        <Badge className="bg-secondary text-secondary-foreground">Viewing V{view.n}</Badge>
        {view.id !== latest.id && <Badge className="bg-accent text-accent-foreground">Older version</Badge>}
        <span className="flex-1" />
        <p role="status" aria-live="polite" className="text-sm text-muted-foreground">{notice}</p>
      </header>

      <div className="grid items-start gap-4 xl:grid-cols-[1fr_380px]">
        <div className="flex flex-col gap-4">
          <Card>
            <CardContent className="flex flex-col gap-3">
              <div className="relative grid aspect-video place-items-center rounded-lg bg-[#03045E] text-white">
                <div className="text-center">
                  <div className="text-3xl font-semibold tabular-nums">{clock(time)}</div>
                  <div className="text-sm opacity-80">V{view.n} · Scene {here.n}: {here.summary}</div>
                </div>
              </div>
              <div className="flex items-center gap-3">
                <Button variant="outline" size="icon" aria-label={isPlaying ? "Pause" : "Play"} onClick={() => setPlaying(!isPlaying)}>
                  {isPlaying ? <Pause /> : <Play />}
                </Button>
                <input type="range" min={0} max={DURATION} value={time} aria-label="Seek" aria-valuetext={`${clock(time)} of ${clock(DURATION)}`}
                  onChange={(e) => seek(Number(e.target.value))} className="h-2 flex-1 accent-primary" />
                <span className="text-sm tabular-nums text-muted-foreground">{clock(time)} / {clock(DURATION)}</span>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle className="text-xl">Storyboard</CardTitle></CardHeader>
            <CardContent>
              <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-1 2xl:grid-cols-2">
                {scenes.map((s) => (
                  <li key={s.id}>
                    <button type="button" aria-pressed={selectedScene === s.id} onClick={() => { seek(s.start); setSelectedScene(s.id); }}
                      className={cn("flex h-full w-full flex-col gap-2 rounded-lg border p-3 text-left hover:bg-muted/50 focus-visible:outline-2 focus-visible:outline-ring",
                        selectedScene === s.id && "border-primary bg-muted/60", here.id === s.id && "ring-2 ring-primary/40")}>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold">Scene {s.n}</span>
                        <span className="text-xs tabular-nums text-muted-foreground">{clock(s.start)}–{clock(s.end)}</span>
                        <Badge className={cn("ml-auto", statusTone[s.status])}>{s.status}</Badge>
                      </div>
                      <p className="text-sm">{s.summary}</p>
                      {[["Decisions", s.decisions], ["Effects", s.effects], ["B-roll", s.broll]].map(([k, xs]) =>
                        (xs as string[]).length ? <p key={k as string} className="text-xs text-muted-foreground"><span className="font-medium">{k as string}:</span> {(xs as string[]).join("; ")}</p> : null)}
                    </button>
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
        </div>

        <div className="flex flex-col gap-4">
          <Card>
            <CardHeader><CardTitle className="text-xl">Transcript</CardTitle></CardHeader>
            <CardContent className="flex flex-col gap-3">
              <ul className="max-h-72 overflow-y-auto">
                {transcript.map((l) => (
                  <li key={l.id}>
                    <button type="button" aria-pressed={selectedLine === l.id} onClick={() => { setSelectedLine(l.id); seek(l.at); }}
                      className={cn("flex w-full gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring",
                        selectedLine === l.id && "bg-muted", playingLine === l.id && "font-medium")}>
                      <span className="shrink-0 tabular-nums text-muted-foreground">{clock(l.at)}</span><span>{l.text}</span>
                    </button>
                  </li>
                ))}
              </ul>
              {selectedLine ? (
                <div className="flex flex-wrap gap-1.5" role="group" aria-label="Ask the agent to change the selected line">
                  {lineActions.map((a) => (
                    <Button key={a} size="sm" variant="outline" disabled={!!proposal}
                      onClick={() => { const l = transcript.find((x) => x.id === selectedLine)!; propose(`${a} (${l.text})`, l.sceneId); }}>{a}</Button>
                  ))}
                </div>
              ) : <p className="text-sm text-muted-foreground">Select a line to ask the agent to change it.</p>}
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle className="text-xl">Assistant</CardTitle></CardHeader>
            <CardContent className="flex flex-col gap-3">
              {proposal ? (
                <GatePanel title="Proposed change" approveLabel="Apply changes" rejectLabel="Not this" onApprove={approve} onReject={reject}>
                  <div className="flex flex-col gap-2 rounded-lg bg-card p-3 text-sm">
                    <p className="text-muted-foreground">You asked: “{proposal.request}”</p>
                    <ul className="list-disc pl-5">{proposal.changes.map((c) => <li key={c}>{c}</li>)}</ul>
                    <p className="text-muted-foreground">Affects {proposal.affected.map(sceneLabel).join(" and ")}. Nothing changes until you apply it.</p>
                  </div>
                </GatePanel>
              ) : (
                <form onSubmit={(e) => { e.preventDefault(); if (request.trim()) propose(request, selectedScene); }} className="flex flex-col gap-2">
                  <label htmlFor="ask" className="text-sm font-medium">Ask for a change</label>
                  <Textarea id="ask" rows={3} value={request} onChange={(e) => setRequest(e.target.value)} placeholder={`For scene ${scenes.find((s) => s.id === selectedScene)?.n}, or say “scene 3”.`} />
                  <div className="flex flex-wrap gap-1.5">
                    {examples.map((x) => <Button key={x} type="button" size="sm" variant="ghost" onClick={() => setRequest(x)}>{x}</Button>)}
                  </div>
                  <Button type="submit" disabled={!request.trim()} className="self-start"><SendHorizontal /> Propose change</Button>
                </form>
              )}
            </CardContent>
          </Card>
        </div>
      </div>

      <Card>
        <CardHeader><CardTitle className="text-xl">Version history</CardTitle></CardHeader>
        <CardContent>
          <ol className="flex flex-col">
            {[...versions].reverse().map((v) => (
              <li key={v.id} className="flex flex-wrap items-center gap-3 border-t py-3 first:border-t-0 first:pt-0">
                <span className="font-semibold">V{v.n}</span>
                {v.id === latest.id && <Badge className="bg-secondary text-secondary-foreground">Latest</Badge>}
                {v.id === view.id && <Badge className="bg-accent text-accent-foreground">Viewing</Badge>}
                <span className="flex-1 text-sm">{v.summary}</span>
                <span className="text-sm text-muted-foreground">{v.createdAt} · {v.scenes.filter((s) => s.status === "modified").length} scenes changed</span>
                <Button size="sm" variant="outline" disabled={v.id === view.id} onClick={() => { setViewId(v.id); setNotice(`Viewing V${v.n}.`); }}>View</Button>
                {v.id !== latest.id && <Button size="sm" variant="outline" onClick={() => restore(v)}>Restore as new version</Button>}
              </li>
            ))}
          </ol>
        </CardContent>
      </Card>
    </div>
  );
}
