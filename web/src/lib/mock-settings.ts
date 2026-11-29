// Static data for the Step 1 shell. Replaced by the API client in Step 2.
export const providers = [
  { name: "Anthropic", keySet: true, status: "Connected" },
  { name: "OpenAI", keySet: true, status: "Connected" },
  { name: "Google Gemini", keySet: false, status: "Key missing" },
];

export const approvalPolicy = [
  { id: "cut", label: "Rough cut", reason: "You decide what gets rendered and uploaded.", on: true },
  { id: "tickets", label: "Create ClickUp tickets", reason: "Creates items outside the app.", on: true },
  { id: "drive", label: "Upload to Drive", reason: "Writes files outside the app.", on: true },
  { id: "memory", label: "Save new memory", reason: "Keeps agents from remembering the wrong thing.", on: false },
];

export const notifyEvents = [
  { id: "approval", label: "A decision is waiting for me", on: true },
  { id: "failed", label: "A run fails", on: true },
  { id: "done", label: "A run finishes", on: false },
  { id: "budget", label: "A run reaches 80% of its budget", on: true },
];

export const integrations = [
  { name: "Google Drive", health: "Healthy", reauth: false },
  { name: "ClickUp", health: "Not set up", reauth: false },
  { name: "Telegram", health: "Healthy", reauth: false },
  { name: "YouTube", health: "Sign-in expired", reauth: true },
];

// MOCK: stands in for POST /settings/test-connection. Answers from the mock data above, after a short wait.
export type TestResult = { ok: boolean; message: string };

export async function testConnection(kind: "provider" | "integration", name: string): Promise<TestResult> {
  await new Promise((r) => setTimeout(r, 700));
  if (kind === "provider") {
    const p = providers.find((x) => x.name === name);
    return p?.keySet ? { ok: true, message: `Reached ${name}. The key works.` } : { ok: false, message: "No key is set. Add one to the server's .env file, then test again." };
  }
  const i = integrations.find((x) => x.name === name);
  if (i?.health === "Healthy") return { ok: true, message: `Reached ${name}.` };
  if (i?.reauth) return { ok: false, message: "The sign-in expired. Reauthorise, then test again." };
  return { ok: false, message: "Not set up yet. Finish setting it up, then test again." };
}
