"use client";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { IntegrationsSection } from "@/components/integrations-section";
import { LoadError, Loading } from "@/components/load-state";
import { ApprovalDefaults, BudgetDefaults, ProviderKeys } from "@/components/server-rules";
import { useApi } from "@/lib/use-api";

const Section = ({ id, title, children }: { id: string; title: string; children: React.ReactNode }) => (
  <section aria-labelledby={id}>
    <Card><CardHeader><CardTitle id={id} className="text-xl">{title}</CardTitle></CardHeader><CardContent>{children}</CardContent></Card>
  </section>
);

function Account() {
  const { data, error, loading, reload } = useApi<{ user: { id: string; role: string } }>("/auth/me");
  if (loading) return <Loading what="account" className="h-6" />;
  if (error) return <LoadError what="account" error={error} reload={reload} />;
  return <p className="text-sm">Signed in as <span className="font-medium">{data?.user.role}</span>. To change the password, run <code>npm run set-password</code> in <code>api/</code> on the server.</p>;
}

// Only Integrations can be changed here. The API has no routes yet for approval policies, budgets or which events notify you.
export function SettingsView() {
  return (
    <div className="flex flex-col gap-6">
      <Section id="account" title="Account"><Account /></Section>
      <Section id="providers" title="Providers"><ProviderKeys /></Section>
      <Section id="integrations" title="Integrations"><IntegrationsSection /></Section>
      <Section id="approval-policy" title="Approval policy"><ApprovalDefaults /></Section>
      <Section id="budgets" title="Budgets"><BudgetDefaults /></Section>
    </div>
  );
}
