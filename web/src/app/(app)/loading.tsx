import { PageSkeleton } from "@/components/page-skeleton";

// Default while any screen in the app loads. Detail screens ([id] folders) have their own.
export default function Loading() {
  return <PageSkeleton variant="list" />;
}
