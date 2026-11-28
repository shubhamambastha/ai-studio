import { NotFoundCard } from "@/components/not-found-card";

// Inside the app shell: a missing run, agent, artifact or section keeps the sidebar and top bar.
export default function AppNotFound() {
  return <NotFoundCard />;
}
