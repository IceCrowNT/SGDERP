"use client";

import { useState, type ReactNode } from "react";
import { ArrowDown, ArrowUp, ArrowUpDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";

export type CatalogColumn<T> = { label: string; value?: (item: T) => string | undefined; widthClassName?: string };
type Direction = "ascending" | "descending";
const collator = new Intl.Collator("vi", { numeric: true, sensitivity: "accent" });

function compareText(left: string | undefined, right: string | undefined, direction: Direction) {
  const a = left?.trim() ?? "";
  const b = right?.trim() ?? "";
  if (!a || !b) return Number(!a) - Number(!b);
  return direction === "ascending" ? collator.compare(a, b) : collator.compare(b, a);
}

export function SortableCatalogTable<T>({ label, columns, rows, renderRow, emptyText, className }: {
  label: string;
  columns: CatalogColumn<T>[];
  rows: T[];
  renderRow: (item: T) => ReactNode;
  emptyText: string;
  className?: string;
}) {
  const [sort, setSort] = useState<{ index: number; direction: Direction }>({ index: 0, direction: "ascending" });
  const sortValue = columns[sort.index].value;
  const orderedRows = sortValue
    ? [...rows].sort((a, b) => compareText(sortValue(a), sortValue(b), sort.direction))
    : rows;

  function selectColumn(index: number) {
    setSort(current => ({ index, direction: current.index === index && current.direction === "ascending" ? "descending" : "ascending" }));
  }

  return <div className="min-w-0 max-w-full overflow-hidden rounded-xl border bg-card">
    <Table aria-label={label} className={className}>
      <TableHeader className="bg-muted/60">
        <TableRow>
          {columns.map((column, index) => {
            const active = sort.index === index;
            const Icon = !active ? ArrowUpDown : sort.direction === "ascending" ? ArrowUp : ArrowDown;
            return <TableHead key={column.label} scope="col" aria-sort={active ? sort.direction : undefined}
              className={cn(column.value ? "p-0" : "px-3", column.widthClassName)}>
              {column.value ? <Button type="button" variant="ghost" onClick={() => selectColumn(index)}
                title={`Sắp xếp ${column.label} ${active && sort.direction === "ascending" ? "giảm" : "tăng"} dần`}
                className="min-h-10 w-full justify-start gap-1 rounded-none px-3 text-left text-sm">
                {column.label}<Icon className={active ? "size-3.5 text-primary" : "size-3.5 text-muted-foreground"} aria-hidden="true" />
              </Button> : column.label}
            </TableHead>;
          })}
        </TableRow>
      </TableHeader>
      <TableBody>{orderedRows.length ? orderedRows.map(renderRow) :
        <TableRow><TableCell colSpan={columns.length} className="px-3 py-8 text-center whitespace-normal text-muted-foreground">{emptyText}</TableCell></TableRow>}
      </TableBody>
    </Table>
  </div>;
}
