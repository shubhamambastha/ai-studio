"use client";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { IntegrationsSection } from "@/components/integrations-section";
import { LoadError, Loading } from "@/components/load-state";
import { ApprovalPolicies, Budgets, ProviderKeys } from "@/components/server-rules";
import type { Hue } from "@/lib/hues";
import { useApi } from "@/lib/use-api";

const Section = ({ id, title, hue, children }: { id: string; title: string; hue: Hue; children: React.ReactNode }) => (
  <section aria-labelledby={id}>
    <Card glow={hue}><CardHeader><CardTitle id={id}>{title}</CardTitle></CardHeader><CardContent>{children}</CardContent></Card>
  </section>
);

function Account() {
  const { data, error, loading, reload } = useApi<{ user: { id: string; role: string } }>("/auth/me");
  if (loading) return <Loading what="account" className="h-6" />;
  if (error) return <LoadError what="account" error={error} reload={reload} />;
  return <p className="text-body">Signed in as <span className="font-semibold">{data?.user.role}</span>. To change the password, run <code>npm run set-password</code> in <code>api/</code> on the server.</p>;
}

// Only Integrations can be changed here, so it comes first. The rest is read from the server.
export function SettingsView() {
  return (
    <div className="grid grid-cols-1 items-start gap-8 xl:grid-cols-2 xl:*:last:col-span-2">
      <Section id="integrations" title="Integrations" hue="aqua"><IntegrationsSection /></Section>
      <Section id="providers" title="Providers" hue="blue"><ProviderKeys /></Section>
      <Section id="approval-policy" title="Approval policy" hue="yellow"><ApprovalPolicies /></Section>
      <Section id="budgets" title="Budgets" hue="red"><Budgets /></Section>
      <Section id="account" title="Account" hue="blue"><Account /></Section>
    </div>
  );
}
