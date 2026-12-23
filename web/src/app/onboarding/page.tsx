import { Onboarding } from "@/components/onboarding";

// Reached from the dashboard's empty state or by URL. The API doesn't record whether setup is finished, so nothing redirects here.
export default function OnboardingPage() {
  return <Onboarding />;
}
