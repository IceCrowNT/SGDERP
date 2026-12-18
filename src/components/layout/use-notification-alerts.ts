"use client";

import { useCallback, useEffect, useEffectEvent, useRef, useState, useSyncExternalStore } from "react";
import { getNotificationPulse } from "@/actions/notification";
import type { ActionFailure } from "@/lib/shared/action-failure";

type Pulse = Extract<Awaited<ReturnType<typeof getNotificationPulse>>, { success: true }>;
export type AccountAlert = NonNullable<Pulse["latest"]>;
const refreshInterval = 30_000;
const preferenceChanged = "sdg-task-sound-change";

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

function chime(context: AudioContext | null) {
  if (context?.state !== "running") return;
  const tone = context.createOscillator();
  const volume = context.createGain();
  const now = context.currentTime;
  tone.type = "sine";
  tone.frequency.setValueAtTime(740, now);
  tone.frequency.setValueAtTime(880, now + 0.1);
  volume.gain.setValueAtTime(0.0001, now);
  volume.gain.exponentialRampToValueAtTime(0.065, now + 0.025);
  volume.gain.exponentialRampToValueAtTime(0.0001, now + 0.28);
  tone.connect(volume);
  volume.connect(context.destination);
  tone.onended = () => { tone.disconnect(); volume.disconnect(); };
  tone.start(now);
  tone.stop(now + 0.3);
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
  const memoryPreference = useRef(false);
  const audio = useRef<AudioContext | null>(null);
  const cursor = useRef<number | null>(null);
  const [unread, setUnread] = useState<number | null>(null);
  const readPreference = useCallback(() => {
    const saved = readLocal(soundKey);
    return saved === null ? memoryPreference.current : saved === "1";
  }, [soundKey]);
  const sound = useSyncExternalStore(subscribeToSound, readPreference, () => false);

  // Audio contexts must be unlocked by a user gesture, including after a full reload.
  const unlock = useCallback(async () => {
    if (!audio.current || audio.current.state === "closed") audio.current = new AudioContext();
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
    };
  }, [sound, unlock]);
  useEffect(() => () => {
    const context = audio.current;
    audio.current = null;
    if (context && context.state !== "closed") void context.close().catch(() => {});
  }, []);

  async function toggleSound() {
    const enable = !readPreference();
    if (enable) await unlock();
    memoryPreference.current = enable;
    writeLocal(soundKey, enable ? "1" : "0");
    window.dispatchEvent(new Event(preferenceChanged));
    if (enable) chime(audio.current);
  }

  const announce = useEffectEvent((latest: AccountAlert, count: number) => {
    onArrival(latest, count);
    if (!readPreference()) return;
    if (audio.current?.state === "running") {
      chime(audio.current);
      return;
    }
    if (!audio.current && !navigator.userActivation?.hasBeenActive) return;
    // Returning to a tab can leave audio suspended. Never replay a delayed beep on a later click.
    const deadline = performance.now() + 1000;
    void unlock().then(context => {
      if (context === audio.current && performance.now() < deadline && !document.hidden && readPreference()) {
        chime(context);
      }
    }).catch(() => {});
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
