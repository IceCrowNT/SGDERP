import { Skeleton } from "@/components/ui/skeleton";

export default function LoadingAccountingSops() {
  return <div role="status" aria-label="Đang tải danh mục SOP" className="space-y-4">
    <Skeleton className="h-8 w-48" /><Skeleton className="h-12 w-full max-w-xl" /><Skeleton className="h-64 w-full" />
  </div>;
}
