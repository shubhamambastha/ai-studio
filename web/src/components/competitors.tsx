"use client";

import { useState } from "react";
import { Loader2, Plus, Search, Trash2, Users } from "lucide-react";
import { Empty, Meter } from "@/components/accents";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { LoadError, Loading } from "@/components/load-state";
import { StartRunButton } from "@/components/start-run";
import { api, describe } from "@/lib/api";
import {
  count, IDEAS_PIPELINE, isReference, isShort, length, MAX_PICKS, useChannelVideos, useCompetitors,
  type ChannelMatch, type Competitor, type Video,
} from "@/lib/competitors";
import { usePipelines } from "@/lib/pipelines";
import { useWorkspaces } from "@/lib/workspaces";

// One box for a name, an @handle or a link. A name shows the channels that match, to pick from.
function AddChannel({ workspaceId, quiet, onAdded }: { workspaceId: string; quiet: boolean; onAdded: (c: Competitor) => void }) {
  const [text, setText] = useState("");
  const [matches, setMatches] = useState<ChannelMatch[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState("");

  async function work(fn: () => Promise<void>) {
    setBusy(true); setFailure("");
    try { await fn(); } catch (e) { setFailure(describe(e)); } finally { setBusy(false); }
  }
  const add = (channel: string) => work(async () => {
    const c = await api<Competitor>("/competitors", { method: "POST", body: { workspaceId, channel } });
    setText(""); setMatches(null);
    onAdded(c);
  });
  function submit(e: React.FormEvent) {
    e.preventDefault();
    const q = text.trim();
    if (!q) return setFailure("Type a channel name, an @handle or a link.");
    if (isReference(q)) return void add(q);
    void work(async () => setMatches(await api<ChannelMatch[]>(`/competitors/search?q=${encodeURIComponent(q)}`)));
  }

  return (
    <div className="flex flex-col gap-4">
      <form onSubmit={submit} noValidate className="flex flex-col gap-2">
        <label htmlFor="channel" className="text-body font-semibold">Add a channel</label>
        <div className="flex gap-2">
          <Input id="channel" value={text} placeholder="Name, @handle or link" aria-invalid={!!failure} aria-describedby={failure ? "channel-e" : undefined}
            onChange={(e) => { setText(e.target.value); setMatches(null); setFailure(""); }} />
          <Button type="submit" variant={quiet ? "outline" : "default"} disabled={busy}>{busy ? <Loader2 className="animate-spin" /> : isReference(text) ? <Plus /> : <Search />}{isReference(text) ? "Add" : "Search"}</Button>
        </div>
        {failure && <p id="channel-e" role="alert" className="text-body text-destructive">{failure}</p>}
      </form>
      {matches && (matches.length ? (
        <ul aria-label="Matching channels" className="flex flex-col gap-2 rounded-lg bg-muted/60 p-4">
          {matches.map((m) => (
            <li key={m.id} className="flex items-center gap-2">
              <span className="min-w-0 flex-1 text-body"><span className="block font-semibold">{m.title}</span><span className="line-clamp-1 text-muted-foreground">{m.description}</span></span>
              <Button size="sm" variant="outline" disabled={busy} aria-label={`Add ${m.title}`} onClick={() => void add(m.id)}><Plus /> Add</Button>
            </li>
          ))}
        </ul>
      ) : <p role="status" className="text-body text-muted-foreground">No channel matches that name. Try its @handle or link.</p>)}
    </div>
  );
}

type Show = "videos" | "shorts" | "all";

function Videos({ c, workspaceId, picks, toggle }: { c: Competitor; workspaceId: string; picks: Video[]; toggle: (v: Video) => void }) {
  const { data, error, reload } = useChannelVideos(c.id, workspaceId);
  const [show, setShow] = useState<Show>("videos");
  if (error) return <LoadError what="videos" error={error} reload={reload} />;
  if (!data) return <Loading what="videos" className="h-96" />;
  const shown = data.videos.filter((v) => show === "all" || isShort(v) === (show === "shorts"));
  const most = Math.max(1, ...shown.map((v) => v.viewCount ?? 0));
  return (
    <section aria-labelledby="videos-h" className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <h2 id="videos-h" className="text-headline"><a href={data.channel.url} target="_blank" rel="noopener noreferrer" className="tap inline-block hover:underline">{data.channel.title}</a></h2>
        <span className="text-body text-muted-foreground">{count(data.channel.subscriberCount)} subscribers</span>
        <select aria-label="Show" className="ml-auto h-11 rounded-lg border border-input bg-card px-2 text-body" value={show} onChange={(e) => setShow(e.target.value as Show)}>
          <option value="videos">Over 3 minutes</option><option value="shorts">3 minutes or less</option><option value="all">Every length</option>
        </select>
        <p className="basis-full text-body text-muted-foreground">From the latest {data.videos.length} uploads on YouTube, most viewed first.</p>
      </div>
      {shown.length ? (
        <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {shown.map((v) => {
            const picked = picks.some((p) => p.id === v.id);
            return (
              <li key={v.id}>
                <label className={`flex h-full flex-col gap-2 rounded-xl border bg-card p-4 has-focus-visible:outline-2 has-focus-visible:outline-ring ${picked ? "border-primary" : "hover:bg-muted/50"} ${!picked && picks.length >= MAX_PICKS ? "opacity-60" : "cursor-pointer"}`}>
                  {/* eslint-disable-next-line @next/next/no-img-element -- YouTube's own small thumbnail, nothing to optimise */}
                  <img src={`https://i.ytimg.com/vi/${v.id}/mqdefault.jpg`} alt="" loading="lazy" className="aspect-video w-full rounded-lg bg-muted object-cover" />
                  <span className="flex gap-2">
                    <input type="checkbox" checked={picked} disabled={!picked && picks.length >= MAX_PICKS} onChange={() => toggle(v)} className="mt-1 size-4 shrink-0" />
                    <span className="line-clamp-2 font-semibold">{v.title}</span>
                  </span>
                  <div className="mt-auto"><Meter share={(v.viewCount ?? 0) / most} /></div>
                  <span className="text-body text-muted-foreground">{count(v.viewCount)} views · {length(v.durationSeconds)} · {new Date(v.publishedAt).toLocaleDateString()}</span>
                </label>
              </li>
            );
          })}
        </ul>
      ) : <p className="text-muted-foreground">No uploads of this length.</p>}
    </section>
  );
}

// Saved channels on the left, the open channel's videos on the right. Picks are kept while you move between channels.
export function Competitors() {
  const workspaces = useWorkspaces();
  const workspaceId = workspaces.data?.find((w) => w.kind === "youtube")?.id;
  const list = useCompetitors(workspaceId);
  const pipeline = usePipelines().data?.find((p) => p.name === IDEAS_PIPELINE);
  const [openId, setOpenId] = useState<string>();
  const [picks, setPicks] = useState<Video[]>([]);
  const [removing, setRemoving] = useState<Competitor | null>(null);
  const [failure, setFailure] = useState("");

  const failed = workspaces.error ? workspaces : list.error ? list : null;
  if (failed) return <LoadError what="channels" error={failed.error!} reload={failed.reload} />;
  if (!list.data || !workspaceId) return <Loading what="channels" className="h-64" />;
  const channels = list.data;
  const open = channels.find((c) => c.id === openId) ?? channels[0];
  const toggle = (v: Video) => setPicks((p) => (p.some((x) => x.id === v.id) ? p.filter((x) => x.id !== v.id) : [...p, v].slice(0, MAX_PICKS)));

  async function remove(c: Competitor) {
    setFailure("");
    try { await api(`/competitors/${c.id}?workspaceId=${workspaceId}`, { method: "DELETE" }); list.reload(); } catch (e) { setFailure(describe(e)); }
  }

  return (
    <div className="grid items-start gap-6 lg:grid-cols-[20rem_minmax(0,1fr)]">
      <Card glow="red">
        <CardHeader><CardTitle>Channels</CardTitle></CardHeader>
        <CardContent className="flex flex-col gap-4">
          <AddChannel workspaceId={workspaceId} quiet={channels.length > 0} onAdded={(c) => { setOpenId(c.id); list.reload(); }} />
          {failure && <p role="alert" className="text-body text-destructive">{failure}</p>}
          {channels.length > 0 && (
            <ul aria-label="Saved channels" className="flex flex-col gap-2">
              {channels.map((c) => (
                <li key={c.id} className="flex items-center gap-2">
                  <button type="button" aria-current={c.id === open?.id} onClick={() => setOpenId(c.id)}
                    className="min-h-11 min-w-0 flex-1 rounded-lg px-4 py-2 text-left hover:bg-muted/60 focus-visible:outline-2 focus-visible:outline-ring aria-[current=true]:bg-muted">
                    <span className="block truncate font-semibold">{c.title}</span>
                    {c.handle && <span className="block truncate text-body text-muted-foreground">{c.handle}</span>}
                  </button>
                  <Button size="icon" variant="ghost" aria-label={`Remove ${c.title}`} onClick={() => setRemoving(c)}><Trash2 /></Button>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <div className="flex min-w-0 flex-col gap-4">
        {open ? <Videos key={open.id} c={open} workspaceId={workspaceId} picks={picks} toggle={toggle} /> : (
          <Empty icon={Users} hue="red"><p>Add a channel to see its top videos here.</p>
          </Empty>
        )}
        {picks.length > 0 && (
          <div role="region" aria-label="Picked videos" className="sticky bottom-20 flex flex-wrap items-center gap-4 rounded-xl border bg-card p-4 shadow-lg lg:bottom-4">
            <span className="font-semibold">{picks.length} of {MAX_PICKS} picked</span>
            <span className="min-w-0 flex-1 truncate text-body text-muted-foreground">{picks.map((p) => p.title).join(" · ")}</span>
            <Button variant="ghost" onClick={() => setPicks([])}>Clear</Button>
            {pipeline ? <StartRunButton p={pipeline} label="Get ideas" initial={{ videos: picks.map((p) => p.url).join("\n") }} />
              : <span className="text-body text-muted-foreground">The ideas pipeline is missing. Run the seed.</span>}
          </div>
        )}
      </div>

      <AlertDialog open={!!removing} onOpenChange={(o) => { if (!o) setRemoving(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove {removing?.title}?</AlertDialogTitle>
            <AlertDialogDescription>It leaves your list. Ideas and scripts you already made are kept, and you can add the channel again.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep it</AlertDialogCancel>
            <AlertDialogAction onClick={() => { const c = removing!; setRemoving(null); void remove(c); }}>Remove</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
