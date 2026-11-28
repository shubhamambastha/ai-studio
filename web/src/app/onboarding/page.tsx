import { Onboarding } from "@/components/onboarding";

// MOCK: reached by URL. The real app redirects here on first sign-in, when the API says setup isn't finished.
export default function OnboardingPage() {
  return <Onboarding />;
}
