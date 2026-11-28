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
