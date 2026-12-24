"use client";
import { AI_LIMITS } from "@/lib/ai-config";

import { useCallback, useEffect, useLayoutEffect, useEffectEvent, useRef, useState, useTransition, type ReactNode, type FormEvent, Fragment } from "react";
import Link from "next/link";
import { AiExtensionPanel } from "./AiExtensionPanel";
import type { ExtensionCard } from "@/lib/ai-extension";
import { AiAttachmentPicker, AiFileLinks, AiDataTables, type AttachmentPickerHandle } from "@/components/ai/AiAttachments";
import type { AiAttachment } from "@/lib/ai-attachments";
import { useRouter, useSearchParams } from "next/navigation";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { ArrowDown, FilePenLine, History, Loader2, Maximize2, MessageSquarePlus, Minimize2, PanelRight, Paperclip, RefreshCw, Send, X } from "lucide-react";
import { DashboardWorkspace, openAssistant } from "@/components/layout/DashboardWorkspace";
import type { DeskChat, DeskProfile } from "@/components/layout/personal-desk";
import { AiOfficePanel } from "@/components/ai/AiOfficePanel";
import { AiChatActions } from "@/components/ai/AiChatActions";
import { AiChatFailure } from "@/components/ai/AiChatFailure";
import { AiHrLinks, AiHrProposalPanel } from "@/components/ai/AiHrProposal";
import { AiLibraryLinks, AiLibraryProposalPanel } from "@/components/ai/AiLibraryProposal";
import { AccountCredentials } from "@/components/accounts/AccountCredentials";
import { AiWorkflowLinks, AiWorkflowProposalPanel, workflowProposalLabel } from "@/components/ai/AiWorkflowProposal";
import { aiChatFeedback } from "@/lib/ai-chat-feedback";
import { AiMessageText } from "@/components/ai/AiMessageText";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from "@/components/ui/sheet";
import { AiWorkCard } from "@/components/ai/AiWorkCard";
import { toast } from "sonner";
import { listAiChats, getAiChat, archiveAiChat, deleteAiChat } from "@/actions/ai-chat";
import type { ChatMessage, ChatSummary, ChatListCursor } from "@/lib/ai-chat";
import type { AiLibrarySelection } from "@/lib/ai-library";
import { getAiWork } from "@/actions/ai-work";
import { listAiWorks } from "@/actions/ai-work";
import { type AiWorkView } from "@/lib/ai-work";
import { AiWorkStatus } from "./AiWorkStatus";
import { askAi } from "@/actions/ai";
import { AiJobSchema, AI_JOBS, AI_JOB_LABELS, type AiJob } from "@/lib/validations/ai-governance";
import { SearchableSelect } from "@/components/ui/searchable-select";
import type { AiMessage } from "@/lib/ai-pilot";
import { AiSupportTicket, SupportDraftChoices } from "./AiSupportTicket";
import { dashboardReturnHref } from "@/lib/return-navigation";
import { supportDraft, type AiTaskCard, type SupportTarget } from "@/lib/ai-support-task";
import { TASK_EVENTS } from "@/lib/support-task";
import { TaskDetail } from "@/components/tasks/TaskDetail";
import type { AiDraft } from "@/lib/ai-pilot-tools";
import { AssetForm } from "@/components/assets/AssetForm";
import { InventoryItemForm } from "@/components/inventory/InventoryForms";
import { InventoryTransactionForm } from "@/components/inventory/InventoryTransactionForm";
import { LocationForm } from "@/components/locations/LocationForm";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import type { AiSettingsView } from "@/lib/validations/ai-settings";

const ignoreDraftBlocked = () => {};

const schema = z.object({ message: z.string().trim().min(1, "Nhập yêu cầu của bạn.").max(AI_LIMITS.chat.messageChars, `Tối đa ${AI_LIMITS.chat.messageChars.toLocaleString("vi-VN")} ký tự.`), job: AiJobSchema });
type Message = AiMessage & Partial<ChatMessage> & { href?: string; createdTaskId?: number };
type SelectedLibraryFile = AiLibrarySelection & { title: string };
type Transcript = { messages: Message[]; nextCursor: number | null };
const emptyTranscript: Transcript = { messages: [], nextCursor: null };

function isSavedPayment(message?: Message) {
  return message?.extensionCard?.domain === "payment" && message.extensionCard.data.mode === "draft" && Boolean(message.extensionResult?.id);
}

// A refresh replaces the latest page. Keep older loaded pages when the two windows overlap.
function refreshTranscript(previous: Transcript, latest: Transcript): Transcript {
  const first = latest.messages[0]?.id;
  const overlap = first === undefined ? -1 : previous.messages.findIndex(message => message.id === first);
  if (overlap <= 0 || !latest.nextCursor) return latest;
  return { messages: [...previous.messages.slice(0, overlap), ...latest.messages], nextCursor: previous.nextCursor };
}
function rememberChat(id: number | null) {
  const url = new URL(window.location.href); url.searchParams.set("aiChat", id === null ? "new" : String(id));
  window.history.replaceState(null, "", url.pathname + url.search);
}

function AiTaskLinks({ tasks, onOpen }: { tasks: AiTaskCard[]; onOpen: (card: AiTaskCard) => void }) {
  return <ul aria-label="Công việc liên quan" className="mt-2 divide-y rounded-lg border bg-background px-2">
    {tasks.map(card => <li key={card.id}>
      <Button variant="ghost" className="h-auto min-h-10 w-full justify-start gap-2 whitespace-normal py-2 text-left"
        aria-label={`Mở công việc #${card.id}`} title={card.title} onClick={() => onOpen(card)}>
        <span className="shrink-0 text-muted-foreground">#{card.id}</span>
        <span className="min-w-0 break-words">{card.title}
          {card.requestedAction && <span className="block text-xs font-normal text-muted-foreground">
            {card.requestedAction === "BAN_GIAO" ? "Bàn giao công việc" : TASK_EVENTS[card.requestedAction]}
          </span>}
        </span>
      </Button>
    </li>)}
  </ul>;
}

/** Update only the grid during a drag so a long conversation never has to re-render. */
function WorkspaceDivider({ visible }: { visible: boolean }) {
  const [percent, setPercent] = useState(35);
  function resize(handle: HTMLDivElement, value: number) {
    const next = Math.max(25, Math.min(65, Math.round(value)));
    handle.parentElement?.style.setProperty("--chat-width", `${next}%`);
    setPercent(next);
  }
  if (!visible) return null;
  return <div role="separator" tabIndex={0} aria-label="Điều chỉnh độ rộng khung chat"
    aria-orientation="vertical" aria-valuemin={25} aria-valuemax={65} aria-valuenow={percent}
    aria-valuetext={`Khung chat ${percent}%`} aria-controls="ai-chat-pane"
    className="group hidden cursor-col-resize touch-none select-none items-center justify-center bg-muted/40 hover:bg-muted focus-visible:outline-ring xl:flex"
    onPointerDown={event => {
      if (event.button !== 0) return;
      event.currentTarget.setPointerCapture(event.pointerId);
      event.currentTarget.dataset.resizing = "true";
    }}
    onLostPointerCapture={event => { delete event.currentTarget.dataset.resizing; }}
    onPointerMove={event => {
      const handle = event.currentTarget;
      if (!handle.hasPointerCapture(event.pointerId)) return;
      const box = handle.parentElement!.getBoundingClientRect();
      resize(handle, (event.clientX - box.left) * 100 / box.width);
    }}
    onKeyDown={event => {
      const values: Record<string, number> = { ArrowLeft: percent - 5, ArrowRight: percent + 5, Home: 25, End: 65 };
      if (!(event.key in values)) return;
      event.preventDefault();
      resize(event.currentTarget, values[event.key]);
    }}>
    <span aria-hidden="true" className="h-8 w-0.5 rounded-full bg-border group-hover:bg-muted-foreground" />
  </div>;
}

