import {
  StudyError,
  entry,
  type Envelope,
  type Signal,
} from "../core/contracts.ts";
import { checked, unresolved } from "../providers/sources.ts";
import type { Tutor } from "../providers/tutor.ts";
import type { Store } from "./store.ts";
export class Desk {
  store: Store;
  adapters: Partial<Record<"codex" | "claude", Tutor>>;
  active = new Map<string, AbortController>();
  constructor(store: Store, adapters: Desk["adapters"]) {
    this.store = store;
    this.adapters = adapters;
  }
  tutor(id: "codex" | "claude") {
    const tutor = this.adapters[id];
    if (!tutor)
      throw new StudyError(
        "선택한 CLI가 설치되지 않았어. 연결 도구를 다시 등록해 줘.",
      );
    return tutor;
  }
  stop() {
    for (const c of this.active.values()) c.abort();
  }
  async handle({ id, command: c }: Envelope, emit: Signal) {
    const store = this.store;
    switch (c.op) {
      case "list":
        return store.list();
      case "providers":
        return Object.keys(this.adapters).filter(
          (k) => this.adapters[k as "codex" | "claude"],
        );
      case "get":
        return store.get(c.subject);
      case "connect":
        return this.tutor(c.provider).connect();
      case "limits":
        return this.tutor(c.provider).limits();
      case "cancel":
        this.active.get(c.target)?.abort();
        return true;
      case "create":
        return store.start(id, [
          entry(id, { type: "create", profile: c.profile }),
        ]);
      case "import":
        return store.start(id, c.archive.events);
      case "export":
        return store.export(c.subject);
      case "time":
        store.recordTime(id, c.subject, c.seconds);
        return true;
      case "turn": {
        if (this.active.size)
          throw new StudyError("진행 중인 응답을 기다려 줘.");
        const controller = new AbortController();
        const s = store.append(c.subject, c.revision, id, {
          type: "submit",
          input: c.input,
        });
        this.active.set(id, controller);
        try {
          const tutor = this.tutor(c.input.session.provider);
          const draft = await tutor.answer(s, c.input, controller.signal, emit);
          const proof = await checked(s, c.input, draft, controller.signal);
          const result = proof.missing ? unresolved(proof.data) : proof.data;
          if (controller.signal.aborted)
            throw new StudyError("요청을 중지했어. 입력은 보존했어.");
          return store.append(s.id, s.revision, id, result, true);
        } finally {
          this.active.delete(id);
        }
      }
      default: {
        const { op, subject, revision, ...data } = c;
        return store.append(subject, revision, id, {
          type: op,
          ...data,
        } as Extract<
          import("../core/contracts.ts").RecordData,
          { type: typeof op }
        >);
      }
    }
  }
}
