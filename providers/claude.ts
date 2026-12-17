import { execFile, spawn } from "node:child_process";
import { createInterface } from "node:readline";
import type { Launch } from "./codex.ts";
import {
  StudyError,
  type Input,
  type Signal,
  type Connection,
} from "../core/contracts.ts";
import type { Quota } from "../core/quota.ts";
import type { Subject } from "../core/learning.ts";
import {
  instructions,
  prompt,
  parseResult,
  preview,
  schema,
  type Tutor,
} from "./tutor.ts";

export function claudeQuota(event: any, now = Date.now()): Quota | undefined {
  const windows = event?.rate_limit_info?.unifiedWindows;
  const list = [];
  for (const [k, name] of [
    ["five_hour", "5시간"],
    ["seven_day", "주간"],
  ]) {
    const data = windows?.[k];
    if (!Number.isFinite(data?.utilization)) continue;
    const reset = data.resetsAt;
    list.push({
      name,
      remaining: Math.max(
        0,
        Math.min(100, Math.round((1 - data.utilization) * 1000) / 10),
      ),
      reset: Number.isFinite(reset) ? reset * 1000 : null,
    });
  }
  return list.length
    ? {
        at: now,
        buckets: [{ id: "claude", model: "", label: "Claude", windows: list }],
        allowed: null,
      }
    : undefined;
}
export class Claude implements Tutor {
  launch: Launch;
  last?: Quota;
  constructor(launch: Launch) {
    this.launch = launch;
  }
  async connect(): Promise<Connection> {
    const auth = await new Promise<boolean>((resolve, reject) => {
      execFile(
        this.launch.file,
        [...this.launch.args, "auth", "status"],
        { cwd: this.launch.cwd, windowsHide: true, timeout: 15000 },
        (err, out) => {
          try {
            const result = JSON.parse(out);
            resolve(!err && !!result.loggedIn);
          } catch {
            reject(
              new StudyError(
                "Claude Code의 로그인 상태를 확인하지 못했어. CLI를 확인해 줘.",
              ),
            );
          }
        },
      );
    });
    return {
      signedIn: auth,
      models: ["sonnet", "opus", "haiku"].map((id) => ({
        id,
        name: "Claude " + id[0].toUpperCase() + id.slice(1),
        isDefault: false,
        efforts: id === "haiku" ? [] : ["low", "medium", "high"],
      })),
    };
  }
  async limits() {
    return this.last ?? { at: Date.now(), buckets: [], allowed: null };
  }
  async answer(s: Subject, input: Input, signal: AbortSignal, emit: Signal) {
    if (signal.aborted) throw new StudyError("요청을 중지했어.");
    const { model, effort, search } = input.session;
    const tools = search ? "WebSearch,WebFetch" : "";
    const args = [
      ...this.launch.args,
      "-p",
      "--output-format",
      "stream-json",
      "--verbose",
      "--include-partial-messages",
      "--no-session-persistence",
      "--strict-mcp-config",
      "--disable-slash-commands",
      "--setting-sources",
      "local",
      "--tools",
      tools,
      ...(search ? ["--allowedTools", tools] : []),
      "--system-prompt",
      instructions,
      "--json-schema",
      JSON.stringify(schema(input)),
      ...(model ? ["--model", model] : []),
      ...(effort ? ["--effort", effort] : []),
    ];
    return new Promise<ReturnType<typeof parseResult>>((resolve, reject) => {
      const child = spawn(this.launch.file, args, {
        cwd: this.launch.cwd,
        stdio: "pipe",
        shell: false,
        windowsHide: true,
      });
      let buffer = "",
        finished = false;
      const finish = (
        error?: Error,
        result?: ReturnType<typeof parseResult>,
      ) => {
        if (finished) return;
        finished = true;
        clearTimeout(timer);
        signal.removeEventListener("abort", stop);
        if (child.exitCode === null) child.kill();
        if (error) reject(error);
        else resolve(result!);
      };
      const stop = () => finish(new StudyError("요청을 중지했어."));
      const timer = setTimeout(
        () => finish(new StudyError("Claude 응답 시간이 초과됐어.")),
        240000,
      );
      signal.addEventListener("abort", stop, { once: true });
      const failed = () =>
        finish(
          new StudyError(
            "Claude Code 연결·로그인 또는 모델 사용 가능 여부를 확인해 줘.",
          ),
        );
      child.on("error", failed);
      child.on("close", failed);
      child.stdin.on("error", failed);
      child.stderr.resume();
      createInterface({ input: child.stdout, crlfDelay: Infinity }).on(
        "line",
        (line) => {
          let m: any;
          try {
            m = JSON.parse(line);
          } catch {
            return;
          }
          if (m?.type === "rate_limit_event")
            this.last = claudeQuota(m) ?? this.last;
          if (m?.type === "stream_event") {
            if (m.event?.type === "content_block_start") buffer = "";
            const d = m.event?.delta;
            if (d && buffer.length < 100000) {
              buffer += d.partial_json || d.text || "";
              const text = preview(buffer);
              if (text) emit(text);
            }
          }
          if (m?.type === "result") {
            if (m.is_error) {
              failed();
              return;
            }
            try {
              finish(
                undefined,
                parseResult(
                  input,
                  m.structured_output
                    ? JSON.stringify(m.structured_output)
                    : m.result,
                ),
              );
            } catch (e) {
              finish(e as Error);
            }
          }
        },
      );
      child.stdin.end(prompt(s, input), "utf8");
    });
  }
}
