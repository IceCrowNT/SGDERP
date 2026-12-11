"use client";

import type { ComponentProps } from "react";
import { Input } from "@/components/ui/input";

type Props = Omit<ComponentProps<typeof Input>, "value" | "onChange"> & {
  value?: number;
  onChange: (amount: number) => void;
};
const formatter = new Intl.NumberFormat("vi-VN");

export function DongInput({value, onChange, ...props}: Props) {
  return <Input {...props} type="text" inputMode="numeric" placeholder="0"
    value={value ? formatter.format(value) : ""}
    onKeyDown={event => {
      const input = event.currentTarget;
      const pos = input.selectionStart;
      if (pos === null || pos !== input.selectionEnd) return;
      if (event.key === "Delete" && input.value[pos] === ".") input.setSelectionRange(pos, pos + 2);
      if (event.key === "Backspace" && input.value[pos - 1] === ".") input.setSelectionRange(pos - 2, pos);
    }}
    onPaste={event => {
      const text = event.clipboardData.getData("text").trim().replace(/\s*(?:đ|₫|vnđ|vnd|đồng)$/iu, "").trim();
      if (/^(?:\d+|\d{1,3}(?:\.\d{3})+)$/.test(text)) {
        event.preventDefault();
        const input = event.currentTarget;
        input.setRangeText(text.replaceAll(".",""), input.selectionStart ?? 0, input.selectionEnd ?? 0, "end");
        input.dispatchEvent(new Event("input",{bubbles:true}));
      } else event.preventDefault();
    }}
    onChange={event => {
      const input = event.currentTarget;
      if (!/^[\d.]*$/.test(input.value)) return;
      const digits = input.value.replaceAll(".","");
      const amount = Number(digits);
      if (!Number.isSafeInteger(amount)) return;
      const before = input.value.slice(0,input.selectionStart ?? input.value.length).replaceAll(".","").length;
      const formatted = amount ? formatter.format(amount) : "";
      let caret = 0, seen = 0;
      while (caret < formatted.length && seen < before) {
        if (formatted[caret] !== ".") seen++;
        caret++;
      }
      input.value = formatted;
      input.setSelectionRange(caret,caret);
      onChange(amount);
    }}/>;
}
