import { FlaskConical } from "lucide-react";

/** On every screen the API can't fill yet, so sample data is never mistaken for the owner's own. */
export const DemoNotice = ({ children }: { children: React.ReactNode }) => (
  <p role="note" className="flex items-start gap-2 rounded-lg border border-accent bg-accent/40 px-3 py-2 text-sm">
    <FlaskConical className="mt-0.5 size-4 shrink-0" aria-hidden />
    <span><strong className="font-medium">Demo data, not connected yet.</strong> {children}</span>
  </p>
);
