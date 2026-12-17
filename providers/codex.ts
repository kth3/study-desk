import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { normalizeQuota } from "../core/quota.ts";
import { createInterface } from "node:readline";
import {
  StudyError,
  type Input,
  type Signal,
  type Model,
} from "../core/contracts.ts";
import type { Subject } from "../core/learning.ts";
import {
  type Tutor,
  instructions,
  parseResult,
  preview,
  prompt,
  schema,
} from "./tutor.ts";

export type Launch = { file: string; args: string[]; cwd: string };
type Packet = {
  id?: number;
  method?: string;
  params?: any;
  result?: any;
  error?: { message?: string };
};
export function safeError(message: string) {
  if (/unauth|login|sign in|401|authenticat|refresh token/i.test(message))
    return new StudyError(
      "Codex 로그인이 필요해. 터미널에서 codex login 상태를 확인해 줘.",
    );
  if (/usage limit|quota|rate.?limit|429/i.test(message))
    return new StudyError(
      "Codex 사용량 한도에 도달했어. 나중에 다시 시도해 줘.",
    );
  if (
    /model.*(not supported|not available|not found)|reasoning effort/i.test(
      message,
    )
  )
    return new StudyError(
      "이 모델 또는 추론 수준을 사용할 수 없어. 설정에서 기본값을 선택해 줘.",
    );
  if (/network|disconnected|connection|dns|stream|timed out/i.test(message))
    return new StudyError(
      "Codex 연결이 끊어졌어. 네트워크를 확인한 뒤 다시 시도해 줘.",
    );
  if (/schema/i.test(message))
    return new StudyError(
      "이 Codex 버전에서 수업 응답 형식을 지원하지 않아. CLI를 업데이트해 줘.",
    );
  return new StudyError(
    "Codex가 응답을 완료하지 못했어. CLI의 로그인·모델·네트워크를 확인해 줘.",
  );
}

