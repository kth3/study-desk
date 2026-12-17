import { chromium, expect } from "@playwright/test";
import { join } from "node:path";
import { readFileSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
const root = process.argv[2],
  live = process.argv[3] === "live";
const config = JSON.parse(
  readFileSync(join(root, "app/host/config.local.json"), "utf8"),
);
const ext = join(root, "app/extension");
const url = "chrome-extension://" + config.extensionId + "/index.html";
const context = await chromium.launchPersistentContext("", {
  channel: "chromium",
  headless: true,
  viewport: { width: 1440, height: 960 },
  args: ["--disable-extensions-except=" + ext, "--load-extension=" + ext],
});
const errors = [];
const page = async () => {
  const p = await context.newPage();
  p.setDefaultTimeout(live ? 240000 : 10000);
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text().slice(0, 150));
  });
  if (!live) await p.clock.install();
  await p.goto(url);
  await p.locator(".heading, .offline").first().waitFor({ timeout: 12000 });
  if (await p.locator(".offline").count())
    throw Error(await p.locator(".offline").innerText());
  await p.locator(".statusDot.ready").waitFor({ timeout: 30000 });
  return p;
};
let p;
try {
  p = await page();
  const button = (name) => p.getByRole("button", { name, exact: true });
  const waitText = async (text) =>
    p.getByText(text, { exact: false }).first().waitFor();
  const counter = (what) =>
    readFileSync(join(config.folder, ".session/trace.txt"), "utf8")
      .split(/\r?\n/)
      .filter((l) => l === what).length;
  await p.locator("#modelButton").click();
  await p.locator("#model").selectOption(live ? "gpt-6.2-sol" : "sample-tutor");
  await p.locator(".flyout select").last().selectOption("medium");
  if (!live) {
    await waitText("5시간 77%");
    assert.equal(counter("codex:turn/start"), 0);
    await p.locator(".flyout input[type=checkbox]").uncheck();
    await p.locator("#refreshQuota").click();
    await expect
      .poll(() => counter("codex:account/rateLimits/read"))
      .toBeGreaterThan(1);
    await expect(p.locator("#refreshQuota")).toBeEnabled();
    await p.clock.fastForward(310000);
    await expect
      .poll(() => counter("codex:account/rateLimits/read"))
      .toBeGreaterThan(2);
    assert.equal(counter("codex:turn/start"), 0);
  } else {
    await p.locator(".quotaGroup").first().waitFor({ timeout: 30000 });
    console.log(
      "Live: logged in, quota intervals:",
      await p.locator(".quotaRow .row span").allTextContents(),
    );
  }
  await p.locator("#modelButton").click();
  const initial = live ? 0 : counter("codex:account/rateLimits/read");
  await button("새 과목").click();
  await p.locator("#title").fill("통계 기초");
  await p
    .locator("[name=goal]")
    .fill(
      "파이썬 statistics.mean 함수의 문서와 산술평균 계산법을 익힌다. 두 단원으로 계획해 줘. 첫 단원 통과 기준은 값 2,4,6의 산술평균을 계산식으로 구하기로 정하고 첫 문제는 이 세 숫자의 평균을 묻는 문제로 내 줘.",
    );
  await p.locator("[name=background]").fill("기초 사칙연산은 알아요.");
  await button("첫 수업 만들기").click();
  const check = async (selector) => {
    await p
      .locator(selector + ",.failure")
      .first()
      .waitFor();
    if (await p.locator(".failure").count())
      throw Error("App error: " + (await p.locator(".failure").innerText()));
  };
  await check("#grade");
  if (live) {
    console.log(
      "Live: validated lesson source badges",
      await p.locator(".reading .sources summary").count(),
    );
    assert.ok(await p.locator(".reading .sources summary").count());
  } else
    await expect
      .poll(() => counter("codex:account/rateLimits/read"))
      .toBeGreaterThan(initial);
  await p.locator("#grade").fill("19");
  await button("답안 제출").click();
  await check(".feedback");
  await button("힌트").click();
  await waitText("힌트 1회");
  await button("새 대화").click();
  await waitText("어디가 궁금해?");
  await p.close();
  p = await page();
  await button("수업 열기").click();
  await waitText("힌트 1회");
  if (!live) {
    await p.locator("#ask").fill("slow-test");
    await p.locator("#ask").press("Enter");
    await button("중지").click();
    await p.locator(".failure").waitFor();
    await p.locator(".failure .icon").click();
    await p.locator("#modelButton").click();
    await p.locator("#provider").selectOption("claude");
    await p.locator(".statusDot.ready").waitFor();
    await p.locator("#modelButton").click();
    assert.equal(counter("claude:turn"), 0);
  }
  await p.locator("#grade").fill("(2+4+6)/3=4");
  await button("답안 제출").click();
  await check(".passed");
  if (!live) {
    assert.equal(counter("claude:turn"), 1);
    await waitText("5시간 75%");
  }
  await button("홈으로").click();
  await waitText("50%");
  if (!live) {
    await button("Dot 관리 요청 복사").click();
    const instructions = await p.locator("#dotText").inputValue();
    assert.ok(
      instructions.includes("coach.cjs claim") &&
        !instructions.includes("(2+4+6)"),
    );
    await p.keyboard.press("Escape");
    const cwd = join(config.folder, "coach");
    const coach = (...args) =>
      JSON.parse(
        execFileSync(process.execPath, ["coach.cjs", ...args], {
          cwd,
          encoding: "utf8",
        }),
      );
    const a = coach("claim");
    assert.equal(a.state, "started");
    writeFileSync(
      join(cwd, a.file),
      JSON.stringify({
        action: "누적 복습 제안",
        reason: "한 단원 통과",
        practice: "새 예제로 설명해 봐.",
      }),
    );
    assert.equal(coach("apply", a.id).notify, true);
    assert.equal(coach("status").state, "done");
    await p.clock.fastForward(16000);
    await waitText("누적 복습 제안");
    assert.equal(counter("claude:turn"), 1);
  }
  await button("학습 일지").click();
  await waitText("(2+4+6)/3=4");
  assert.deepEqual(errors, []);
  console.log(
    "Native Messaging:",
    live ? "live Codex" : "simulated providers",
    "→ new course → retry → hint → new chat → reopen → pass → progress and journal OK",
  );
} catch (error) {
  if (p && !p.isClosed())
    console.error(
      "Browser state:",
      (await p.locator(".failure,.warning,.offline").allTextContents()).join(
        "; ",
      ),
      errors.slice(0, 3),
    );
  throw error;
} finally {
  await context.close();
}
