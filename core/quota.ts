export type WindowInfo = {
  name: string;
  remaining: number;
  reset: number | null;
};
export type Bucket = {
  id: string;
  label: string;
  model: string;
  windows: WindowInfo[];
};
export type Quota = { at: number; buckets: Bucket[]; allowed: boolean | null };
export const REFRESH_MS = 5 * 60 * 1000;
export function windowName(mins: unknown, fallback: string) {
  if (typeof mins !== "number" || !Number.isFinite(mins) || mins <= 0)
    return fallback;
  if (mins === 10080) return "주간";
  if (mins % 1440 === 0) return mins / 1440 + "일";
  if (mins % 60 === 0) return mins / 60 + "시간";
  return mins + "분";
}
export function normalizeQuota(data: any, at = Date.now()): Quota {
  const multiple = data?.rateLimitsByLimitId || {};
  const items: Record<string, any> = { ...multiple };
  if (!items.codex && data?.rateLimits) {
    const key = data.rateLimits.limitId || "codex";
    if (!Object.hasOwn(items, key)) items[key] = data.rateLimits;
  }
  const buckets: Bucket[] = [];
  for (const [key, obj] of Object.entries(items)) {
    if (!obj || typeof obj !== "object") continue;
    const windows: WindowInfo[] = [];
    for (const field of ["primary", "secondary", "individualLimit"]) {
      const w = obj[field];
      const remaining =
        field === "individualLimit"
          ? w?.remainingPercent
          : Number.isFinite(w?.usedPercent)
            ? 100 - w.usedPercent
            : undefined;
      if (!Number.isFinite(remaining)) continue;
      const name = windowName(
        w.windowDurationMins,
        field === "primary"
          ? "기본"
          : field === "secondary"
            ? "추가"
            : "개인 한도",
      );
      windows.push({
        name,
        remaining: Math.max(0, Math.min(100, remaining)),
        reset:
          Number.isFinite(w.resetsAt) && w.resetsAt > 0
            ? w.resetsAt * 1000
            : null,
      });
    }
    if (windows.length)
      buckets.push({
        id: key,
        label: String(obj.limitName || (key === "codex" ? "Codex" : key)).slice(
          0,
          80,
        ),
        model: String(obj.normalModelSlug || "").slice(0, 100),
        windows,
      });
  }
  return {
    at,
    buckets,
    allowed:
      typeof data?.ordinaryUsageAllowed === "boolean"
        ? data.ordinaryUsageAllowed
        : null,
  };
}
export function mainBucket(q: Quota | undefined, model: string) {
  return (
    q?.buckets.find((b) => !!model && b.id === model) ??
    q?.buckets.find((b) => b.id === "codex") ??
    q?.buckets[0]
  );
}
export function needsPoll(q: Quota | undefined, now: number) {
  return (
    !q ||
    now - q.at >= REFRESH_MS ||
    q.buckets.some((b) =>
      b.windows.some((w) => w.reset && q.at < w.reset && now >= w.reset),
    )
  );
}
