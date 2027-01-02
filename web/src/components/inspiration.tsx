"use client";

import { useState } from "react";
import { Heart, Loader2, Plus, RefreshCw, Search, Trash2, Users } from "lucide-react";
import { Empty, Meter } from "@/components/accents";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { LoadError, Loading } from "@/components/load-state";
import { StartRunButton } from "@/components/start-run";
import { api, describe } from "@/lib/api";
import {
  BOOMING, count, IDEAS_PIPELINE, isReference, isShort, isVideoLink, length, MAX_PICKS, runNotes, times, useChannelVideos, useCompetitors, useLikedVideos,
  type ChannelMatch, type Competitor, type LikedVideo, type Video,
} from "@/lib/inspiration";
import { usePipelines } from "@/lib/pipelines";
import { useWorkspaces } from "@/lib/workspaces";

// One box for a video link, or a channel's name, @handle or link. A name shows the channels that match, to pick from.
function AddBox({ workspaceId, quiet, onChannel, onVideo }: { workspaceId: string; quiet: boolean; onChannel: (c: Competitor) => void; onVideo: () => void }) {
  const [text, setText] = useState("");
  const [matches, setMatches] = useState<ChannelMatch[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState("");
  const direct = isVideoLink(text) || isReference(text);

  async function work(fn: () => Promise<void>) {
    setBusy(true); setFailure("");
    try { await fn(); } catch (e) { setFailure(describe(e)); } finally { setBusy(false); }
  }
  const add = (channel: string) => work(async () => {
    const c = await api<Competitor>("/competitors", { method: "POST", body: { workspaceId, channel } });
    setText(""); setMatches(null);
    onChannel(c);
  });
  function submit(e: React.FormEvent) {
    e.preventDefault();
    const q = text.trim();
    if (!q) return setFailure("Paste a video link, or a channel's name, @handle or link.");
    if (isVideoLink(q)) return void work(async () => { await api("/liked-videos", { method: "POST", body: { workspaceId, video: q } }); setText(""); onVideo(); });
    if (isReference(q)) return void add(q);
    void work(async () => setMatches(await api<ChannelMatch[]>(`/competitors/search?q=${encodeURIComponent(q)}`)));
  }

  return (
    <div className="flex flex-col gap-4">
      <form onSubmit={submit} noValidate className="flex flex-col gap-2">
        <label htmlFor="add" className="text-body font-semibold">Add a channel or video</label>
        <div className="flex gap-2">
          <Input id="add" value={text} placeholder="Video link, or a channel's name, @handle or link" aria-invalid={!!failure} aria-describedby={failure ? "add-e" : undefined}
            onChange={(e) => { setText(e.target.value); setMatches(null); setFailure(""); }} />
          <Button type="submit" variant={quiet ? "outline" : "default"} disabled={busy}>{busy ? <Loader2 className="animate-spin" /> : direct ? <Plus /> : <Search />}{direct ? "Add" : "Search"}</Button>
        </div>
        {failure && <p id="add-e" role="alert" className="text-body text-destructive">{failure}</p>}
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

/** The studio's own scores need saying so, next to YouTube's numbers (docs/integrations.md). */
const ScoreNote = ({ scores, newest }: { scores: boolean; newest?: boolean }) => (
  <p className="basis-full text-body text-muted-foreground">
    {newest ? "Newest first. " : scores ? "Biggest boom first. " : "Most viewed first. "}
    {scores ? "The boom score, views per subscriber and engagement are this studio's own estimates, not YouTube's. The score compares a video with its channel's usual views."
      : "Boom scores are off, because YouTube has to approve them first. The steps are in docs/integrations.md."}
  </p>
);

type Picking = { picks: Video[]; toggle: (v: Video) => void };

// One video with its numbers. The picture, title and numbers are the checkbox's label. `children` sit below it, for other controls.
function VideoCard({ v, share, from, picks, toggle, children }: Picking & { v: Video; share: number; from?: string; children: React.ReactNode }) {
  const picked = picks.some((p) => p.id === v.id);
  const full = !picked && picks.length >= MAX_PICKS;
  const estimates = [v.viewsPerSubscriber !== undefined && `${times(v.viewsPerSubscriber)} views per subscriber`, v.engagementRate !== undefined && `${(v.engagementRate * 100).toFixed(1)}% engagement`].filter(Boolean);
  return (
    <li className={`flex flex-col gap-4 rounded-xl border bg-card p-4 ${picked ? "border-primary" : ""}`}>
      <label className={`flex flex-1 flex-col gap-2 rounded-lg has-focus-visible:outline-2 has-focus-visible:outline-ring ${full ? "opacity-60" : "cursor-pointer"}`}>
        {/* eslint-disable-next-line @next/next/no-img-element -- YouTube's own small thumbnail, nothing to optimise */}
        <img src={`https://i.ytimg.com/vi/${v.id}/mqdefault.jpg`} alt="" loading="lazy" className="aspect-video w-full rounded-lg bg-muted object-cover" />
        <span className="flex gap-2">
          <input type="checkbox" checked={picked} disabled={full} onChange={() => toggle(v)} className="mt-1 size-4 shrink-0" />
          <span className="line-clamp-2 font-semibold">{v.title}</span>
        </span>
        {from && <span className="text-body text-muted-foreground">{from}</span>}
        <span className="mt-auto flex flex-wrap items-center gap-2 text-body">
          {v.boomScore !== undefined && <span className="font-semibold tabular-nums">{times(v.boomScore)}× its channel&apos;s usual views</span>}
          {v.boomScore !== undefined && v.boomScore >= BOOMING && <Badge className="bg-success-soft text-success">Booming</Badge>}
          {v.stillGrowing && <Badge variant="outline">Still growing</Badge>}
        </span>
        <Meter share={share} />
        <span className="text-body text-muted-foreground">{[`${count(v.viewCount)} views`, length(v.durationSeconds), new Date(v.publishedAt).toLocaleDateString()].filter(Boolean).join(" · ")}</span>
        {estimates.length > 0 && <span className="text-body text-muted-foreground">{estimates.join(" · ")}</span>}
      </label>
      {children}
    </li>
  );
}

const grid = "grid gap-4 sm:grid-cols-2 xl:grid-cols-3";
/** How long each bar is: by boom score when there are any, otherwise by views. */
function shares(videos: Video[]) {
  const by = videos.some((v) => v.boomScore !== undefined) ? "boomScore" : "viewCount";
  const most = Math.max(...videos.map((v) => v[by] ?? 0)) || 1;
  return (v: Video) => (v[by] ?? 0) / most;
}

type Show = "videos" | "shorts" | "all";

function ChannelVideos({ list, picks, toggle, addPicks, liked, like }: Picking & {
  list: ReturnType<typeof useChannelVideos>; addPicks: (v: Video[]) => void; liked: LikedVideo[]; like: (v: Video) => void;
}) {
  const { data, error, reload } = list;
  const [show, setShow] = useState<Show>("all");
  const [newest, setNewest] = useState(true);
  if (error) return <LoadError what="videos" error={error} reload={reload} />;
  if (!data) return <Loading what="videos" className="h-96" />;
  const shown = data.videos.filter((v) => show === "all" || isShort(v) === (show === "shorts"));
  const sorted = newest ? shown.toSorted((a, b) => b.publishedAt.localeCompare(a.publishedAt)) : shown;
  const top = shown.slice(0, 3).filter((v) => !picks.some((p) => p.id === v.id));
  const share = shares(shown);
  return (
    <section aria-labelledby="videos-h" className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <h2 id="videos-h" className="text-headline"><a href={data.channel.url} target="_blank" rel="noopener noreferrer" className="tap inline-block hover:underline">{data.channel.title}</a></h2>
        <span className="text-body text-muted-foreground">{count(data.channel.subscriberCount)} subscribers</span>
        <select aria-label="Order" className="h-11 sm:ml-auto rounded-lg border border-input bg-card px-2 text-body" value={newest ? "new" : "big"} onChange={(e) => setNewest(e.target.value === "new")}>
          <option value="new">Newest first</option><option value="big">{data.scores ? "Biggest boom first" : "Most viewed first"}</option>
        </select>
        <select aria-label="Show" className="h-11 rounded-lg border border-input bg-card px-2 text-body" value={show} onChange={(e) => setShow(e.target.value as Show)}>
          <option value="all">Every length</option><option value="videos">Over 3 minutes</option><option value="shorts">3 minutes or less</option>
        </select>
        <Button variant="outline" disabled={!top.length || picks.length >= MAX_PICKS} onClick={() => addPicks(top)}><Plus /> Pick its 3 biggest</Button>
        <p className="basis-full text-body text-muted-foreground">From the latest {data.videos.length} uploads on YouTube.</p>
        <ScoreNote scores={data.scores} newest={newest} />
      </div>
      {shown.length ? (
        <ul className={grid}>
          {sorted.map((v) => {
            const saved = liked.some((l) => l.id === v.id);
            return (
              <VideoCard key={v.id} v={v} share={share(v)} picks={picks} toggle={toggle}>
                <Button size="sm" variant="ghost" className="self-start" disabled={saved} aria-label={saved ? `${v.title} is saved` : `Save ${v.title}`} onClick={() => like(v)}>
                  <Heart className={saved ? "fill-current" : undefined} /> {saved ? "Saved" : "Save"}
                </Button>
              </VideoCard>
            );
          })}
        </ul>
      ) : <p className="text-muted-foreground">No uploads of this length.</p>}
    </section>
  );
}

function Note({ v, title, workspaceId, onSaved }: { v: LikedVideo; title: string; workspaceId: string; onSaved: () => void }) {
  const [text, setText] = useState(v.note);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState("");
  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setFailure("");
    try {
      await api(`/liked-videos/${v.likedId}`, { method: "PATCH", body: { workspaceId, note: text.trim() } });
      onSaved();
    } catch (err) { setFailure(describe(err)); } finally { setBusy(false); }
  }
  return (
    <form onSubmit={save} className="flex flex-col gap-2">
      <Textarea aria-label={`What you like about ${title}`} placeholder="What do you like about it?" maxLength={200} value={text} onChange={(e) => setText(e.target.value)} />
      {failure && <p role="alert" className="text-body text-destructive">{failure}</p>}
      {text.trim() !== v.note && <Button type="submit" size="sm" variant="outline" className="self-start" disabled={busy}>{busy && <Loader2 className="animate-spin" />} Save note</Button>}
    </form>
  );
}

function LikedList({ list, workspaceId, picks, toggle, onRemove }: Picking & { list: ReturnType<typeof useLikedVideos>; workspaceId: string; onRemove: (r: Removing) => void }) {
  const { data, error, reload } = list;
  if (error) return <LoadError what="videos" error={error} reload={reload} />;
  if (!data) return <Loading what="videos" className="h-96" />;
  if (!data.videos.length) return <Empty icon={Heart} hue="red"><p>Paste a video link above to save it here for later.</p></Empty>;
  const share = shares(data.videos.flatMap((v) => (v.unavailable ? [] : [v])));
  return (
    <section aria-label="Videos I like" className="flex flex-col gap-4">
      <ScoreNote scores={data.scores} />
      <ul className={grid}>
        {data.videos.map((v) => {
          const title = v.unavailable ? "this video" : v.title;
          const remove = <Button size="icon" variant="ghost" className="ml-auto" aria-label={`Remove ${title}`} onClick={() => onRemove({ path: `/liked-videos/${v.likedId}`, title, kind: "video" })}><Trash2 /></Button>;
          const watch = <a href={v.url} target="_blank" rel="noopener noreferrer" className="tap text-body underline underline-offset-4">Open on YouTube</a>;
          return v.unavailable ? (
            <li key={v.likedId} className="flex flex-col gap-4 rounded-xl border bg-card p-4">
              <p className="flex-1 text-body text-muted-foreground">This video is no longer public on YouTube.{v.note && ` Your note: ${v.note}`}</p>
              <div className="flex items-center gap-2">{watch}{remove}</div>
            </li>
          ) : (
            <VideoCard key={v.likedId} v={v} share={share(v)} picks={picks} toggle={toggle}
              from={[v.channelTitle, v.subscriberCount !== undefined && `${count(v.subscriberCount)} subscribers`].filter(Boolean).join(" · ")}>
              <Note v={v} title={title} workspaceId={workspaceId} onSaved={reload} />
              <div className="flex items-center gap-2">{watch}{remove}</div>
            </VideoCard>
          );
        })}
      </ul>
    </section>
  );
}

type Removing = { path: string; title: string; kind: "channel" | "video" };

// Two lists, channels and single videos, and one set of picks that is kept while you move between them.
export function Inspiration() {
  const workspaces = useWorkspaces();
  const workspaceId = workspaces.data?.find((w) => w.kind === "youtube")?.id;
  const list = useCompetitors(workspaceId);
  const liked = useLikedVideos(workspaceId);
  const [openId, setOpenId] = useState<string>();
  const open = list.data?.find((c) => c.id === openId) ?? list.data?.[0];
  const videos = useChannelVideos(open?.id, workspaceId);
  const pipeline = usePipelines().data?.find((p) => p.name === IDEAS_PIPELINE);
  const [view, setView] = useState<"channels" | "videos">("channels");
  const [refreshing, setRefreshing] = useState(false);
  const [picks, setPicks] = useState<Video[]>([]);
  const [removing, setRemoving] = useState<Removing | null>(null);
  const [failure, setFailure] = useState("");

  const failed = workspaces.error ? workspaces : list.error ? list : null;
  if (failed) return <LoadError what="channels" error={failed.error!} reload={failed.reload} />;
  if (!list.data || !workspaceId) return <Loading what="channels" className="h-64" />;
  const channels = list.data;
  const savedAt = (view === "videos" ? liked : videos).data?.savedAt;
  const addPicks = (more: Video[]) => setPicks((p) => [...p, ...more].slice(0, MAX_PICKS));
  const toggle = (v: Video) => (picks.some((x) => x.id === v.id) ? setPicks(picks.filter((x) => x.id !== v.id)) : addPicks([v]));

  async function change(path: string, method: "POST" | "DELETE", body?: unknown) {
    setFailure("");
    try { await api(path, { method, body }); list.reload(); liked.reload(); } catch (e) { setFailure(describe(e)); }
  }

  async function refresh() {
    setFailure(""); setRefreshing(true);
    try { await api("/competitors/refresh", { method: "POST", body: { workspaceId } }); } catch (e) { setFailure(describe(e)); }
    list.reload(); liked.reload(); videos.reload(); // after a failure too: some channels may have been refreshed
    setRefreshing(false);
  }

  return (
    <div className="flex flex-col gap-6">
      <Card glow="red">
        <CardContent className="flex flex-col gap-4">
          <AddBox workspaceId={workspaceId} quiet={channels.length > 0} onChannel={(c) => { setOpenId(c.id); setView("channels"); list.reload(); }} onVideo={() => { setView("videos"); liked.reload(); }} />
        </CardContent>
      </Card>

      <div className="flex flex-wrap items-center gap-2">
        <div role="group" aria-label="Lists" className="flex flex-wrap gap-2">
          {([["channels", "Channels I follow", channels.length], ["videos", "Videos I like", liked.data?.videos.length]] as const).map(([key, label, n]) => (
            <Button key={key} variant={view === key ? "secondary" : "ghost"} aria-pressed={view === key} onClick={() => setView(key)}>{label}{n ? ` (${n})` : ""}</Button>
          ))}
        </div>
        <p role="status" className="ml-auto text-body text-muted-foreground">{refreshing ? "Checking YouTube…" : savedAt && `Updated ${new Date(savedAt).toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}`}</p>
        <Button variant="outline" disabled={refreshing} onClick={() => void refresh()}><RefreshCw className={refreshing ? "animate-spin" : undefined} /> Refresh</Button>
      </div>
      {failure && <p role="alert" className="text-body text-destructive">{failure}</p>}

      {view === "videos" ? <LikedList list={liked} workspaceId={workspaceId} picks={picks} toggle={toggle} onRemove={setRemoving} />
        : !open ? <Empty icon={Users} hue="red"><p>Add a channel to see its biggest videos here.</p></Empty> : (
          <div className="grid items-start gap-6 lg:grid-cols-[20rem_minmax(0,1fr)]">
            <Card>
              <CardHeader><CardTitle>Channels</CardTitle></CardHeader>
              <CardContent>
                <ul aria-label="Saved channels" className="flex flex-col gap-2">
                  {channels.map((c) => (
                    <li key={c.id} className="flex items-center gap-2">
                      <button type="button" aria-current={c.id === open.id} onClick={() => setOpenId(c.id)}
                        className="min-h-11 min-w-0 flex-1 rounded-lg px-4 py-2 text-left hover:bg-muted/60 focus-visible:outline-2 focus-visible:outline-ring aria-[current=true]:bg-muted">
                        <span className="block truncate font-semibold">{c.title}</span>
                        {c.handle && <span className="block truncate text-body text-muted-foreground">{c.handle}</span>}
                      </button>
                      <Button size="icon" variant="ghost" aria-label={`Remove ${c.title}`} onClick={() => setRemoving({ path: `/competitors/${c.id}`, title: c.title, kind: "channel" })}><Trash2 /></Button>
                    </li>
                  ))}
                </ul>
              </CardContent>
            </Card>
            <ChannelVideos key={open.id} list={videos} picks={picks} toggle={toggle} addPicks={addPicks} liked={liked.data?.videos ?? []}
              like={(v) => void change("/liked-videos", "POST", { workspaceId, video: v.id })} />
          </div>
        )}

      {picks.length > 0 && (
        <div role="region" aria-label="Picked videos" className="sticky bottom-20 flex flex-wrap items-center gap-4 rounded-xl border bg-card p-4 shadow-lg lg:bottom-4">
          <span className="font-semibold">{picks.length} of {MAX_PICKS} picked</span>
          <span className="min-w-0 flex-1 truncate text-body text-muted-foreground">{picks.map((p) => p.title).join(" · ")}</span>
          <Button variant="ghost" onClick={() => setPicks([])}>Clear</Button>
          {pipeline ? <StartRunButton p={pipeline} label="Generate ideas" initial={{ videos: picks.map((p) => p.url).join("\n"), notes: runNotes(picks, liked.data?.videos) }} />
            : <span className="text-body text-muted-foreground">The ideas pipeline is missing. Run the seed.</span>}
        </div>
      )}

      <AlertDialog open={!!removing} onOpenChange={(o) => { if (!o) setRemoving(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove {removing?.title}?</AlertDialogTitle>
            <AlertDialogDescription>It leaves your list{removing?.kind === "video" && ", and your note is deleted"}. Ideas and scripts you already made are kept, and you can add the {removing?.kind} again.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep it</AlertDialogCancel>
            <AlertDialogAction onClick={() => { const r = removing!; setRemoving(null); void change(`${r.path}?workspaceId=${workspaceId}`, "DELETE"); }}>Remove</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