export function AiAssistant({ settings, workflow, profile, canSaveToLibrary = false }: { profile: DeskProfile; canSaveToLibrary?: boolean; settings: Pick<AiSettingsView, "hasKey" | "model" | "enabled">; workflow: ReactNode }) {
  const [quickText, setQuickText] = useState("");
  const params = useSearchParams();
  const taskReturnHref = dashboardReturnHref("ai", params);
  const selectedWorkId = Number(params.get("aiWork")) || null;
  const ticketParam = Number(params.get("aiTask"));
  const taskId = Number.isSafeInteger(ticketParam) && ticketParam > 0 ? ticketParam : null;
  const taskReadOnly = params.get("aiTaskView") === "1";
  const [taskCard, setTaskCard] = useState<AiTaskCard | null>(null);
  const [proposalRequestId, setProposalRequestId] = useState<string | null>(null);
  const [fileProposal, setFileProposal] = useState<{ card: ExtensionCard; requestId: string; chatId: number } | null>(null);
  const [issuedCredentials, setIssuedCredentials] = useState<{ username: string; password: string } | null>(null);
  const taskGuard = useRef<() => boolean>(() => true);
  const bindTaskGuard = useCallback((guard: () => boolean) => { taskGuard.current = guard; }, []);
  const [document, setDocument] = useState<AiAttachment | null>(null);
  const [documentLocked, setDocumentLocked] = useState(false);
  function openDocument(file: AiAttachment) {
    if (saving) return;
    if (documentLocked) { setError("Lưu tài liệu đang sửa trước khi mở tệp khác."); return; }
    if (!taskGuard.current()) return;
    setProposalRequestId(null); setFileProposal(null);
    if (taskId) selectWork(null);
    setPanelExpanded(false); setDocument(file); setMobilePanel(true);
  }
  const [draftVisible, setDraftVisible] = useState(true);
  const [panelExpanded, setPanelExpanded] = useState(false);
  const [mobilePanel, setMobilePanel] = useState(Boolean(selectedWorkId || taskId));
  const panelRef = useRef<HTMLElement>(null);
  useEffect(() => {
    const onExit = () => { if (!window.document.fullscreenElement) setPanelExpanded(false); };
    const onEscape = (event: KeyboardEvent) => { if (event.key === "Escape") setPanelExpanded(false); };
    window.document.addEventListener("fullscreenchange", onExit);
    window.addEventListener("keydown", onEscape);
    return () => { window.document.removeEventListener("fullscreenchange", onExit); window.removeEventListener("keydown", onEscape); };
  }, []);
  function togglePanelSize() {
    if (window.document.fullscreenElement === panelRef.current && panelRef.current) {
      void window.document.exitFullscreen();
      return;
    }
    if (!panelExpanded) setMobilePanel(true);
    setPanelExpanded(!panelExpanded);
    // The same editor stays mounted in either browser fullscreen or the in-page fallback.
    if (document && !panelExpanded) void panelRef.current?.requestFullscreen?.().catch(() => {});
  }
  function selectWork(id: number | null) {
    if (saving) return false;
    if (documentLocked) { setError("Lưu tài liệu trước khi chuyển công việc."); return false; }
    if (!taskGuard.current()) return false;
    changeWork(id);
    return true;
  }
  function changeWork(id: number | null) {
    setProposalRequestId(null); setFileProposal(null);
    setDocument(null); setPanelExpanded(false);
    const url = new URL(window.location.href);
    url.searchParams.delete("aiTask");
    url.searchParams.delete("aiTaskView");
    setTaskCard(null);
    if (id) url.searchParams.set("aiWork", String(id)); else url.searchParams.delete("aiWork");
    window.history.replaceState(null, "", url.pathname + url.search);
    setDraftVisible(false); setMobilePanel(Boolean(id));
  }
  function openProposal(requestId: string) {
    if (!selectWork(null)) return;
    setProposalRequestId(requestId);
    setMobilePanel(true);
  }
  function saveFileToLibrary(file: AiAttachment) {
    if (!conversationId || !canSaveToLibrary || sendBlocked || !selectWork(null)) return;
    setFileProposal({ chatId: conversationId, requestId: crypto.randomUUID(), card: {
      domain: "library", title: "Lưu vào thư viện", data: { action: "save", fileId: file.id },
    } });
    setMobilePanel(true);
  }
  function openTask(id: number, card: AiTaskCard | null = null) {
    if (documentLocked) { setError("Lưu tài liệu trước khi mở công việc."); return; }
    if (!taskGuard.current()) return;
    setProposalRequestId(null); setFileProposal(null);
    const url = new URL(window.location.href);
    url.searchParams.set("aiTask", String(id));
    url.searchParams.delete("aiWork");
    if (card?.readOnly) url.searchParams.set("aiTaskView", "1");
    else url.searchParams.delete("aiTaskView");
    window.history.replaceState(null, "", url.pathname + url.search);
    setTaskCard(card); setDocument(null); setDraftVisible(false);
    setPanelExpanded(false); setMobilePanel(true);
  }
  const configured = settings.hasKey && Boolean(settings.model) && settings.enabled;
  const router = useRouter();
  const form = useForm<z.infer<typeof schema>>({ resolver: zodResolver(schema), defaultValues: { message: "", job: "GENERAL" } });
  const [attachments, setAttachments] = useState<AiAttachment[]>([]);
  const [selectedLibraryFile, setSelectedLibraryFile] = useState<SelectedLibraryFile | null>(null);
  const [historyDate, setHistoryDate] = useState(() => Date.now());
  useEffect(() => { const timer = setInterval(() => setHistoryDate(Date.now()), 60000); return () => clearInterval(timer); }, []);
  const [showFiles, setShowFiles] = useState(false);
  const messageInput = useRef<HTMLTextAreaElement>(null);
  const messageValue = useWatch({ control: form.control, name: "message" });
  useEffect(() => {
    const node = messageInput.current; if (!node) return;
    let width = 0;
    const observer = new ResizeObserver(entries => {
      const nextWidth = entries[0]?.contentRect.width ?? 0;
      if (nextWidth <= 0 || nextWidth === width) return;
      width = nextWidth; node.style.height = "auto"; node.style.height = `${Math.min(node.scrollHeight, 144)}px`;
    });
    observer.observe(node); return () => observer.disconnect();
  }, []);
  useEffect(() => { const node = messageInput.current; if (node) { node.style.height = "auto"; node.style.height = `${Math.min(node.scrollHeight, 144)}px`; } }, [messageValue]);
  const [conversationFiles, setConversationFiles] = useState<AiAttachment[]>([]);
  const [uploading, setUploading] = useState(false);
  const attachmentPicker = useRef<AttachmentPickerHandle>(null);
  const log = useRef<HTMLDivElement>(null);
  const followLatest = useRef(true);
  const prepend = useRef<{ height: number; top: number } | null>(null);
  const [showLatest, setShowLatest] = useState(false);
  const [{ messages, nextCursor: messageCursor }, setTranscript] = useState<Transcript>(emptyTranscript);
  const [draft, setDraft] = useState<AiDraft | null>(null);

  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  // Next navigation may open a notification on an already-mounted dashboard.
  const [previousTaskId, setPreviousTaskId] = useState(taskId);
  if (previousTaskId !== taskId && !documentLocked && !saving) {
    setPreviousTaskId(taskId);
    if (taskId) { setProposalRequestId(null); setFileProposal(null); setDocument(null); setMobilePanel(true); }
  }
  const [error, setError] = useState("");
  const beforeNotification = useEffectEvent((event: Event) => {
    if (documentLocked) setError("Lưu tài liệu trước khi mở công việc.");
    if (saving || documentLocked || !taskGuard.current()) event.preventDefault();
  });
  const reopenNotification = useEffectEvent((id: number) => {
    if (taskId === id) {
      setDocument(null); setTaskCard(null); setDraftVisible(false); setMobilePanel(true);
    }
  });
  useEffect(() => {
    const onNotification = (event: Event) => reopenNotification((event as CustomEvent<number>).detail);
    const beforeOpen = (event: Event) => beforeNotification(event);
    window.addEventListener("sdg:before-open-task-notification", beforeOpen);
    window.addEventListener("sdg:open-task-notification", onNotification);
    return () => {
      window.removeEventListener("sdg:before-open-task-notification", beforeOpen);
      window.removeEventListener("sdg:open-task-notification", onNotification);
    };
  }, []);
  const [sendFailure, setSendFailure] = useState<{ question: string; message: string } | null>(null);
  const [pending, start] = useTransition();
  const sending = useRef(false);
  const [failed, setFailed] = useState<{ requestId: string; message: string; conversationId?: number; job: AiJob; attachmentIds: number[]; focusedSupportTaskId?: number; librarySelection?: AiLibrarySelection } | null>(null);
  const [conversationTitle, setConversationTitle] = useState("Chat mới");
  const [historyPinned, setHistoryPinned] = useState(true);
  const [conversationId, setConversationId] = useState<number | null>(null);
  const [chats, setChats] = useState<ChatSummary[]>([]);
  const [chatCursor, setChatCursor] = useState<ChatListCursor | null>(null);
  const [chatLoading, setChatLoading] = useState(true);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState("");
  const historyRequest = useRef(0);
  const [changingHistory, setChangingHistory] = useState(false);
  const historyMutationInFlight = useRef(false);
  const [deleteTarget, setDeleteTarget] = useState<Pick<ChatSummary, "id" | "title"> | null>(null);
  const [deleteError, setDeleteError] = useState("");
  const deleteTrigger = useRef<HTMLButtonElement | null>(null);
  const cancelDelete = useRef<HTMLButtonElement>(null);
  const historyButton = useRef<HTMLButtonElement>(null);
  const historySheet = useRef<HTMLDivElement>(null);
  const [showHistory, setShowHistory] = useState(false);
  const [archivedList, setArchivedList] = useState(false);
  const [archived, setArchived] = useState(false);
  const [running, setRunning] = useState(false);
  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const result = await listAiChats({});
        if (!mounted) return;
        if (!result.success) { setError(result.message); return; }
        setChats(result.chats); setChatCursor(result.nextCursor);
        const chosen = new URLSearchParams(window.location.search).get("aiChat");
        const id = chosen === "new" ? null : chosen && /^\d+$/.test(chosen) ? Number(chosen) : result.chats[0]?.id;
        if (id) {
          const detail = await getAiChat({ id }); if (!mounted) return;
          if (!detail.success) { setError(detail.message); return; }
          setConversationId(id); setConversationFiles(detail.attachments); setConversationTitle(detail.chat.title); rememberChat(id); setTranscript({ messages: detail.messages, nextCursor: detail.nextCursor }); setArchived(detail.chat.archived); setRunning(detail.running);
        }
      } catch { if (mounted) setError("Chưa tải được lịch sử chat. Hãy tải lại danh sách."); }
      finally { if (mounted) setChatLoading(false); }
    })();
    return () => { mounted = false; };
  }, []);
  useEffect(() => {
    if (!running || !conversationId) return;
    let mounted = true;
    const timer = setInterval(() => {
      getAiChat({ id: conversationId }).then(result => {
        if (!mounted) return;
        if (!result.success) { setTranscript(emptyTranscript); setConversationTitle("Cuộc trò chuyện không khả dụng"); setError(result.message); setRunning(false); return; }
        setTranscript(previous => refreshTranscript(previous, { messages: result.messages, nextCursor: result.nextCursor })); setRunning(result.running);
      }).catch(() => { if (mounted) { setError("Chưa tải được trạng thái. Bấm Tải lại hội thoại để kiểm tra."); setRunning(false); } });
    }, 5000);
    return () => { mounted = false; clearInterval(timer); };
  }, [running, conversationId]);
  async function readConversation(id: number, older = false, keepDraft = false, replyRequestId?: string) {
    if (id !== conversationId && documentLocked) { setError("Lưu tài liệu trước khi đổi cuộc chat."); return false; }
    if (id !== conversationId) { setProposalRequestId(null); setFileProposal(null); setDocument(null); }
    setChatLoading(true); setError(""); setSendFailure(null);
    try {
      const result = await getAiChat({ id, ...(older && messageCursor ? { beforeId: messageCursor } : {}) });
      if (!result.success) { setShowFiles(false); setTranscript(emptyTranscript); setSendFailure(null); setConversationId(null); setConversationTitle("Chat mới"); setConversationFiles([]); rememberChat(null); setRunning(false); setArchived(false); setDraft(null); setSelectedLibraryFile(null); setError(result.message); return false; }
      if (older && log.current) prepend.current = { height: log.current.scrollHeight, top: log.current.scrollTop };
      const page = { messages: result.messages, nextCursor: result.nextCursor };
      setTranscript(previous => {
        if (older) return { messages: [...page.messages, ...previous.messages], nextCursor: page.nextCursor };
        return keepDraft && id === conversationId ? refreshTranscript(previous, page) : page;
      });
      setConversationId(id); setConversationFiles(result.attachments); setConversationTitle(result.chat.title); rememberChat(id); setArchived(result.chat.archived); setRunning(result.running);
      if (replyRequestId) {
        const reply = result.messages.find(message => message.role === "assistant" && message.requestId === replyRequestId);
        const proposal = reply?.supportTasks?.find(card => card.requestedAction);
        if (reply?.extensionCard || reply?.workflowProposal || reply?.hrProposal || reply?.libraryProposal) openProposal(replyRequestId);
        else if (proposal) openTask(proposal.id, proposal);
      }
      if (!keepDraft) { setDraft(null); setFailed(null); setSelectedLibraryFile(null); form.reset(); }
      return true;
    } catch { setError("Chưa tải được hội thoại. Nội dung đang nhập vẫn được giữ."); }
    finally { setChatLoading(false); }
  }
  const restoreHistory = useEffectEvent(() => {
    const chosen = new URLSearchParams(window.location.search).get("aiChat");
    if (!chosen || (chosen === "new" ? conversationId === null : Number(chosen) === conversationId)) return;
    if (saving || documentLocked || uploading || attachments.length || selectedLibraryFile || pending || running || chatLoading || changingHistory || draft || form.getValues("message").trim()) {
      rememberChat(conversationId);
      return;
    }
    if (chosen === "new") { setSendFailure(null); setConversationId(null); setConversationTitle("Chat mới"); setConversationFiles([]); setTranscript(emptyTranscript); setArchived(false); setFailed(null); setError(""); }
    else if (/^\d+$/.test(chosen)) void readConversation(Number(chosen));
  });
  useEffect(() => {
    const onPopState = () => restoreHistory();
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);
  async function loadChats(archive = archivedList, more = false) {
    const request = ++historyRequest.current;
    setHistoryLoading(true); setHistoryError("");
    try {
      const result = await listAiChats({ archived: archive, ...(more && chatCursor ? { cursor: chatCursor } : {}) });
      if (request !== historyRequest.current) return;
      if (!result.success) { setChats([]); setChatCursor(null); setHistoryError(result.message); return; }
      setChats(old => more ? [...new Map([...old, ...result.chats].map(chat => [chat.id, chat])).values()]
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt) || b.id - a.id) : result.chats); setChatCursor(result.nextCursor); setArchivedList(archive);
    } catch { if (request === historyRequest.current) setHistoryError("Chưa tải được lịch sử. Hãy thử lại."); }
    finally { if (request === historyRequest.current) setHistoryLoading(false); }
  }
  async function archiveCurrent(nextArchived: boolean, id = conversationId) {
    if (documentLocked || !id || historyMutationInFlight.current || pending || running || chatLoading || draft) return;
    historyMutationInFlight.current = true; setChangingHistory(true); setError("");
    try {
      const result = await archiveAiChat({ id, archived: nextArchived });
      if (!result.success) { setError(result.message); return; }
      if (id === conversationId) setArchived(nextArchived);
      // Refreshing the history list must not keep the composer locked.
      void loadChats(archivedList);
    } catch { setError("Chưa xác nhận được trạng thái lưu trữ. Hãy thử lại hoặc tải lại hội thoại."); }
    finally { historyMutationInFlight.current = false; setChangingHistory(false); }
  }
  function startNewChat() {
    changeWork(null);
    rememberChat(null);
    setConversationId(null);
    setConversationTitle("Chat mới");
    setConversationFiles([]);
    setShowFiles(false);
    setTranscript(emptyTranscript);
    setSelectedLibraryFile(null);
    setSendFailure(null);
    setFailed(null);
    setError("");
    setArchived(false);
    setRunning(false);
    setIssuedCredentials(null);
    form.reset();
  }
  function requestDelete(chat: Pick<ChatSummary, "id" | "title">, trigger: HTMLButtonElement | null) {
    if (chat.id === conversationId && !taskGuard.current()) return;
    deleteTrigger.current = trigger;
    setDeleteError("");
    setDeleteTarget(chat);
  }
  async function confirmDelete() {
    if (!deleteTarget || historyMutationInFlight.current) return;
    historyMutationInFlight.current = true;
    setChangingHistory(true);
    setDeleteError("");
    try {
      const result = await deleteAiChat({ id: deleteTarget.id });
      if (!result.success) { setDeleteError(result.message); return; }
      // An older history response can still contain the deleted chat.
      historyRequest.current++;
      setHistoryLoading(false);
      setChats(old => old.filter(chat => chat.id !== deleteTarget.id));
      if (chatCursor && chats.length === 1 && chats[0].id === deleteTarget.id) void loadChats(archivedList);
      if (deleteTarget.id === conversationId) {
        startNewChat();
        setShowHistory(false);
      }
      setDeleteTarget(null);
      if (result.warning) toast.warning(result.warning);
      else toast.success("Đã xóa cuộc chat.");
    } catch {
      setDeleteError("Chưa xác nhận được kết quả. Hãy tải lại lịch sử để kiểm tra.");
    } finally {
      historyMutationInFlight.current = false;
      setChangingHistory(false);
    }
  }
  const [works, setWorks] = useState<AiWorkView[]>([]);
  const [workError, setWorkError] = useState("");
  const [workLoading, setWorkLoading] = useState(true);
  const [cursor, setCursor] = useState<number | null>(null);
  const mergeWorks = (incoming: AiWorkView[]) => setWorks(old => {
    const merged = new Map(old.map(work => [work.id, work]));
    for (const work of incoming) {
      const previous = merged.get(work.id);
      if (!previous || previous.updatedAt <= work.updatedAt) merged.set(work.id, work);
    }
    return [...merged.values()].sort((a, b) => b.id - a.id);
  });
  useEffect(() => {
    let mounted = true;
    listAiWorks({}).then(result => {
      if (!mounted) return;
      if (result.success) { mergeWorks(result.works); setCursor(result.nextCursor); }
      else setWorkError(result.message);
    }).catch(() => { if (mounted) setWorkError("Chưa tải được công việc đã lưu. Hãy tải lại danh sách."); })
      .finally(() => { if (mounted) setWorkLoading(false); });
    return () => { mounted = false; };
  }, []);
  async function loadWorks(more = false) {
    setWorkLoading(true); setWorkError("");
    try {
      const result = await listAiWorks(more && cursor ? { beforeId: cursor } : {});
      if (result.success) { mergeWorks(result.works); setCursor(result.nextCursor); }
      else { setWorks([]); setWorkError(result.message); }
    } catch { setWorkError("Chưa tải được công việc đã lưu. Hãy tải lại danh sách."); }
    finally { setWorkLoading(false); }
  }
  const selectedWork = works.find(work => work.id === selectedWorkId);
  const proposalMessage = proposalRequestId
    ? messages.find(message => message.role === "assistant" && message.requestId === proposalRequestId && (message.extensionCard || message.workflowProposal || message.hrProposal || message.libraryProposal))
    : undefined;
  const directProposal = fileProposal?.chatId === conversationId ? fileProposal : null;
  const extensionCard = directProposal?.card ?? proposalMessage?.extensionCard;
  const extensionRequest = directProposal?.requestId ?? proposalRequestId;
  const proposalArea = isSavedPayment(proposalMessage) ? "Đề nghị thanh toán" : extensionCard ? extensionCard.title : proposalMessage?.libraryProposal ? "Báo cáo tuần" : proposalMessage?.hrProposal ? "Nhân sự" : "Quy trình";
  const showDraft = Boolean(draft && draftVisible);
  const showTask = Boolean(taskId) && !document && !saving;
  const hasPanel = Boolean(document || proposalMessage || directProposal) || showTask || showDraft || Boolean(selectedWorkId);
  useEffect(() => {
    if (!selectedWorkId) return;
    let active = true;
    getAiWork({ id: selectedWorkId }).then(result => {
      if (!active) return;
      if (result.success) mergeWorks([result.work]);
      else { setWorks(old => old.filter(work => work.id !== selectedWorkId)); setWorkError(result.message); }
    }).catch(() => { if (active) setWorkError("Chưa tải được công việc. Hãy tải lại danh sách."); });
    return () => { active = false; };
  }, [selectedWorkId]);
  function updateReadingPosition() {
    const node = log.current;
    if (!node?.clientHeight) return;
    followLatest.current = node.scrollHeight - node.scrollTop - node.clientHeight < 48;
    setShowLatest(!followLatest.current);
  }
  useEffect(() => {
    const node = log.current;
    if (!node) return;
    // Tabs stay mounted while hidden. Restore the tail when their scroll area becomes visible again.
    const observer = new ResizeObserver(() => {
      if (!node.clientHeight) return;
      if (followLatest.current) node.scrollTop = node.scrollHeight;
      updateReadingPosition();
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  useLayoutEffect(() => {
    followLatest.current = true;
    prepend.current = null;
  }, [conversationId]);
  useLayoutEffect(() => {
    const node = log.current;
    if (!node?.clientHeight) return;
    if (prepend.current) {
      node.scrollTop = prepend.current.top + node.scrollHeight - prepend.current.height;
      prepend.current = null;
    } else if (followLatest.current) {
      node.scrollTop = node.scrollHeight;
    }
    updateReadingPosition();
  }, [messages, pending, sendFailure, conversationId, mobilePanel, hasPanel, panelExpanded]);
  const sendBlocked = saving || documentLocked || uploading || pending || Boolean(draft) || chatLoading || changingHistory || running || archived;
  const sendMessage = ({ message: typed, job }: z.infer<typeof schema>, selected = selectedLibraryFile, fromDesk = false) => {
    if (sendBlocked || sending.current) return;
    const message = selected ? [`Tôi chọn tệp “${selected.title}”.`, typed.trim()].filter(Boolean).join("\n") : typed;
    if (message.length > AI_LIMITS.chat.messageChars) {
      form.setError("message", { message: "Tin nhắn kèm tên tệp vượt giới hạn ký tự. Hãy rút ngắn nội dung rồi gửi lại." });
      return;
    }
    const librarySelection = selected ? { messageId: selected.messageId, documentId: selected.documentId } : undefined;
    // A transport failure keeps its id; resubmission cannot charge for the same request twice.
    const attachmentIds = attachments.map(f => f.id).sort((a,b) => a-b);
    // Người hỏi từ Bàn làm việc không thấy phiếu đang mở trong khung chat.
    const focusedSupportTaskId = !fromDesk && !selected && showTask && taskId ? taskId : undefined;
    const request = failed?.message === message && failed.job === job && failed.focusedSupportTaskId === focusedSupportTaskId
      && failed.librarySelection?.messageId === librarySelection?.messageId && failed.librarySelection?.documentId === librarySelection?.documentId
      && JSON.stringify(failed.attachmentIds) === JSON.stringify(attachmentIds)
      ? failed
      : { requestId: crypto.randomUUID(), message, job, attachmentIds, focusedSupportTaskId, librarySelection, ...(conversationId ? { conversationId } : {}) };
    sending.current = true;
    setError(""); setSendFailure(null);
    start(async () => {
      try {
        const result = await askAi(request);
        setFailed(null);
        if ("conversationId" in result && result.conversationId) {
          setConversationId(result.conversationId); rememberChat(result.conversationId);
          setAttachments([]);
          if (!await readConversation(result.conversationId, false, true, request.requestId)) return;
          await loadChats(archivedList);
        }
        if (!result.success) {
          // Saved failures are already rendered from the conversation; do not repeat below the composer.
          if (!("conversationId" in result && result.conversationId)) setSendFailure({ question: message, message: result.message });
          return;
        }
        setSelectedLibraryFile(null);
        if (result.draft?.kind === "support-ticket" && result.draft.acceptanceChoices?.length) {
          setDraft(null);
          setMobilePanel(false);
          form.reset({ message: "", job });
          return;
        }
        setDraft(result.draft);
        if (result.draft) { selectWork(null); setDraftVisible(true); setMobilePanel(true); }
        if ("work" in result && result.work) { mergeWorks([result.work]); selectWork(result.work.id); }
        form.reset({ message: "", job });
      } catch {
        setFailed(request);
        setSendFailure({ question: message, message: "Mất kết nối. Nội dung đã nhập vẫn được giữ; gửi lại sẽ kiểm tra yêu cầu cũ trước khi gọi AI." });
      } finally {
        sending.current = false;
      }
    });
  };
  const submit = (event: FormEvent<HTMLFormElement>) => {
    if (selectedLibraryFile && !form.getValues("message").trim()) {
      event.preventDefault();
      sendMessage(form.getValues());
    } else void form.handleSubmit(values => sendMessage(values))(event);
  };
  function chooseLibraryFile(selection: SelectedLibraryFile, review: boolean) {
    if (sendBlocked || sending.current) return;
    setSelectedLibraryFile(selection);
    form.clearErrors("message");
    if (review) {
      setMobilePanel(false);
      requestAnimationFrame(() => form.setFocus("message"));
    } else {
      followLatest.current = true;
      sendMessage(form.getValues(), selection);
    }
  }
  function chooseSupportTarget(target: SupportTarget, source: Message, review: boolean) {
    const recipient = `${target.name} (${target.code})${target.position ? ` — ${target.position}` : ""}${target.department ? `, ${target.department}` : ""}`;
    const origin = source.id ? ` ở tin nhắn #${source.id}` : "";
    const choice = `Chọn ${target.kind === "people" ? "người" : "phòng"} tiếp nhận: ${recipient}. Soạn phiếu giao việc theo lựa chọn${origin}.`;
    const existing = form.getValues("message").trim();
    form.setValue("message", existing ? `${existing}\n${choice}` : choice, { shouldValidate: true });
    if (review || existing || attachments.length) {
      setMobilePanel(false);
      requestAnimationFrame(() => form.setFocus("message"));
      return;
    }
    void form.handleSubmit(values => sendMessage(values))();
  }
  function saved(id: number) {
    const inventoryKind = draft?.kind === "inventory-item" ? draft.inventoryKind : draft?.kind === "inventory-transaction" ? draft.row.loai_vat_tu.hang_muc : null;
    const href = inventoryKind ? `/inventory?kind=${inventoryKind}&item=${id}` : draft?.kind === "asset" ? `/assets?asset=${id}` : "/locations";
    const content = draft?.kind === "support-ticket" ? "Đã gửi phiếu giao việc." : draft?.kind === "inventory-item" ? "Đã lưu mặt hàng vật tư." : draft?.kind === "inventory-transaction" ? "Đã ghi nhận giao dịch vật tư." : draft?.kind === "asset" ? "Đã lưu hồ sơ tài sản." : "Đã lưu vị trí.";
    const support = draft?.kind === "support-ticket";
    setTranscript(old => ({ ...old, messages: [...old.messages, { role: "assistant", content, ...(support ? { createdTaskId: id } : { href }) }] }));
    setSaving(false); setEditing(false); setDraft(null); setPanelExpanded(false); router.refresh();
    if (support) openTask(id);
  }
  const workBoard = <section id="ai-work-board" aria-label="Công việc AI đã lưu" className="min-w-0 space-y-3 rounded-xl border bg-card p-4">
        <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-semibold">Công việc AI</h3><Button variant="ghost" size="sm" disabled={workLoading} onClick={() => loadWorks()}>Tải lại danh sách</Button></div>
        <p className="text-xs text-muted-foreground">Bảng chờ duyệt và kết quả được lưu theo tài khoản. Chat mới không xóa các công việc này.</p>
        {workLoading && <p role="status" className="text-sm text-muted-foreground">Đang tải công việc…</p>}
        {workError && <p role="alert" className="text-sm text-destructive">{workError}</p>}
        {!workLoading && !workError && !works.length && <p className="text-sm text-muted-foreground">Chưa có công việc.</p>}
        <div className="divide-y">{works.map(work => <Button key={work.id} variant="ghost" className="h-auto min-h-14 w-full justify-between gap-3 rounded-none py-3 text-left whitespace-normal" onClick={() => { selectWork(work.id); openAssistant(); }}><span className="min-w-0"><span className="block font-medium">{work.kind === "NHAP_VAT_TU" ? "Ghi nhận hàng vừa mua" : "Khấu hao mặc định loại tài sản"}</span><span className="block text-xs text-muted-foreground">{work.kind === "NHAP_VAT_TU" ? `${work.snapshot.rows.length} mặt hàng` : `${work.snapshot.months} tháng · ${work.snapshot.rows.length} loại`} · {new Date(work.createdAt).toLocaleString("vi-VN")}</span></span><AiWorkStatus status={work.status} /></Button>)}</div>
        {cursor && <Button variant="outline" disabled={workLoading} onClick={() => loadWorks(true)}>Xem công việc trước</Button>}
      </section>;
  const historyBusy = saving || documentLocked || uploading || attachments.length > 0 || pending || chatLoading || changingHistory || Boolean(draft) || running;
  const onRenamed = (id: number, title: string) => {
    setChats(old => old.map(chat => chat.id === id ? { ...chat, title } : chat));
    if (id === conversationId) setConversationTitle(title);
    void loadChats();
  };
  const dayKey = (date: Date) => new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Ho_Chi_Minh" }).format(date);
  const today = dayKey(new Date(historyDate)), yesterday = dayKey(new Date(historyDate - 86400000));
  const group = (date: string) => dayKey(new Date(date)) === today ? "Hôm nay" : dayKey(new Date(date)) === yesterday ? "Hôm qua" : "Trước đó";
  const historyContent = (
      <div className="space-y-3 p-3">
      <div className="space-y-2" aria-label="Danh sách hội thoại">
        <div className="flex items-center gap-1"><Button variant={!archivedList ? "secondary" : "ghost"} className="min-h-10" disabled={historyLoading} onClick={() => loadChats(false)}>Đang mở</Button><Button variant={archivedList ? "secondary" : "ghost"} className="min-h-10" disabled={historyLoading} onClick={() => loadChats(true)}>Đã lưu trữ</Button><Button variant="ghost" size="icon" className="ml-auto size-10 shrink-0" aria-label="Tải lại danh sách hội thoại" disabled={historyLoading} onClick={() => loadChats()}><RefreshCw className="size-4" aria-hidden="true" /></Button></div>
        {historyLoading && <p role="status" className="text-sm text-muted-foreground">Đang tải lịch sử…</p>}
        {historyError && <div role="alert" className="text-sm text-destructive">{historyError}<Button variant="ghost" className="ml-2 min-h-10" disabled={historyLoading} onClick={() => loadChats()}>Thử lại</Button></div>}
        {!chats.length && !historyLoading && <p className="text-sm text-muted-foreground">Chưa có hội thoại trong danh sách này.</p>}
        <div className="space-y-1">{chats.map((chat, index) => <Fragment key={chat.id}>
          {(index === 0 || group(chats[index - 1].updatedAt) !== group(chat.updatedAt)) && <h4 className="px-2 pt-3 pb-1 text-xs font-medium text-muted-foreground">{group(chat.updatedAt)}</h4>}
          <div className={cn("flex min-w-0 items-center rounded-lg", chat.id === conversationId && "bg-secondary")}>
            <Button variant="ghost" aria-current={chat.id === conversationId ? "page" : undefined} title={chat.title} className="h-auto min-h-11 min-w-0 flex-1 justify-start px-2 py-2 text-left" disabled={historyBusy} onClick={async () => { if (await readConversation(chat.id)) { setShowHistory(false); setShowFiles(false); selectWork(null); } }}><span className="truncate font-medium">{chat.title}</span></Button>
            <AiChatActions chat={chat} disabled={historyBusy} deleteDisabled={chat.id === conversationId ? historyBusy : chatLoading || changingHistory}
              onArchive={() => archiveCurrent(!chat.archived, chat.id)} onDelete={requestDelete} onRenamed={onRenamed} />
          </div>
        </Fragment>)}</div>
        {chatCursor && <Button variant="outline" disabled={historyLoading} onClick={() => loadChats(archivedList, true)}>Xem thêm hội thoại</Button>}
      </div>
      </div>
  );
  const desktopHistoryVisible = historyPinned && !hasPanel;
  const panelControls = <div className="flex shrink-0 gap-1">
    <Button variant="ghost" size="icon" className="size-10" aria-label={panelExpanded ? "Thu nhỏ bảng" : "Mở rộng bảng"} onClick={togglePanelSize}>
      {panelExpanded ? <Minimize2 className="size-4" /> : <Maximize2 className="size-4" />}
    </Button>
    <Button variant="ghost" size="icon" className="size-10" aria-label={document ? "Đóng tài liệu" : proposalMessage ? `Đóng đề xuất ${proposalArea.toLocaleLowerCase("vi")}` : "Đóng bảng công việc"} disabled={saving || documentLocked} onClick={() => {
      if (document) { setDocument(null); setMobilePanel(false); }
      else { selectWork(null); setDraftVisible(false); }
      setPanelExpanded(false);
    }}><X className="size-4" /></Button>
  </div>;
  const assistant = <div className="flex h-full min-h-0 min-w-0 gap-3">
    <aside aria-label="Lịch sử hội thoại" className={cn("hidden min-h-0 w-64 shrink-0 flex-col overflow-hidden rounded-xl border bg-card", desktopHistoryVisible && "lg:flex")}>
      <div className="flex min-h-14 shrink-0 items-center justify-between gap-2 border-b px-3"><h3 className="text-sm font-semibold">Lịch sử chat</h3><Button variant="ghost" size="icon" className="size-10" aria-label="Thu gọn lịch sử" onClick={() => setHistoryPinned(false)}><X className="size-4" /></Button></div>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">{historyContent}</div>
    </aside>
    <section className="flex h-full min-h-0 min-w-0 flex-1 flex-col overflow-hidden rounded-xl border bg-card" aria-label="Trợ lý AI">
    <div className="flex min-h-11 shrink-0 items-center gap-2 border-b px-3 py-1">
      <Button ref={historyButton} variant="ghost" size="icon" className="size-10 shrink-0 lg:hidden" aria-label="Lịch sử chat" aria-expanded={showHistory} onClick={() => { setShowHistory(true); void loadChats(); }}><History className="size-4" /></Button>
      <Button variant="ghost" size="icon" className="hidden size-10 shrink-0 lg:inline-flex" disabled={documentLocked} aria-label="Lịch sử chat" title="Lịch sử chat" aria-expanded={desktopHistoryVisible} onClick={() => { if (desktopHistoryVisible) setHistoryPinned(false); else { selectWork(null); setDraftVisible(false); setHistoryPinned(true); void loadChats(); } }}><History className="size-4" /></Button>
      <h2 className="min-w-0 flex-1 truncate text-sm font-semibold" title={conversationTitle}>{conversationTitle}</h2>
      {conversationFiles.length > 0 && <Button type="button" variant={showFiles ? "secondary" : "ghost"} className="min-h-10 shrink-0 px-2" aria-label={`Tệp trong cuộc chat (${conversationFiles.length})`} aria-expanded={showFiles} aria-controls="ai-conversation-files" onClick={() => setShowFiles(value => !value)}><Paperclip aria-hidden="true" className="size-4" /><span className="hidden sm:inline">Tệp</span><span>{conversationFiles.length}</span></Button>}
      {conversationId && <AiChatActions label="Thao tác cuộc chat" chat={{ id: conversationId, title: conversationTitle, archived }} disabled={historyBusy} onArchive={() => archiveCurrent(!archived)} onDelete={requestDelete} onRenamed={onRenamed} onRefresh={() => readConversation(conversationId, false, true)} />}
      <Button variant="ghost" className="min-h-10 shrink-0" disabled={saving || documentLocked || uploading || attachments.length > 0 || pending || Boolean(draft) || chatLoading || changingHistory || running} onClick={() => { if (taskGuard.current()) startNewChat(); }}><MessageSquarePlus className="size-4" /><span className="hidden sm:inline">Chat mới</span><span className="sr-only sm:hidden">Chat mới</span></Button>
    </div>
    <Sheet open={showHistory} onOpenChange={setShowHistory}><SheetContent ref={historySheet} side="left" className="w-[min(24rem,95vw)] overflow-y-auto [&>button]:inline-flex [&>button]:size-10 [&>button]:items-center [&>button]:justify-center" onCloseAutoFocus={event => { event.preventDefault(); historyButton.current?.focus(); }}>
      <SheetHeader><SheetTitle>Lịch sử chat</SheetTitle><SheetDescription>Hội thoại riêng của bạn.</SheetDescription></SheetHeader>
      {historyContent}
    </SheetContent></Sheet>
    <Dialog open={deleteTarget !== null} onOpenChange={open => { if (!open && !historyMutationInFlight.current) setDeleteTarget(null); }}>
      <DialogContent role="alertdialog" className="max-h-[85vh] overflow-y-auto sm:max-w-md" showCloseButton={false}
        onOpenAutoFocus={event => { event.preventDefault(); cancelDelete.current?.focus(); }}
        onCloseAutoFocus={event => {
          event.preventDefault();
          if (deleteTrigger.current?.isConnected) deleteTrigger.current.focus();
          else if (showHistory) historySheet.current?.querySelector<HTMLButtonElement>("button:not(:disabled)")?.focus();
          else messageInput.current?.focus();
        }}>
        <DialogHeader>
          <DialogTitle>Xóa cuộc chat</DialogTitle>
          <DialogDescription className="break-words">Toàn bộ tin nhắn và tệp riêng trong cuộc chat “{deleteTarget?.title}” sẽ bị xóa vĩnh viễn.</DialogDescription>
        </DialogHeader>
        {deleteError && <p role="alert" className="text-sm text-destructive">{deleteError}</p>}
        <div className="flex justify-end gap-2">
          <Button ref={cancelDelete} className="min-h-10" variant="outline" disabled={changingHistory} onClick={() => setDeleteTarget(null)}>Hủy</Button>
          <Button className="min-h-10" variant="destructive" disabled={changingHistory} onClick={confirmDelete}>
            {changingHistory && <Loader2 aria-hidden="true" className="size-4 animate-spin" />}{changingHistory ? "Đang xóa…" : "Xóa vĩnh viễn"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
    {showFiles && conversationFiles.length > 0 && <div id="ai-conversation-files" role="region" aria-label="Tệp trong cuộc chat" className="max-h-40 shrink-0 overflow-y-auto border-b px-4 py-3"><AiFileLinks files={conversationFiles} onOpen={openDocument} onSave={canSaveToLibrary && !sendBlocked ? saveFileToLibrary : undefined} /></div>}
    <div className="shrink-0 px-4 text-xs text-muted-foreground">
      {chatLoading && <p role="status" className="text-sm text-muted-foreground">Đang tải hội thoại…</p>}
      {running && <p role="status" className="text-sm text-muted-foreground">Một yêu cầu trong chat đang xử lý; trạng thái sẽ tự cập nhật.</p>}
    </div>
    {hasPanel && <div className="flex shrink-0 gap-2 border-b p-2 xl:hidden" aria-label="Vùng làm việc AI">
      <Button variant={!mobilePanel ? "secondary" : "ghost"} aria-pressed={!mobilePanel} onClick={() => setMobilePanel(false)}>Trao đổi</Button>
      <Button variant={mobilePanel ? "secondary" : "ghost"} aria-pressed={mobilePanel} onClick={() => setMobilePanel(true)}>{document ? "Tài liệu" : proposalMessage ? proposalArea : "Bảng công việc"}</Button>
    </div>}
    <div className={cn("grid min-h-0 flex-1 grid-rows-[minmax(0,1fr)] [&:has([data-resizing])_iframe]:pointer-events-none", hasPanel && "xl:grid-cols-[var(--chat-width,35%)_0.625rem_minmax(0,1fr)]")}>
    <div id="ai-chat-pane" className={cn("flex min-h-0 min-w-0 flex-col", hasPanel && mobilePanel && "hidden xl:flex", hasPanel && panelExpanded && "xl:invisible")}>
      {!configured && <div className="flex shrink-0 items-center justify-between gap-2 border-b px-3 py-1">
        <p className="text-xs text-muted-foreground">{settings.enabled ? "Chưa kết nối AI mặc định." : "Kết nối AI mặc định đang tạm dừng."} Tác vụ có kết nối riêng vẫn dùng được.</p>
        <Button variant="ghost" size="icon" className="size-10 shrink-0" aria-label="Kiểm tra lại kết nối" title="Kiểm tra lại kết nối" onClick={() => router.refresh()}><RefreshCw className="size-4" /></Button>
      </div>}
      <div className="relative min-h-0 flex-1">
      <div ref={log} onScroll={updateReadingPosition} role="log" aria-label="Nội dung trao đổi với AI" aria-live="polite" className="h-full space-y-4 overflow-y-auto overscroll-contain [overflow-anchor:none] p-4 sm:p-5">
        {messageCursor && conversationId && <Button variant="outline" disabled={chatLoading || pending} onClick={() => readConversation(conversationId, true, true)}>Xem tin nhắn trước</Button>}

        {messages.map((m, i) => {
          // Các lượt cũ có thể lưu cả kết quả tra người nhận ticket khi AI đang thiết kế quy trình.
          const supportTargets = m.libraryProposal || m.hrProposal || m.workflowProposal || m.workflowLinks?.length ? undefined : m.supportTargets;
          const ticketDraft = m.libraryProposal || m.hrProposal || m.workflowProposal ? undefined : m.supportTaskDraft;
          const reviewTarget = Boolean(proposalMessage || i !== messages.length - 1 || messageValue?.trim() || attachments.length || selectedLibraryFile);
          const messageId = m.id;
          const answer = m.extensionResult?.message ?? (m.libraryResult ? `Đã tạo báo cáo ${m.libraryResult.title}.` : m.content);
          return <div key={m.id ?? `local-${i}`} className={cn("w-fit max-w-full rounded-xl p-3 text-sm", m.role === "user" ? "ml-auto bg-primary/10" : "mr-auto bg-muted/60")}><p className="mb-1 text-xs font-medium text-muted-foreground">{m.role === "user" ? "Bạn" : m.status === "LOI" || m.status === "GIAN_DOAN" ? "Thông báo hệ thống" : "Trợ lý"}</p>{m.attachments && m.attachments.length > 0 && <AiFileLinks files={m.attachments} onOpen={openDocument} onSave={canSaveToLibrary && !sendBlocked ? saveFileToLibrary : undefined} />}<div className="max-w-[72ch] leading-relaxed">{m.status === "LOI" || m.status === "GIAN_DOAN" ? <AiChatFailure message={m.content} status={m.status} /> : <AiMessageText text={answer || (m.status === "DANG_XU_LY" ? "Đang xử lý…" : "")} />}</div>{m.tables && <AiDataTables tables={m.tables} />}{m.resultLists?.map((list, index) => <div key={index} className="mt-3 rounded-lg border p-3"><p className="mb-2 text-xs font-medium">{list.label} · Thứ tự tham chiếu</p><ol className="max-h-40 list-decimal space-y-1 overflow-y-auto pl-5">{list.items.map((label, position) => <li key={position} className="break-words text-sm">{label}</li>)}</ol></div>)}{m.workflowLinks?.length ? <AiWorkflowLinks links={m.workflowLinks} returnHref={taskReturnHref} /> : null}
          {m.hrLinks?.length ? <AiHrLinks links={m.hrLinks} /> : null}
          {m.libraryLinks?.length && !m.libraryProposal ? <AiLibraryLinks links={m.libraryLinks} disabled={sendBlocked}
            onChoose={messageId && !archived ? (documentId, title) => chooseLibraryFile({ messageId, documentId, title }, reviewTarget || hasPanel) : undefined} /> : null}
          {m.libraryProposal && m.requestId && <div className="mt-2 flex flex-wrap items-center gap-2">
            {m.libraryResult && <Button asChild className="min-h-10" variant="outline">
              <Link href={`/documents/${m.libraryResult.id}`}>Mở báo cáo mới</Link>
            </Button>}
            <Button type="button" variant={m.libraryResult ? "ghost" : "outline"} className="min-h-10"
              disabled={pending || saving || Boolean(draft)} onClick={() => openProposal(m.requestId!)}>
              {m.libraryResult ? "Xem thay đổi" : "Xem bản sao báo cáo"}
            </Button>
          </div>}
          {m.extensionCard && m.requestId && <Button type="button" variant="outline" className="mt-2 min-h-10" disabled={pending || saving || Boolean(draft)} onClick={() => openProposal(m.requestId!)}>{isSavedPayment(m) ? "Mở phiếu" : m.extensionResult ? "Xem kết quả" : "Xem chi tiết"}</Button>}
          {m.hrProposal && m.requestId && <div className="mt-2">
            {m.hrResult && <p className="mb-1 text-sm font-medium">{m.hrResult.message}</p>}
            <Button type="button" className="min-h-10" variant="outline" disabled={pending || saving || Boolean(draft)} onClick={() => openProposal(m.requestId!)}>
              {m.hrResult ? "Xem kết quả nhân sự" : `Xem đề xuất · ${m.hrProposal.label}`}
            </Button>
          </div>}
          {m.workflowProposal && m.requestId && <div className="mt-2">
            {m.workflowResult && <p className="mb-1 text-sm font-medium">{m.workflowResult.message}</p>}
            <Button type="button" className="min-h-10" variant="outline" disabled={pending || saving || Boolean(draft)} onClick={() => openProposal(m.requestId!)}>
              {m.workflowResult ? "Xem kết quả" : `Xem đề xuất · ${workflowProposalLabel(m.workflowProposal)}`}
            </Button>
          </div>}
          {m.supportTasks?.length ? <AiTaskLinks tasks={m.supportTasks} onOpen={card => openTask(card.id, card)} /> : null}{m.createdTaskId && <Button variant="outline" className="mt-2" onClick={() => openTask(m.createdTaskId!)}>Mở công việc</Button>}{supportTargets && supportTargets.length > 0 && <div className="mt-3 space-y-2 rounded-lg border p-3" aria-label="Người và phòng tiếp nhận"><p className="text-sm font-medium">Người hoặc phòng nhận việc</p><ul className="max-h-72 space-y-2 overflow-y-auto">{Array.from(new Map(supportTargets.map(target => [`${target.kind}:${target.id}`, target])).values()).map(target => <li key={`${target.kind}:${target.id}`} className="flex flex-wrap items-center justify-between gap-2 border-b pb-2 last:border-0 last:pb-0"><div className="min-w-0 flex-1 basis-48"><p className="break-words font-medium">{target.name} <span className="font-normal text-muted-foreground">· {target.code}</span></p><p className="break-words text-xs text-muted-foreground">{[target.position, target.department].filter(Boolean).join(" · ") || (target.kind === "departments" ? "Phòng ban" : "Nhân viên")}</p>{!target.canReceive && <p className="mt-1 text-xs text-muted-foreground">{target.unavailableReason ?? "Chưa đủ điều kiện tiếp nhận."}</p>}</div><Button type="button" variant="outline" className="min-h-10 shrink-0" aria-label={`Chọn ${target.name} (${target.code})`} disabled={!target.canReceive || pending || uploading || chatLoading || changingHistory || running || archived || Boolean(draft) || !settings.hasKey || !settings.enabled} onClick={() => chooseSupportTarget(target, m, reviewTarget)}>Chọn</Button></li>)}</ul>{reviewTarget && <p className="text-xs text-muted-foreground">Bạn có thể xem lại lựa chọn trong ô soạn trước khi gửi.</p>}</div>}{m.contextTruncated && <p className="mt-2 text-xs text-muted-foreground">Lượt này chỉ dùng phần lịch sử gần đây; hãy nhắc lại đối tượng nếu cần.</p>}{ticketDraft?.acceptanceChoices?.length && !m.createdTaskId ? <SupportDraftChoices draft={ticketDraft} disabled={pending || saving || archived || Boolean(draft)} onOpen={next => {setDraft(supportDraft(next));selectWork(null);setDraftVisible(true);setMobilePanel(true);}} /> : null}{ticketDraft && <Button variant="outline" className="mt-2 min-h-10" disabled={pending || Boolean(draft)} onClick={()=>{setDraft(supportDraft(ticketDraft));selectWork(null);setDraftVisible(true);setMobilePanel(true);}}>Mở phiếu giao việc</Button>}{m.draft && !m.supportTaskDraft && !m.hrProposal && <p className="mt-2 text-xs text-muted-foreground">Bản nháp chưa lưu.</p>}{(m.status === "LOI" || m.status === "GIAN_DOAN") && aiChatFeedback(m.content, m.status).canEdit && <Button variant="outline" className="mt-2 min-h-10" disabled={pending || chatLoading || Boolean(draft) || archived} onClick={() => { const question = messages.find(q => q.requestId === m.requestId && q.role === "user"); if (question) { form.setValue("message", question.content); setFailed(null); form.setFocus("message"); } }}>Chỉnh lại yêu cầu</Button>}{m.workId && <Button variant="outline" className="mt-2 min-h-10" onClick={async () => { try { const result = await getAiWork({ id: m.workId }); if (result.success) { mergeWorks([result.work]); selectWork(result.work.id); } else setError(result.message); } catch { setError("Chưa tải được công việc."); } }}>Xem công việc đã lập</Button>}{m.href && <Link className="mt-2 inline-flex min-h-10 items-center font-medium text-primary underline underline-offset-4" href={m.href}>Mở hồ sơ</Link>}</div>;
        })}
        {sendFailure && <>
          <div className="ml-auto w-fit max-w-full rounded-xl bg-primary/10 p-3 text-sm"><p className="mb-1 text-xs text-muted-foreground">Bạn</p><div className="max-w-[72ch]"><AiMessageText text={sendFailure.question} /></div></div>
          <div className="mr-auto w-fit max-w-full rounded-xl bg-muted/60 p-3"><p className="mb-1 text-xs text-muted-foreground">Thông báo hệ thống</p><AiChatFailure message={sendFailure.message} /></div>
        </>}
        {pending && <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" />Đang đọc yêu cầu và tra cứu…</p>}
      </div>
      {showLatest && <Button type="button" size="icon" variant="outline" title="Đến tin nhắn mới nhất" aria-label="Đến tin nhắn mới nhất" className="absolute bottom-2 right-3 size-10 rounded-full shadow" onClick={() => { if (log.current) log.current.scrollTop = log.current.scrollHeight; updateReadingPosition(); }}><ArrowDown className="size-4" /></Button>}
      </div>
      <Form {...form}><form noValidate onSubmit={submit} onDragOver={event => { if (event.dataTransfer.types.includes("Files")) event.preventDefault(); }} onDrop={event => { if (event.dataTransfer.files.length) { event.preventDefault(); attachmentPicker.current?.addFiles(Array.from(event.dataTransfer.files)); } }} onPaste={event => { const images = Array.from(event.clipboardData.files).filter(file => file.type.startsWith("image/")); if (images.length) { event.preventDefault(); attachmentPicker.current?.addFiles(images); } }} className="max-h-[50%] shrink-0 space-y-1 overflow-y-auto rounded-xl border bg-background p-2 m-2 sm:m-3 focus-within:ring-1 focus-within:ring-ring">
        {archived && <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-muted p-3"><span className="text-sm text-muted-foreground">Cuộc chat đã lưu trữ.</span><Button type="button" className="min-h-10" disabled={changingHistory || pending || chatLoading || running || Boolean(draft)} onClick={() => archiveCurrent(false)}>{changingHistory && <Loader2 className="size-4 animate-spin" />}Khôi phục để chat tiếp</Button></div>}
        {draft && <Button type="button" variant="secondary" className="min-h-10 w-full justify-start" onClick={() => { selectWork(null); setDraftVisible(true); setMobilePanel(true); }}><FilePenLine className="size-4" />{draft.kind === "support-ticket" ? "Phiếu giao việc đang mở" : "Bản nháp chờ kiểm tra và lưu"}</Button>}
        {selectedLibraryFile && <div className="flex w-fit max-w-full items-center gap-2 rounded-md bg-muted pl-3 text-sm">
          <span className="min-w-0 break-words" role="status">Đã chọn: {selectedLibraryFile.title}</span>
          <Button type="button" variant="ghost" size="icon" className="size-10 shrink-0" aria-label="Bỏ chọn tệp"
            disabled={sendBlocked} onClick={() => setSelectedLibraryFile(null)}><X aria-hidden="true" /></Button>
        </div>}
        <FormField control={form.control} name="message" render={({ field }) => <FormItem><FormLabel className="sr-only" required>Yêu cầu AI</FormLabel><FormControl><Textarea {...field} ref={node => { field.ref(node); messageInput.current = node; }} onKeyDown={event => {
          // Let the input method finish composing before treating Enter as Send.
          if (event.key !== "Enter" || event.shiftKey || event.ctrlKey || event.altKey || event.metaKey || event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229) return;
          event.preventDefault();
          if (!event.repeat) event.currentTarget.form?.requestSubmit();
        }} title="Enter để gửi, Shift+Enter để xuống dòng" aria-required={!selectedLibraryFile} rows={1} maxLength={AI_LIMITS.chat.messageChars} disabled={sendBlocked} placeholder="Nhập tin nhắn…" className="max-h-36 min-h-12 resize-none border-0 bg-transparent px-2 py-3 text-base md:text-base shadow-none focus-visible:ring-0" /></FormControl><FormMessage /></FormItem>} />
        <AiAttachmentPicker ref={attachmentPicker} files={attachments} onChange={setAttachments} disabled={pending || Boolean(draft) || chatLoading || changingHistory || running || archived || Boolean(failed)} onBusy={setUploading} toolbar={<>
          <FormField control={form.control} name="job" render={({ field }) => <FormItem className="min-w-0 flex-1 sm:max-w-64"><FormLabel className="sr-only">Tác vụ AI</FormLabel><FormControl><SearchableSelect ref={field.ref} onBlur={field.onBlur} label="Tác vụ AI" value={field.value} onValueChange={field.onChange} className="border-0 bg-transparent px-2 shadow-none [&_span.block]:truncate [&_span.block]:whitespace-nowrap" disabled={pending || running || Boolean(draft)} options={AI_JOBS.map(job => ({ value: job, label: AI_JOB_LABELS[job] }))} /></FormControl><FormMessage /></FormItem>} />
          <Button type="submit" tone="info" aria-label="Gửi yêu cầu" disabled={sendBlocked} className="ml-auto min-h-10 shrink-0 px-3">{pending ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}<span className="hidden sm:inline">Gửi</span></Button>
        </>} />
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      </form></Form>
    </div>
    <WorkspaceDivider visible={hasPanel && !panelExpanded} />
    {hasPanel && <aside ref={panelRef} aria-label={document ? "Tài liệu cạnh chat" : proposalMessage || directProposal ? `${proposalArea} cạnh chat` : "Chi tiết công việc AI"} className={cn("min-h-0 min-w-0 flex-col bg-card", document || showTask ? "overflow-hidden" : "overflow-y-auto overscroll-contain", panelExpanded && "fixed inset-0 z-50", mobilePanel ? "flex" : "hidden xl:flex")}>
      {!document && <div className="sticky top-0 z-10 flex items-center justify-between gap-2 border-b bg-card px-3 py-2"><h3 className="flex items-center gap-2 text-sm font-semibold"><PanelRight className="size-4" />{proposalMessage || directProposal ? proposalArea : showTask ? `Công việc #${taskId}` : showDraft ? draft?.kind === "support-ticket" ? "Phiếu giao việc" : "Bản nháp hồ sơ" : "Bảng công việc"}</h3>{panelControls}</div>}
      {document && conversationId ? <AiOfficePanel key={`${conversationId}:${document.id}`} file={document} controls={panelControls} expanded={panelExpanded} chatId={conversationId} onLocked={setDocumentLocked} onSaved={file => { setConversationFiles(old => [...old.filter(f => f.id !== file.id), file]); void readConversation(conversationId, false, true); void loadChats(); }} /> : showTask && taskId ? (
        <div className="flex min-h-0 flex-1 flex-col p-3">
          <TaskDetail key={`${taskId}:${taskReadOnly}:${taskCard?.id === taskId ? [taskCard.version, taskCard.requestedAction, taskCard.reason].join("-") : ""}`}
            id={taskId} returnHref={taskReturnHref} inChat readOnly={taskReadOnly}
            proposal={taskCard?.id === taskId ? taskCard : undefined} onLeaveGuard={bindTaskGuard} />
        </div>
      ) : extensionCard && extensionRequest && conversationId ? (
        <AiExtensionPanel key={extensionRequest} card={extensionCard} requestId={extensionRequest} conversationId={conversationId}
          result={directProposal ? undefined : proposalMessage?.extensionResult} disabled={archived || pending || chatLoading || changingHistory || running || uploading || Boolean(draft)}
          onBusy={setSaving} onConfirmed={result => {
            setTranscript(old => ({ ...old, messages: old.messages.map(message =>
              message.role === "assistant" && message.requestId === extensionRequest ? { ...message, extensionResult: result } : message) }));
          }} />
      ) : proposalMessage?.libraryProposal && conversationId && proposalRequestId ? (
        <AiLibraryProposalPanel key={`library-${conversationId}-${proposalRequestId}`} proposal={proposalMessage.libraryProposal}
          requestId={proposalRequestId} conversationId={conversationId} archived={archived} result={proposalMessage.libraryResult}
          disabled={pending || chatLoading || changingHistory || running || uploading || Boolean(draft)} onBusy={setSaving}
          onConfirmed={result => {
            setTranscript(old => ({ ...old, messages: old.messages.map(message =>
              message.role === "assistant" && message.requestId === proposalRequestId ? { ...message, libraryResult: result } : message) }));
          }} />
      ) : proposalMessage?.hrProposal && conversationId && proposalRequestId ? (
        <AiHrProposalPanel key={`hr-${conversationId}-${proposalRequestId}`} proposal={proposalMessage.hrProposal}
          requestId={proposalRequestId} conversationId={conversationId} archived={archived} disabled={pending || chatLoading || changingHistory || running || uploading || Boolean(draft)}
          result={proposalMessage.hrResult} onBusy={setSaving} onCredentials={setIssuedCredentials}
          onAdjust={() => {
            const proposal = proposalMessage.hrProposal!;
            const existing = form.getValues("message");
            const prompt = `Chỉnh lại đề xuất “${proposal.label}” cho ${proposal.title}. `;
            if (!existing.trim()) form.setValue("message", prompt, { shouldDirty: true });
            setMobilePanel(false);
            setPanelExpanded(false);
            requestAnimationFrame(() => form.setFocus("message"));
          }}
          onConfirmed={result => {
            setTranscript(old => ({ ...old, messages: old.messages.map(message =>
              message.role === "assistant" && message.requestId === proposalRequestId ? { ...message, hrResult: result } : message) }));
            void readConversation(conversationId, false, true);
            router.refresh();
          }} />
      ) : proposalMessage?.workflowProposal && conversationId && proposalRequestId ? (
        <AiWorkflowProposalPanel key={`${conversationId}-${proposalRequestId}`} proposal={proposalMessage.workflowProposal} returnHref={taskReturnHref}
          requestId={proposalRequestId} conversationId={conversationId} archived={archived} disabled={pending || chatLoading || changingHistory || running}
          result={proposalMessage.workflowResult} onBusy={setSaving}
          onConfirmed={result => {
            setTranscript(old => ({ ...old, messages: old.messages.map(message =>
              message.role === "assistant" && message.requestId === proposalRequestId ? { ...message, workflowResult: result } : message) }));
            void readConversation(conversationId, false, true);
            router.refresh();
          }} />
      ) : <div className="space-y-3 p-3">
      {showDraft && draft?.kind === "support-ticket" && <div className="space-y-3 rounded-xl border bg-background p-4"><AiSupportTicket key={draft.requestId} draft={draft} onOpenTask={id => { setDraft(null); openTask(id); }} onCreated={saved} onBusy={setSaving}/><p className="text-xs text-muted-foreground">Phần chỉnh sửa chưa gửi được giữ khi đóng khung hoặc chuyển trang trong phiên này.</p><Button variant="outline" disabled={saving} onClick={()=>setDraft(null)}>Quay lại trao đổi</Button></div>}
      {showDraft && draft && draft.kind !== "support-ticket" && <div className="space-y-3 rounded-xl border bg-background p-4"><p className="flex items-center gap-2 font-medium"><FilePenLine className="size-4 text-primary" />{draft.kind === "inventory-transaction" ? "Giao dịch vật tư" : `${draft.row ? "Cập nhật" : "Thêm"} ${draft.kind === "asset" ? "tài sản" : draft.kind === "inventory-item" ? "mặt hàng vật tư" : "vị trí"}`} · Chưa lưu</p>
        <dl className="space-y-2">{draft.changes.map((change, index) => <div key={index} className="grid gap-1 text-sm sm:grid-cols-[9rem_1fr]"><dt className="text-muted-foreground">{change.label}</dt><dd className="min-w-0 break-words"><span className="line-clamp-2 text-muted-foreground">{change.before}</span><span className="line-clamp-3">→ {change.after}</span></dd></div>)}</dl>
        <div className="flex flex-wrap gap-2"><Button className="min-h-10" onClick={() => setEditing(true)}>Kiểm tra và lưu</Button><Button variant="outline" className="min-h-10" onClick={() => { setDraft(null); setTranscript(old => ({ ...old, messages: [...old.messages, { role: "assistant", content: "Đã bỏ bản nháp; hồ sơ giữ nguyên." }] })); }}>Bỏ bản nháp</Button></div>
      </div>}

      {!showDraft && selectedWork && <AiWorkCard key={selectedWork.id} work={selectedWork} onChange={updated => mergeWorks([updated])} canAdjust={!pending && !draft} onAdjust={text => { form.setValue("message", text); setMobilePanel(false); setPanelExpanded(false); requestAnimationFrame(() => form.setFocus("message")); }} />}
      {!showDraft && !selectedWork && <p role={workError ? "alert" : "status"} className="text-sm text-muted-foreground">{workError || "Đang tải công việc…"}</p>}
      </div>}
    </aside>}
    </div>
    <Dialog open={Boolean(issuedCredentials)}>
      <DialogContent className="max-h-[85vh] w-[95vw] overflow-y-auto" showCloseButton={false}
        onInteractOutside={event => event.preventDefault()} onEscapeKeyDown={event => event.preventDefault()}>
        <DialogHeader className="sr-only"><DialogTitle>Bàn giao tài khoản</DialogTitle><DialogDescription>Thông tin đăng nhập vừa cấp</DialogDescription></DialogHeader>
        {issuedCredentials && <AccountCredentials credentials={issuedCredentials} done={() => setIssuedCredentials(null)} />}
      </DialogContent>
    </Dialog>
    <Dialog open={editing} onOpenChange={value => { if (!saving) setEditing(value); }}><DialogContent className="max-h-[85vh] w-[95vw] overflow-y-auto sm:max-w-2xl" showCloseButton={!saving} onInteractOutside={e => e.preventDefault()} onEscapeKeyDown={e => { if (saving) e.preventDefault(); }}>
      <DialogHeader><DialogTitle>Kiểm tra hồ sơ trước khi lưu</DialogTitle><DialogDescription>Bạn có thể sửa nội dung AI đã điền. Bấm Lưu để cập nhật hồ sơ.</DialogDescription></DialogHeader>
      {draft?.kind === "asset" && <AssetForm row={draft.row} categories={draft.categories} initialValues={draft.values} onBusy={setSaving} onCancel={() => setEditing(false)} onSaved={saved} />}
      {draft?.kind === "inventory-item" && <InventoryItemForm row={draft.row ?? undefined} kind={draft.inventoryKind} options={draft.options} recorded={draft.recorded} initialValues={draft.values} onBusy={setSaving} onBlocked={ignoreDraftBlocked} onCancel={() => setEditing(false)} onSaved={row => saved(row.id)} />}
      {draft?.kind === "inventory-transaction" && <InventoryTransactionForm detail={draft.detail} options={draft.options} target={{ operation: draft.values.operation, issueId: draft.values.issueId ?? undefined, reversalId: draft.values.reversalId ?? undefined }} initialValues={draft.values} onBusy={setSaving} onBlocked={ignoreDraftBlocked} onCancel={() => setEditing(false)} onSaved={() => saved(draft.row.id)} />}
      {draft?.kind === "location" && <LocationForm rows={draft.rows} editing={{ row: draft.row ?? undefined, parentId: draft.row?.parent_id ?? draft.values.parentId }} initialValues={draft.values} onBusy={setSaving} onCancel={() => setEditing(false)} onSaved={saved} />}
    </DialogContent></Dialog>
  </section></div>;
  // Hỏi nhanh dùng chính phiên chat đang mở. Không đính kèm tệp hoặc gửi nhầm bản nhập ở thẻ khác.
  const composing = Boolean(messageValue?.trim() || attachments.length || selectedLibraryFile);
  const quick: DeskChat = {
    recent: chats.slice(0, 3),
    archivedList,
    historyMessage: historyError || (historyLoading || chatLoading ? "Đang tải hội thoại…" : undefined),
    conversation: conversationTitle,
    limit: AI_LIMITS.chat.messageChars,
    text: quickText,
    onChange: setQuickText,
    blocked: !settings.enabled || !settings.hasKey ? "Kết nối AI chưa sẵn sàng."
      : composing ? "Bạn có nội dung chưa gửi ở Trợ lý AI."
      : archived ? "Hội thoại đã lưu trữ. Hãy mở hội thoại mới."
      : sendBlocked ? "Trợ lý AI đang bận hoặc còn bản nháp cần xử lý." : "",
    onOpen(id) {
      if (id !== undefined && id !== conversationId) {
        if (historyBusy || composing) {
          toast.info("Hãy hoàn tất nội dung đang soạn hoặc đang xử lý trước khi đổi hội thoại.");
          return;
        }
        if (!taskGuard.current()) return;
        if (id === "new") startNewChat();
        else {
          changeWork(null);
          setShowFiles(false);
          void readConversation(id);
        }
      }
      setPanelExpanded(false);
      setMobilePanel(false);
      openAssistant();
    },
    onSend(question) {
      if (!question.trim() || quick.blocked || sending.current) return false;
      form.setValue("message", question.trim());
      quick.onOpen();
      void form.handleSubmit(values => sendMessage({ ...values, job: "GENERAL" }, null, true))();
      setQuickText("");
      return true;
    },
  };
  return <DashboardWorkspace profile={profile} chat={quick} assistant={assistant} aiWorks={workBoard}>{workflow}</DashboardWorkspace>;
}
