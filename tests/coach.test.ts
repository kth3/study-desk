import { test } from "node:test";
import { strict as assert } from "node:assert";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { Store } from "../host/store.ts";
import { coach } from "../host/coach.ts";
import { sample } from "../examples/demo.ts";
import { dotBrief } from "../core/dot.ts";
import { entry, defaults } from "../core/contracts.ts";
import { project, current, summary } from "../core/learning.ts";
const uuid = () => crypto.randomUUID();
test("coach contract: minimal scope, claimed, stale, done and daily duplicate", () => {
  const root = mkdtempSync(join(tmpdir(), "desk-coach-")),
    dir = join(root, "coach");
  const st = new Store(root);
  st.sync();
  assert.equal(coach(dir, "status").state, "empty");
  const s = st.start(uuid(), sample(0));
  st.sync();
  const text = readFileSync(join(dir, "summary.json"), "utf8");
  for (const field of [
    "profile",
    "goal",
    "attempt",
    "material",
    "question",
    "evidence",
    "messages",
    s.id,
    root,
  ])
    assert.ok(!text.includes(field));
  const brief = dotBrief(st.list());
  assert.ok(
    brief.includes(dir) &&
      brief.includes("node coach.cjs status") &&
      !brief.includes(s.profile.title),
  );
  const first = coach(dir, "claim");
  assert.equal(first.state, "started");
  assert.equal(coach(dir, "claim").state, "claimed");
  const put = (id: string) =>
    writeFileSync(
      join(dir, "draft-" + id + ".json"),
      JSON.stringify({
        action: "복습",
        reason: "기한",
        practice: "직접 예를 만들어 봐.",
      }),
    );
  put(first.id!);
  assert.equal(coach(dir, "apply", first.id).notify, true);
  assert.equal(coach(dir, "apply", first.id).notify, undefined);
  assert.equal(st.list().advice?.action, "복습");
  st.append(s.id, s.revision, uuid(), {
    type: "note",
    unit: 1,
    text: "보내지 않는 메모",
  });
  st.sync();
  assert.equal(st.list().advice, undefined);
  assert.throws(() => coach(dir, "apply", first.id), /Stale/);
  const changed = coach(dir, "claim");
  writeFileSync(
    join(dir, changed.file!),
    JSON.stringify({ command: "forbidden" }),
  );
  assert.throws(() => coach(dir, "apply", changed.id));
  put(changed.id!);
  assert.equal(coach(dir, "apply", changed.id).notify, false);
  assert.equal(st.get(s.id).notes[0].text, "보내지 않는 메모");
  st.close();
});
test("free navigation and extra lessons preserve work; no skipped credit", () => {
  const events = sample(0),
    id = uuid(),
    before = project(id, events);
  const r = uuid(),
    lesson = before.units[0].lesson!;
  events.push(
    entry(r, {
      type: "submit",
      input: {
        intent: "extend",
        text: "내 주제로 심화",
        unit: 1,
        quote: "",
        materials: [],
        session: defaults,
      },
    }),
    entry(r, {
      type: "extend",
      result: { title: "심화", objective: "응용", criterion: "풀이", lesson },
    }),
  );
  const s = project(id, events);
  assert.equal(current(s), 3);
  assert.equal(summary(s).passed, 1);
  events.push(entry(uuid(), { type: "focus", unit: 1 }));
  assert.equal(current(project(id, events)), 1);
});
