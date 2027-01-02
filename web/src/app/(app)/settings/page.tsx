import { PageHeader } from "@/components/page-header";
import { SettingsView } from "@/components/settings-view";

export default function SettingsPage() {
  return (
    <div className="flex flex-col gap-8">
      <PageHeader at="/settings" title="Settings" hint="Your connections, and the rules the server runs by." />
      <SettingsView />
    </div>
  );
}
