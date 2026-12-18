import { AlertCircle } from "lucide-react";

export function ReadError({ message }: { message: string }) {
  return <p role="alert" className="flex items-start gap-2 rounded-lg border p-4 text-sm">
    <AlertCircle className="size-4 shrink-0" aria-hidden="true" />{message}
  </p>;
}
