import { SettingsView } from "@/components/settings-view";

export default function SettingsPage() {
  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-6">
      <header>
        <h1 className="text-2xl font-semibold tracking-tight md:text-3xl">Settings</h1>
        <p className="text-muted-foreground">Your connections, and the rules the server runs by.</p>
      </header>
      <SettingsView />
    </div>
  );
}
