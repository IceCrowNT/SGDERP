import type { CompareSegment } from "./contract-compare-segments";

export type CompareProgress =
  | { stage: "read"; source: "print" | "scan"; file: number; page: number; total: number }
  | { stage: "match"; prints: number; scans: number }
  | { stage: "ai"; completed: number; total: number; pages: number[]; kinds: CompareSegment["kind"][] }
  | { stage: "save" | "done"; ai: boolean; elapsedMs?: number };

export type CompareProgressSink = (progress: CompareProgress) => void;
