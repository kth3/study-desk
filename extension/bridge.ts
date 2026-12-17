import { type Command, type Signal } from "../core/contracts.ts";
type Reply = {
  resolve: (v: any) => void;
  reject: (e: Error) => void;
  signal?: Signal;
  parts: string[];
  timer: number;
};
export class Bridge {
  port?: chrome.runtime.Port;
  pending = new Map<string, Reply>();
  warning = "";
  native() {
    if (!globalThis.chrome?.runtime?.connectNative)
      throw new Error("Chrome 확장 프로그램으로 열면 로컬 학습 기록과 연결돼.");
    if (!this.port) {
      const port = (this.port = chrome.runtime.connectNative(
        "org.studydesk.local",
      ));
      port.onMessage.addListener((msg) => {
        const r = this.pending.get(msg.id);
        if (!r) return;
        if (typeof msg.delta === "string") {
          r.signal?.(msg.delta);
          return;
        }
        if (typeof msg.part === "string") {
          r.parts.push(msg.part);
          if (!msg.last) return;
          msg = { id: msg.id, ...JSON.parse(r.parts.join("")) };
        }
        this.pending.delete(msg.id);
        clearTimeout(r.timer);
        if (typeof msg.warning === "string") this.warning = msg.warning;
        if (msg.error) r.reject(new Error(msg.error));
        else r.resolve(msg.data);
      });
      port.onDisconnect.addListener(() => {
        const details = chrome.runtime.lastError?.message;
        this.port = undefined;
        const message = details?.includes("not found")
          ? "로컬 연결 도구를 찾지 못했어. 설치 폴더에서 Install.cmd를 실행해 줘."
          : "로컬 연결이 끊어졌어. 설치 도구와 Node.js 버전을 확인해 줘.";
        for (const r of this.pending.values()) {
          clearTimeout(r.timer);
          r.reject(new Error(message));
        }
        this.pending.clear();
      });
    }
    return this.port;
  }
  request<T>(
    command: Command,
    id: string = crypto.randomUUID(),
    signal?: Signal,
  ): Promise<T> {
    return new Promise((resolve, reject) => {
      const port = this.native();
      const timer = window.setTimeout(
        () => {
          this.pending.delete(id);
          reject(new Error("응답 대기 시간이 지났어. 기록을 다시 확인해 줘."));
        },
        command.op === "turn" ? 260000 : 45000,
      );
      this.pending.set(id, { resolve, reject, signal, parts: [], timer });
      try {
        port.postMessage({ id, command });
      } catch (e) {
        this.pending.delete(id);
        clearTimeout(timer);
        reject(e);
      }
    });
  }
}
