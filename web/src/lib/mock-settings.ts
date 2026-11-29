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

// MOCK: stands in for the providers' test (integrations have their own real route, POST /integrations/:id/test).
export type TestResult = { ok: boolean; message: string };

export async function testConnection(_kind: "provider", name: string): Promise<TestResult> {
  await new Promise((r) => setTimeout(r, 700));
  const p = providers.find((x) => x.name === name);
  return p?.keySet ? { ok: true, message: `Reached ${name}. The key works.` } : { ok: false, message: "No key is set. Add one to the server's .env file, then test again." };
}
