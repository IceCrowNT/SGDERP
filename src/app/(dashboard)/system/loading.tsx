import { Skeleton } from "@/components/ui/skeleton";

export default function SystemLoading() {
  return <div aria-label="Đang tải quản trị hệ thống" className="space-y-6">
    <Skeleton className="h-8 w-64 max-w-full" />
    <Skeleton className="h-44 rounded-xl" />
    <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{[0, 1, 2].map(key => <Skeleton key={key} className="h-28 rounded-xl" />)}</div>
  </div>;
}
