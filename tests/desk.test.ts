import { test } from "node:test";
import assert from "node:assert/strict";
import {
  mkdtempSync,
  readFileSync,
  existsSync,
  writeFileSync,
  renameSync,
} from "node:fs";
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { Store } from "../host/store.ts";
import { Desk } from "../host/service.ts";
import {
  defaults,
  entry,
  validateEnvelope,
  Archive,
  type Command,
  type Input,
  type Intent,
  type RecordData,
} from "../core/contracts.ts";
import {
  project,
  summary,
  current,
  handoff,
  journal,
  type Subject,
} from "../core/learning.ts";
import { demoAnswer, sample } from "../examples/demo.ts";
import {
  prompt,
  parseResult,
  preview,
  schema,
  type Tutor,
} from "../providers/tutor.ts";
import { frame, packets, Reader } from "../host/protocol.ts";
const noop = () => {};
function fake(
  answer: Tutor["answer"] = async (s, i) => demoAnswer(s, i),
): Tutor {
  return {
    connect: async () => ({ signedIn: true, models: [] }),
    limits: async () => ({ at: 0, buckets: [], allowed: null }),
    answer,
  };
}
function input(intent: Intent, text = "질문", unit = 1): Input {
  return {
    unit,
    intent,
    text,
    quote: "",
    materials: [],
    session: { ...defaults, search: false },
  };
}
function turn(s: Subject, i: Input): Command {
  return { op: "turn", subject: s.id, revision: s.revision, input: i };
}
function createDesk() {
  const dir = mkdtempSync(join(tmpdir(), "study-desk-"));
  const store = new Store(dir);
  const desk = new Desk(store, { codex: fake() });
  const s = store.start(randomUUID(), sample(0));
  const call = (command: Command, id: string = randomUUID()) =>
    desk.handle(validateEnvelope({ id, command }), noop);
  return { dir, store, desk, s, call };
}
test("incorrect → hint → fresh process + new chat → pass → journal and Markdown", async () => {
  const { dir, store, s, call } = createDesk();
  assert.equal(current(s), 1);
  assert.equal(summary(s).percent, 33);
  const wrong = (await call(turn(s, input("grade", "3")))) as Subject;
  assert.equal(summary(wrong).percent, 33);
  assert.equal(wrong.units[1].attempts, 1);
  const hint = (await call(turn(wrong, input("hint")))) as Subject;
  const reset = (await call({
    op: "resetChat",
    subject: s.id,
    unit: 1,
    revision: hint.revision,
  })) as Subject;
  assert.equal(reset.cuts[1], reset.messages.length);
  store.close();
  const next = new Store(dir);
  const desk = new Desk(next, { codex: fake() });
  const restored = next.get(s.id);
  assert.equal(restored.units[1].hints, 1);
  assert.equal(restored.units[1].lesson!.question, s.units[1].lesson!.question);
  const answer = input("grade", "6");
  const result = (await desk.handle(
    { id: randomUUID(), command: turn(restored, answer) },
    noop,
  )) as Subject;
  assert.equal(summary(result).percent, 67);
  assert.equal(result.units[1].passed!.attempt, "6");
  assert.equal(current(result), 2);
  assert.equal(result.units[1].card!.reps, 1);
  assert.equal(next.sync(), "");
  const folder = join(dir, "subjects", s.id);
  for (const file of [
    "STUDY.md",
    "events.jsonl",
    "course.json",
    "lessons/02.md",
    "journal/" + journal(result)[0].day + ".md",
  ])
    assert.ok(existsSync(join(folder, file)), file);
  assert.match(readFileSync(join(folder, "STUDY.md"), "utf8"), /2\/3/);
  assert.equal(next.list().subjects[0].percent, 67);
  next.close();
});
test("FSRS records a due review once, not by reading the lesson", async () => {
  const { s, store, call } = createDesk();
  const rate = {
    op: "review",
    subject: s.id,
    unit: 0,
    rating: 3,
    revision: s.revision,
  } as const;
  const id = randomUUID();
  const done = (await call(rate, id)) as Subject;
  assert.equal(done.units[0].card!.reps, 2);
  assert.equal(done.reviews.length, 1);
  await assert.rejects(call(rate, id), /다른 탭/);
  await assert.rejects(call({ ...rate, revision: done.revision }), /기한/);
  assert.equal(store.get(s.id).revision, done.revision);
  store.close();
});
test("solution forces a new exercise and prevents reused pass", async () => {
  const { s, store, call } = createDesk();
  const solved = (await call(turn(s, input("solve")))) as Subject;
  await assert.rejects(call(turn(solved, input("grade", "6"))), /새 문제/);
  const practice = (await call(turn(solved, input("practice")))) as Subject;
  assert.notEqual(
    practice.units[1].lesson!.question,
    s.units[1].lesson!.question,
  );
  assert.equal(practice.units[1].revealed, false);
  const passed = (await call(turn(practice, input("grade", "6")))) as Subject;
  await assert.rejects(call(turn(passed, input("grade", "6"))), /진행/);
  store.close();
});
test("duplicate delivery and two writers cannot double-credit a unit", async () => {
  const { dir, s, store, call } = createDesk();
  const second = new Store(dir);
  const req = randomUUID();
  const c = {
    op: "note",
    subject: s.id,
    revision: s.revision,
    unit: 1,
    text: "핵심 메모",
  } as const;
  const first = (await call(c, req)) as Subject;
  await assert.rejects(
    call({ ...c, revision: first.revision }, req),
    /이미 처리/,
  );
  assert.throws(
    () =>
      second.append(s.id, s.revision, randomUUID(), {
        type: "note",
        text: "stale",
        unit: 1,
      }),
    /다른 탭/,
  );
  assert.equal(second.get(s.id).notes.length, 1);
  assert.equal(second.sync(), "");
  store.close();
  second.close();
});
test("a cancelled response keeps the attempt, never credits completion", async () => {
  const { desk, store, s, call } = createDesk();
  desk.adapters.codex = fake(
    async (_s, _i, signal) =>
      new Promise((_, reject) =>
        signal.addEventListener("abort", () => reject(new Error("cancelled"))),
      ),
  );
  const req = randomUUID();
  const pending = call(turn(s, input("grade", "시도")), req);
  assert.equal(store.get(s.id).last?.input.text, "시도");
  await call({ op: "cancel", target: req });
  await assert.rejects(pending, /cancelled/);
  const r = store.get(s.id);
  assert.equal(summary(r).percent, 33);
  assert.equal(r.revision, s.revision + 1);
  store.close();
});
test("a later edit wins over a stale AI result", async () => {
  const { desk, store, s, call } = createDesk();
  desk.adapters.codex = fake(async (s, i) => {
    store.append(s.id, s.revision, randomUUID(), {
      type: "note",
      text: "새 메모",
      unit: 1,
    });
    return demoAnswer(s, i);
  });
  await assert.rejects(call(turn(s, input("grade", "6"))), /다른 탭/);
  assert.equal(store.get(s.id).notes.length, 1);
  assert.equal(summary(store.get(s.id)).percent, 33);
  store.close();
});
test("projection failure is reported, retried without losing the committed event", () => {
  const { store, dir, s } = createDesk();
  writeFileSync(join(dir, "subjects"), "blocked");
  assert.match(store.sync(), /DB/);
  assert.equal(store.get(s.id).id, s.id);
  renameSync(join(dir, "subjects"), join(dir, "block.txt"));
  assert.equal(store.sync(), "");
  store.close();
});
test("database write failure cannot show a fake pass", async () => {
  const { store, call, s } = createDesk();
  store.db.exec("PRAGMA query_only=1");
  await assert.rejects(call(turn(s, input("grade", "6"))));
  assert.equal(store.get(s.id).revision, s.revision);
  store.close();
});
test("export/import replays portable events as a new subject without overwriting", async () => {
  const { store, s, call } = createDesk();
  const exported = Archive.parse(
    JSON.parse(JSON.stringify(store.export(s.id))),
  );
  const copy = (await call({ op: "import", archive: exported })) as Subject;
  assert.notEqual(s.id, copy.id);
  assert.equal(handoff(s), handoff(copy));
  assert.deepEqual(s.units, copy.units);
  assert.equal(store.list().subjects.length, 2);
  assert.throws(() => project(randomUUID(), exported.events.slice(1)));
  store.close();
});
test("provider switch uses only requested provider; context and selected material survive", async () => {
  const { store, s, desk, call } = createDesk();
  let calls = 0;
  desk.adapters.codex = fake(async () => {
    throw Error("unexpected provider");
  });
  desk.adapters.claude = fake(async (s, i) => {
    calls++;
    const text = prompt(s, i);
    assert.match(text, /선택한 내용/);
    assert.doesNotMatch(text, /첨부하지 않은 자료/);
    assert.match(text, /범위와 산포/);
    return demoAnswer(s, i);
  });
  const add = (s: Subject, title: string, text: string) =>
    call({
      op: "material",
      subject: s.id,
      revision: s.revision,
      title,
      text,
    }) as Promise<Subject>;
  const r = await add(
    await add(s, "비공개", "첨부하지 않은 자료"),
    "교재",
    "선택한 내용",
  );
  const i = input("ask");
  i.session.provider = "claude";
  i.materials = [r.materials[1].id];
  const response = (await call(turn(r, i))) as Subject;
  assert.equal(calls, 1);
  assert.equal(response.messages.at(-1)!.provider, "claude");
  assert.equal(response.units[1].hints, 0);
  store.close();
});
test("malformed AI output and missing evidence cannot be committed", () => {
  const i = input("grade");
  for (const content of ["{", "{}", '{"verdict":"pass"}'])
    assert.throws(() => parseResult(i, content));
  const events = sample(0),
    request = randomUUID();
  const data = {
    type: "grade",
    result: {
      message: "pass",
      verdict: "pass",
      mistake: "",
      evidence: "?",
      next: "next",
      reviewAnswer: "",
    },
  } as RecordData;
  assert.throws(
    () =>
      project(randomUUID(), [
        ...events,
        entry(request, { type: "submit", input: i }),
        entry(request, data),
      ]),
    /근거/,
  );
  assert.equal(
    preview('{"message":"안녕\\n반가워","grade":3}'),
    "안녕\n반가워",
  );
  assert.equal(preview('{"reviewAnswer":"정답"}'), "");
  assert.doesNotMatch(JSON.stringify(schema(input("plan"))), /"proof"/);
});
test("native protocol handles fragmented frames, Unicode and large replies", () => {
  const items: unknown[] = [];
  const r = new Reader();
  const b = Buffer.concat([frame({ x: "😀" }), frame({ x: "통계" })]);
  for (const byte of b) r.read(Buffer.from([byte]), (v) => items.push(v));
  assert.deepEqual(items, [{ x: "😀" }, { x: "통계" }]);
  assert.throws(() => r.read(Buffer.from([255, 255, 255, 255]), noop));
  const payload = { text: "😀가".repeat(260000) };
  const frames = packets(randomUUID(), payload);
  const parts: string[] = [];
  for (const f of frames) {
    assert.ok(f.length < 1024 * 1024);
    new Reader().read(f, (v) => parts.push((v as any).part));
  }
  assert.deepEqual(JSON.parse(parts.join("")), payload);
});
test("reject path injection, unsupported operations and forged requests", () => {
  for (const command of [
    { op: "get", subject: "../outside" },
    { op: "exec", shell: "none" },
    { op: "list", path: "a" },
    { op: "time", subject: randomUUID(), seconds: 91 },
  ]) {
    assert.throws(() => validateEnvelope({ id: randomUUID(), command }));
  }
});
