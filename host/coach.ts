import { createHash, randomUUID } from "node:crypto";
import { join } from "node:path";
import { lstatSync, readFileSync, writeFileSync } from "node:fs";
import { z } from "zod";
import { dayKey } from "../core/contracts.ts";
import type { Summary } from "../core/learning.ts";

// Only a projection reaches the coach folder. No CLI, network or DB access.
export function overview(courses: Summary[]) {
  return courses
    .filter((c) => !c.archived)
    .map((c) => ({
      title: c.title,
      progress: [c.passed, c.total],
      current: c.total && c.total === c.passed ? "완료" : c.topic,
      gaps: c.gaps ?? [],
      reviews: c.cards.map((x) => ({ title: x.title, due: x.due })),
      updated: c.updated,
    }));
}
const suggestion = z.strictObject({
  action: z.string().trim().min(1).max(300),
  reason: z.string().trim().min(1).max(400),
  practice: z.string().trim().max(600),
});
function read(root: string, file: string, max = 32000) {
  const path = join(root, file),
    s = lstatSync(path, { throwIfNoEntry: false });
  if (!s) return undefined;
  if (!s.isFile() || s.isSymbolicLink() || s.nlink !== 1 || s.size > max)
    throw Error("Invalid coach file");
  return JSON.parse(readFileSync(path, "utf8").replace(/^\uFEFF/, ""));
}
function save(root: string, file: string, data: unknown) {
  writeFileSync(join(root, file), JSON.stringify(data, null, 2), {
    flag: "wx",
    mode: 0o600,
  });
}
export function coach(
  root: string,
  op: string,
  key?: string,
  now = new Date(),
) {
  const summary = read(root, "summary.json", 4 * 1024 * 1024) as
    ReturnType<typeof overview> | undefined;
  if (!summary?.length) return { state: "empty" };
  const day = dayKey(now),
    hash = createHash("sha256")
      .update(JSON.stringify(summary))
      .digest("hex")
      .slice(0, 20);
  const id = day + "-" + hash;
  const done = "advice-" + id + ".json",
    file = "draft-" + id + ".json";
  if (key && key !== id) throw Error("Stale review: check status again");
  const saved = read(root, done);
  if (saved) return { state: "done", id, advice: suggestion.parse(saved) };
  const claim = "claim-" + id + ".json";
  const locked = read(root, claim);
  if (op === "status" || op === "claim") {
    if (locked) return { state: "claimed", id, started: locked.started, file };
    if (op === "status") return { state: "ready", id };
    save(root, claim, { started: now.toISOString(), nonce: randomUUID() });
    return {
      state: "started",
      id,
      file,
      now: now.toISOString(),
      courses: summary,
    };
  }
  if (op !== "apply" || !key || !locked)
    throw Error("Run status and claim before apply");
  const result = suggestion.parse(read(root, file));
  save(root, done, result);
  const marker = "notification-" + day + ".json";
  let notify = false;
  try {
    save(root, marker, { id });
    notify = true;
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== "EEXIST") throw e;
  }
  return {
    state: "done",
    id,
    notify,
    advice: suggestion.parse(read(root, done)),
  };
}
export function loadAdvice(folder: string) {
  try {
    const dir = join(folder, "coach");
    if (lstatSync(dir).isSymbolicLink()) return;
    return coach(dir, "status").advice;
  } catch {
    return;
  }
}
