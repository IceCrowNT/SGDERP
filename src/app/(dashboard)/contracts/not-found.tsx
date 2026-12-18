import Link from "next/link";
import { Button } from "@/components/ui/button";

export default function ContractNotFound() {
  return (
    <div className="mx-auto max-w-md space-y-4 py-12 text-center">
      <h1 className="text-xl font-semibold">Không thể mở hợp đồng</h1>
      <p className="text-sm text-muted-foreground">Hồ sơ không tồn tại hoặc bạn không có quyền xem.</p>
      <Button asChild variant="outline"><Link href="/contracts">Về sổ hợp đồng</Link></Button>
    </div>
  );
}
