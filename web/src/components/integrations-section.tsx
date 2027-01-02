"use client";

import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { BrandIcon } from "@/components/brand-icon";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { api, describe } from "@/lib/api";
import { authorizeLabel, callbackMessage, healthLabel, isProblem, type Integration } from "@/lib/integrations";
import { useApi } from "@/lib/use-api";
import { cn } from "@/lib/utils";

type Test = { ok: boolean; message: string; health?: Integration["health"] };

// Google Drive and the YouTube channel ask for the OAuth client here and send the browser to Google. The others live in n8n, so their row says where.
function GoogleAuthorize({ integration }: { integration: Integration }) {
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ clientId: "", clientSecret: "" });
  const [state, setState] = useState<{ busy: boolean; error?: string; fields?: Record<string, string>; redirectUri?: string }>({ busy: false });

  async function start(body: object) {
    setState({ busy: true });
    try {
      const r = await api<{ url: string; redirectUri: string }>(`/integrations/${integration.id}/authorize`, { method: "POST", body });
      window.location.assign(r.url); // back to /settings?integration=...&status=... when Google is done
    } catch (err) {
      const fields = (err as { fields?: Record<string, string> }).fields;
      setState({ busy: false, error: describe(err), fields });
    }
  }

  if (!open || integration.hasClient) {
    return (
      <>
        <Button variant={integration.health === "needs_reauth" ? "default" : "outline"} size="sm" disabled={state.busy} onClick={() => (integration.hasClient ? void start({}) : setOpen(true))}>
          {state.busy ? <Loader2 className="animate-spin" /> : null}{authorizeLabel(integration.health)}
        </Button>
        {integration.hasClient && state.error && <p role="alert" className="order-last basis-full text-body text-destructive">{state.error}</p>}
      </>
    );
  }
  return (
    <form onSubmit={(e) => { e.preventDefault(); void start(form); }} noValidate className="mt-2 flex basis-full flex-col gap-4 rounded-lg border p-4">
      <p className="text-body text-muted-foreground">
        In Google Cloud, create an OAuth client of type <strong>Web application</strong> and add this redirect address to it, exactly:{" "}
        <code className="break-all rounded bg-muted px-1">{state.redirectUri ?? `${typeof window === "undefined" ? "" : window.location.origin}/api/v1/integrations/${integration.id}/callback`}</code>
      </p>
      {(["clientId", "clientSecret"] as const).map((k) => (
        <div key={k} className="flex flex-col gap-2">
          <label htmlFor={`${integration.id}-${k}`} className="text-body font-semibold">{k === "clientId" ? "Client ID" : "Client secret"}</label>
          <Input id={`${integration.id}-${k}`} type={k === "clientSecret" ? "password" : "text"} autoComplete="off" spellCheck={false} value={form[k]}
            aria-invalid={!!state.fields?.[k]} aria-describedby={state.fields?.[k] ? `${integration.id}-${k}-e` : undefined}
            onChange={(e) => setForm({ ...form, [k]: e.target.value })} />
          {state.fields?.[k] && <p id={`${integration.id}-${k}-e`} role="alert" className="text-body text-destructive">{state.fields[k]}</p>}
        </div>
      ))}
      {state.error && !state.fields && <p role="alert" className="text-body text-destructive">{state.error}</p>}
      <div className="flex gap-2">
        <Button type="submit" size="sm" disabled={state.busy || !form.clientId || !form.clientSecret}>
          {state.busy ? <Loader2 className="animate-spin" /> : null}Continue to Google
        </Button>
        <Button type="button" variant="ghost" size="sm" onClick={() => setOpen(false)}>Cancel</Button>
      </div>
      <p className="text-caption text-muted-foreground">The secret is saved encrypted on the server and never shown again.</p>
    </form>
  );
}

function Row({ i0 }: { i0: Integration }) {
  const [test, setTest] = useState<Test | "busy" | null>(null);
  // A test can change the health (a revoked sign-in). The answer says so, so the row updates here and the message stays.
  const i = test && test !== "busy" && test.health ? { ...i0, health: test.health, reason: test.ok ? undefined : i0.reason } : i0;

  async function runTest() {
    setTest("busy");
    try {
      setTest(await api<Test>(`/integrations/${i.id}/test`, { method: "POST" }));
    } catch (e) {
      setTest({ ok: false, message: describe(e) });
    }
  }

  return (
    <li className="flex flex-wrap items-center gap-2 border-t py-4 first:border-t-0 first:pt-0 last:pb-0">
      <BrandIcon id={i.id} />
      <span className="flex-1 font-semibold">{i.name}</span>
      <Badge className={cn(isProblem(i.health) ? "bg-destructive/15 text-destructive" : i.health === "healthy" ? "bg-success-soft text-success" : "bg-secondary text-secondary-foreground")}>{healthLabel[i.health]}</Badge>
      {i.authorize === "app" && <GoogleAuthorize integration={i} />}
      {i.canTest && (
        <Button variant="outline" size="sm" disabled={test === "busy"} onClick={() => void runTest()}>
          {test === "busy" ? <Loader2 className="animate-spin" /> : null}Test connection
        </Button>
      )}
      <p className="basis-full text-body text-muted-foreground">{i.hint}</p>
      {i.reason && isProblem(i.health) && <p className="basis-full text-body text-destructive">{i.reason}</p>}
      <span role="status" className={cn("basis-full text-body empty:hidden", test && test !== "busy" && !test.ok ? "text-destructive" : "text-muted-foreground")}>
        {test === "busy" ? "Testing…" : test?.message}
      </span>
    </li>
  );
}

export function IntegrationsSection() {
  const { data, error, loading, reload } = useApi<Integration[]>("/integrations");
  const [banner, setBanner] = useState<{ ok: boolean; text: string } | null>(null);

  // Google sends the browser back with `?integration=...&status=...`. Show it once, then tidy the address.
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const message = callbackMessage(q.get("integration"), q.get("status"));
    if (!message) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reading the address bar is the point: it only exists in the browser
    setBanner(message);
    window.history.replaceState(null, "", window.location.pathname);
  }, []);

  return (
    <>
      {banner && <p role={banner.ok ? "status" : "alert"} className={cn("mb-4 rounded-lg border p-4 text-body", banner.ok ? "" : "border-destructive/40 text-destructive")}>{banner.text}</p>}
      {loading ? (
        <div role="status" aria-busy="true"><span className="sr-only">Loading integrations…</span><Skeleton className="h-16 rounded-lg" /></div>
      ) : error ? (
        <div className="flex flex-wrap items-center gap-4">
          <p role="alert" className="flex-1 text-body">Couldn&apos;t load the integrations. {describe(error)}</p>
          <Button variant="outline" onClick={reload}>Try again</Button>
        </div>
      ) : (
        data?.length ? <ul>{data.map((i) => <Row key={i.id} i0={i} />)}</ul> : <p className="text-body text-muted-foreground">No integrations on this server.</p>
      )}
    </>
  );
}
