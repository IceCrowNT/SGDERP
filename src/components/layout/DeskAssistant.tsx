"use client";

import { useRef } from "react";
import { ArrowUp, ArrowUpRight, History, MessageSquareText, Plus, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { heading, panel } from "./DeskList";
import type { DeskChat } from "./personal-desk";

const prompts = ["Tóm tắt việc hôm nay", "Việc sắp đến hạn", "Quy trình nào đang chờ tôi duyệt?"];
const date = new Intl.DateTimeFormat("vi-VN", { day: "2-digit", month: "2-digit", timeZone: "Asia/Ho_Chi_Minh" });

function Ask({ chat, large = false }: { chat: DeskChat; large?: boolean }) {
  const input = useRef<HTMLInputElement>(null);
  if (chat.blocked) return <div className="space-y-2">
    <p className="text-sm text-muted-foreground">{chat.blocked}</p>
    <Button variant="outline" onClick={() => chat.onOpen()}>Mở Trợ lý AI <ArrowUpRight aria-hidden /></Button>
  </div>;
  return <div className="space-y-3">
    <form className={cn("flex items-center gap-2 rounded-xl border border-control-border bg-card pr-1.5 focus-within:ring-2 focus-within:ring-ring/30",
      large && "py-2 pr-3 shadow-xs")} onSubmit={event => {
      event.preventDefault();
      chat.onSend(chat.text);
    }}>
      <Input aria-label="Hỏi nhanh Trợ lý AI" value={chat.text} ref={input} maxLength={chat.limit}
        onChange={event => chat.onChange(event.target.value)}
        className={cn("h-11 min-w-0 flex-1 border-0 shadow-none focus-visible:ring-0", large && "md:text-base")}
        placeholder={large ? "Hỏi về công việc…" : "Hỏi trợ lý AI…"} />
      <Button type="submit" aria-label="Gửi câu hỏi" size="icon" className="rounded-full" disabled={!chat.text.trim()}>
        <ArrowUp aria-hidden />
      </Button>
    </form>
    <div className="flex flex-wrap gap-2">{prompts.slice(0, large ? 3 : 2).map(prompt =>
      <Button key={prompt} variant="outline" size="sm" className="h-auto min-h-10 max-w-full rounded-full bg-card py-1.5 text-xs font-normal whitespace-normal sm:min-h-8"
        onClick={() => {
          const prefix = chat.text.trimEnd();
          chat.onChange((prefix ? prefix + " " + prompt : prompt).slice(0, chat.limit));
          input.current?.focus();
        }}>{prompt}</Button>)}</div>
    <p className="truncate text-xs text-muted-foreground" title={chat.conversation}>Hội thoại · {chat.conversation}</p>
  </div>;
}

export function AssistantCard({ chat }: { chat: DeskChat }) {
  return <section className={cn(panel, "space-y-3 p-4")}>
    <h2 className={heading}><Sparkles aria-hidden className="size-4 text-nav-selected" />Trợ lý AI
      <Button size="icon-sm" variant="ghost" aria-label="Mở Trợ lý AI" className="ml-auto" onClick={() => chat.onOpen()}>
        <ArrowUpRight aria-hidden />
      </Button>
    </h2>
    <Ask chat={chat} />
  </section>;
}

export function QuickAssistant({ chat, name, today, summary }: {
  chat: DeskChat; name: string; today: string; summary: string;
}) {
  return <div className="grid min-w-0 gap-4 lg:grid-cols-[minmax(0,2.3fr)_minmax(315px,1fr)]">
    <section className={cn(panel, "flex flex-col justify-center gap-4 bg-linear-to-br from-primary/5 via-card to-status-progress-soft/60 p-5 sm:px-8 sm:py-6")}>
      <p className="flex flex-wrap items-center gap-2 text-[13px] font-medium text-nav-selected">
        <Sparkles aria-hidden className="size-4" />Hỏi nhanh <span className="font-normal text-muted-foreground">· {today}</span>
      </p>
      <div>
        <h2 className="text-xl font-semibold tracking-tight sm:text-2xl">{name}, hôm nay bạn cần hỗ trợ gì?</h2>
        <p className="mt-2 text-sm text-muted-foreground">{summary}</p>
      </div>
      <Ask chat={chat} large />
    </section>
    <section className={cn(panel, "space-y-3 p-4")}>
      <h2 className={heading}><History aria-hidden className="size-4 text-muted-foreground" />{chat.archivedList ? "Hội thoại đã lưu trữ" : "Hội thoại gần đây"}</h2>
      {chat.historyMessage || !chat.recent.length ? <p className="text-sm text-muted-foreground">
        {chat.historyMessage || (chat.archivedList ? "Bạn chưa lưu trữ hội thoại nào." : "Bạn chưa có hội thoại.")}
      </p>
        : <ul className="divide-y">{chat.recent.map(c => <li key={c.id}>
          <Button variant="ghost" className="h-auto w-full justify-start gap-2 py-3.5 text-left font-normal" onClick={() => chat.onOpen(c.id)}>
            <MessageSquareText aria-hidden className="text-muted-foreground" />
            <span className="min-w-0 flex-1 truncate">{c.title}</span>
            <span className="text-xs text-muted-foreground">{date.format(new Date(c.updatedAt))}</span>
          </Button>
        </li>)}</ul>}
      <Button variant="outline" className="w-full" onClick={() => chat.onOpen("new")}><Plus aria-hidden />Hội thoại mới</Button>
    </section>
  </div>;
}
