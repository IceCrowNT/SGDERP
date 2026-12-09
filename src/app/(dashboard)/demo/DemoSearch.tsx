"use client";

import { useState } from "react";
import Link from "next/link";
import { Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { matchesSearchText } from "@/lib/search-text";

type SearchItem = { group: string; values: string[]; href: string };

export function DemoSearch({ title, items }: { title: string; items: SearchItem[] }) {
  const [query, setQuery] = useState("");
  const matches = query.trim()
    ? items.filter(item => matchesSearchText([item.group, ...item.values].join(" "), query))
    : [];
  return <div className="max-w-2xl space-y-2">
    <label className="relative block">
      <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-3 size-4 text-muted-foreground" />
      <Input type="search" aria-label={`Tìm trong ${title}`} placeholder={`Tìm trong ${title}…`} value={query} onChange={event => setQuery(event.target.value)} className="h-10 pl-10" />
    </label>
    {query.trim() && <div className="rounded-lg border bg-card p-2">
      <p role="status" className="px-2 py-1 text-sm text-muted-foreground">{matches.length ? `${matches.length} kết quả` : "Chưa tìm thấy kết quả phù hợp."}</p>
      {matches.map(item => <Link key={item.href} href={item.href} className="flex min-h-10 flex-wrap items-center justify-between gap-2 rounded-md px-2 py-2 text-sm hover:bg-muted focus-visible:outline-ring">
        <span className="font-medium">{item.values[0]}</span><span className="text-muted-foreground">{item.group}</span>
      </Link>)}
    </div>}
  </div>;
}
