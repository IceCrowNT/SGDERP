"use client";

import { useCallback, useEffect, useEffectEvent, useRef, useState, useSyncExternalStore } from "react";
import { getNotificationPulse } from "@/actions/notification";
import type { ActionFailure } from "@/lib/shared/action-failure";

type Pulse = Extract<Awaited<ReturnType<typeof getNotificationPulse>>, { success: true }>;
export type AccountAlert = NonNullable<Pulse["latest"]>;
const refreshInterval = 30_000;
const preferenceChanged = "sdg-task-sound-change";
const defaultSound = true;

function readLocal(key: string) {
  try { return window.localStorage.getItem(key); }
  catch { return null; }
}

function writeLocal(key: string, value: string) {
  try { window.localStorage.setItem(key, value); }
  catch { /* The bell also works when this browser blocks storage. */ }
}

function subscribeToSound(update: () => void) {
  window.addEventListener("storage", update);
  window.addEventListener(preferenceChanged, update);
  return () => {
    window.removeEventListener("storage", update);
    window.removeEventListener(preferenceChanged, update);
  };
}

let chimeBuffer: Promise<AudioBuffer> | undefined;

function loadChime(context: AudioContext) {
  chimeBuffer ??= fetch("/notification.wav")
    .then(response => {
      if (!response.ok) throw new Error("Không tải được âm báo.");
      return response.arrayBuffer();
    })
    .then(data => context.decodeAudioData(data))
    .catch(error => {
      chimeBuffer = undefined;
      throw error;
    });
  return chimeBuffer;
}

export function useNotificationAlerts(
  accountId: number,
  revision: number,
  onArrival: (latest: AccountAlert, count: number) => void,
  onPulse: () => void,
  onFailure: (failure: ActionFailure) => void,
) {
  const key = `sdg-task-notices:${accountId}`;
  const soundKey = key + ":sound";
  const lastAlertKey = key + ":announced";
  const memoryPreference = useRef<{ key: string; enabled: boolean } | null>(null);
  const audio = useRef<AudioContext | null>(null);
  const playing = useRef<AudioBufferSourceNode | null>(null);
  const cursor = useRef<number | null>(null);
  const [unread, setUnread] = useState<number | null>(null);
  const readPreference = useCallback(() => {
    const saved = readLocal(soundKey);
    if (saved !== null) return saved === "1";
    const fallback = memoryPreference.current;
    return fallback?.key === soundKey ? fallback.enabled : defaultSound;
  }, [soundKey]);
  const sound = useSyncExternalStore(subscribeToSound, readPreference, () => defaultSound);

  // Audio contexts must be unlocked by a user gesture, including after a full reload.
  const unlock = useCallback(async () => {
    if (!audio.current || audio.current.state === "closed") {
      audio.current = new AudioContext();
      void loadChime(audio.current).catch(() => {});
    }
    const context = audio.current;
    if (context.state !== "running") await context.resume();
    return context;
  }, []);
  useEffect(() => {
    if (!sound) return;
    const activate = () => { void unlock().catch(() => {}); };
    window.addEventListener("pointerdown", activate, { passive: true });
    window.addEventListener("keydown", activate);
    return () => {
      window.removeEventListener("pointerdown", activate);
      window.removeEventListener("keydown", activate);
      playing.current?.stop();
      playing.current = null;
    };
  }, [sound, unlock]);
  useEffect(() => () => {
    const context = audio.current;
    audio.current = null;
    if (context && context.state !== "closed") void context.close().catch(() => {});
  }, []);

  async function chime(context: AudioContext, deadline = Infinity) {
    const buffer = await loadChime(context);
    if (context !== audio.current || context.state !== "running" || document.hidden ||
        performance.now() >= deadline || !readPreference()) return;
    playing.current?.stop();
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.connect(context.destination);
    source.onended = () => {
      source.disconnect();
      if (playing.current === source) playing.current = null;
    };
    source.start();
    playing.current = source;
  }

  async function toggleSound() {
    const enable = !readPreference();
    if (enable) await unlock();
    memoryPreference.current = { key: soundKey, enabled: enable };
    writeLocal(soundKey, enable ? "1" : "0");
    window.dispatchEvent(new Event(preferenceChanged));
    if (enable && audio.current) await chime(audio.current);
  }

  const announce = useEffectEvent((latest: AccountAlert, count: number) => {
    onArrival(latest, count);
    if (!readPreference()) return;
    if (!audio.current && !navigator.userActivation?.hasBeenActive) return;
    // Returning to a tab can leave audio suspended. Never replay a delayed beep on a later click.
    const deadline = performance.now() + 1000;
    void unlock().then(context => chime(context, deadline)).catch(() => {});
  });
  const inboxChanged = useEffectEvent(onPulse);
  const reportFailure = useEffectEvent(onFailure);

  useEffect(() => {
    let active = true;
    let busy = false;
    async function poll() {
      if (busy || document.hidden) return;
      busy = true;
      try {
        const previous = cursor.current;
        const result = await getNotificationPulse(previous, accountId);
        if (!active || document.hidden) return;
        if (!result.success) {
          setUnread(null);
          if (result.code === "FORBIDDEN" || result.code === "UNAUTHENTICATED") {
            cursor.current = null;
          }
          reportFailure(result);
          return;
        }
        setUnread(result.unread);
        inboxChanged();
        const latest = result.latest;
        if (previous !== null && latest && result.newCount > 0) {
          // Multiple visible windows share only the last announced ID. Keep titles in memory.
          const claim = () => {
            if (!active || document.hidden) return;
            if (Number(readLocal(lastAlertKey)) >= latest.id) return;
            writeLocal(lastAlertKey, String(latest.id));
            announce(latest, result.newCount);
          };
          if (navigator.locks) {
            try { await navigator.locks.request(lastAlertKey, claim); }
            catch { claim(); }
          } else {
            claim();
          }
        }
        if (active && !document.hidden) cursor.current = Math.max(previous ?? 0, result.cursor);
      } catch {
        // Network recovery keeps the previous cursor; the next visible poll can retry.
      } finally {
        busy = false;
      }
    }
    void poll();
    const timer = window.setInterval(poll, refreshInterval);
    window.addEventListener("focus", poll);
    document.addEventListener("visibilitychange", poll);
    return () => {
      active = false;
      window.clearInterval(timer);
      window.removeEventListener("focus", poll);
      document.removeEventListener("visibilitychange", poll);
    };
  }, [accountId, lastAlertKey, revision]);

  return { unread, sound, toggleSound };
}
