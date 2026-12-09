import { Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { OmegaTemplateOption } from "@/lib/accounting-omega-templates";

export function OmegaDownload({ template, compact = false }: { template: OmegaTemplateOption; compact?: boolean }) {
  if (!template.downloadUrl) return <span className="text-sm text-muted-foreground">Chưa có tệp mẫu</span>;
  return <Button asChild variant="outline" size="sm" className="min-h-10 w-fit min-w-10">
    <a href={template.downloadUrl} download aria-label={`Tải mẫu ${template.code}`}>
      <Download aria-hidden="true" /><span className={compact ? "hidden sm:inline" : undefined}>Tải mẫu</span>
    </a>
  </Button>;
}
