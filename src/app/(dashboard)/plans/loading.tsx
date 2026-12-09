import { Skeleton } from "@/components/ui/skeleton";

export default function LoadingPlan() {
  return <section className="space-y-4" aria-label="Đang tải kế hoạch" aria-busy="true">
    <Skeleton className="h-8 w-64 max-w-full" />
    <Skeleton className="h-10 w-96 max-w-full" />
    <Skeleton className="h-48 w-full" />
  </section>;
}