class RPC {
  child: ChildProcessWithoutNullStreams;
  next = 0;
  callbacks = new Map<
    number,
    { resolve: (data: any) => void; reject: (e: Error) => void }
  >();
  notify: (method: string, params: any) => void = () => {};
  failTurn?: (e: Error) => void;
  closed?: Error;
  timer: ReturnType<typeof setTimeout>;
  constructor(launch: Launch, timeout: number) {
    const args = [
      ...launch.args,
      "app-server",
      "--listen",
      "stdio://",
      "-c",
      "features.shell_tool=false",
      "-c",
      "features.unified_exec=false",
      "-c",
      "features.plugins=false",
      "-c",
      "features.multi_agent=false",
      "-c",
      "features.skill_search=false",
      "-c",
      "features.omit_skill_descriptions=true",
      "-c",
      "features.apps=false",
      "-c",
      "features.memories=false",
      "-c",
      "project_doc_max_bytes=0",
      "-c",
      "mcp_servers={}",
    ];
    this.child = spawn(launch.file, args, {
      cwd: launch.cwd,
      stdio: "pipe",
      windowsHide: true,
      shell: false,
    });
    this.timer = setTimeout(
      () =>
        this.end(
          new StudyError("응답 시간이 초과됐어. 잠시 후 다시 시도해 줘."),
        ),
      timeout,
    );
    this.child.on("error", () =>
      this.end(
        new StudyError(
          "Codex CLI를 실행할 수 없어. 설치 후 연결 도구를 다시 등록해 줘.",
        ),
      ),
    );
    this.child.on("exit", () =>
      this.end(
        new StudyError(
          "Codex 프로세스가 종료됐어. CLI 버전과 로그인을 확인해 줘.",
        ),
      ),
    );
    this.child.stderr.resume();
    this.child.stdin.on("error", () =>
      this.end(new StudyError("Codex와의 통신이 중단됐어.")),
    );
    createInterface({ input: this.child.stdout, crlfDelay: Infinity }).on(
      "line",
      (line) => {
        let p: Packet;
        try {
          p = JSON.parse(line);
        } catch {
          return;
        }
        if (!p || typeof p !== "object") return;
        if (p.method && p.id != null) {
          // Never silently approve tool or filesystem requests.
          this.write({
            id: p.id,
            error: {
              code: -32601,
              message: "Study Desk does not grant tool access",
            },
          });
        } else if (p.id != null) {
          const cb = this.callbacks.get(p.id);
          this.callbacks.delete(p.id);
          if (p.error) cb?.reject(safeError(p.error.message || ""));
          else cb?.resolve(p.result);
        } else if (p.method) this.notify(p.method, p.params ?? {});
      },
    );
  }
  write(packet: object) {
    if (!this.closed) this.child.stdin.write(JSON.stringify(packet) + "\n");
  }
  call(method: string, params: object) {
    return new Promise<any>((resolve, reject) => {
      if (this.closed) {
        reject(this.closed);
        return;
      }
      const id = ++this.next;
      this.callbacks.set(id, { resolve, reject });
      this.write({ id, method, params });
    });
  }
  async init() {
    await this.call("initialize", {
      clientInfo: { name: "study_desk", title: "Study Desk", version: "0.1.0" },
      capabilities: { experimentalApi: false },
    });
    this.write({ method: "initialized" });
  }
  end(reason: Error = new StudyError("요청을 중지했어.")) {
    if (this.closed) return;
    this.closed = reason;
    clearTimeout(this.timer);
    for (const cb of this.callbacks.values()) cb.reject(reason);
    this.callbacks.clear();
    this.failTurn?.(reason);
    this.child.stdin.end();
    if (this.child.exitCode === null) this.child.kill();
  }
}
export class Codex implements Tutor {
  launch: Launch;
  constructor(launch: Launch) {
    this.launch = launch;
  }
  async limits() {
    const rpc = new RPC(this.launch, 25000);
    try {
      await rpc.init();
      return normalizeQuota(
        await rpc.call("account/rateLimits/read", {
          excludeResetCreditDetails: true,
        }),
      );
    } finally {
      rpc.end();
    }
  }
  async connect() {
    const rpc = new RPC(this.launch, 30000);
    try {
      await rpc.init();
      const info = await rpc.call("account/read", { refreshToken: false });
      const list = await rpc.call("model/list", {
        includeHidden: false,
        limit: 100,
      });
      const models: Model[] = (list.data || [])
        .filter((m: any) => !m.hidden)
        .map((m: any) => ({
          id: m.model,
          name: m.displayName,
          efforts: m.supportedReasoningEfforts.map(
            (e: any) => e.reasoningEffort,
          ),
          isDefault: m.isDefault,
        }));
      return {
        signedIn: !!info.account || info.requiresOpenaiAuth === false,
        models,
      };
    } finally {
      rpc.end();
    }
  }
  async answer(s: Subject, input: Input, signal: AbortSignal, emit: Signal) {
    if (signal.aborted) throw new StudyError("요청을 중지했어.");
    const rpc = new RPC(this.launch, 240000);
    const stop = () => rpc.end();
    signal.addEventListener("abort", stop, { once: true });
    try {
      await rpc.init();
      const { model, effort, search } = input.session;
      const info = await rpc.call("thread/start", {
        ephemeral: true,
        cwd: this.launch.cwd,
        sandbox: "read-only",
        approvalPolicy: "never",
        ...(model ? { model } : {}),
        developerInstructions: instructions,
        config: {
          web_search: search ? "live" : "disabled",
          mcp_servers: {},
          project_doc_max_bytes: 0,
        },
      });
      const threadId = info.thread.id;
      const content = await new Promise<string>((resolve, reject) => {
        let buffer = "",
          final = "",
          last = "";
        rpc.failTurn = reject;
        rpc.notify = (method, p) => {
          if (p.threadId !== threadId) return;
          if (method === "item/agentMessage/delta") {
            buffer += p.delta;
            if (buffer.length > 100000) {
              reject(new StudyError("응답이 너무 길어. 범위를 좁혀 줘."));
              return;
            }
            const value = preview(buffer);
            if (value && value !== last) {
              last = value;
              emit(value);
            }
          }
          if (method === "item/completed" && p.item?.type === "agentMessage") {
            final = p.item.text;
            buffer = "";
          }
          if (method === "turn/completed") {
            const turn = p.turn;
            if (turn.status === "completed") resolve(final || buffer);
            else reject(safeError(turn.error?.message || turn.status));
          }
          if (method === "error" && !p.willRetry)
            reject(safeError(p.error?.message || ""));
        };
        rpc
          .call("turn/start", {
            threadId,
            input: [
              { type: "text", text: prompt(s, input), text_elements: [] },
            ],
            ...(effort ? { effort } : {}),
            outputSchema: schema(input),
          })
          .catch(reject);
      });
      return parseResult(input, content);
    } finally {
      signal.removeEventListener("abort", stop);
      rpc.end();
    }
  }
}
