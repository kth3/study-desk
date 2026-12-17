import { chromium } from "@playwright/test";
import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
import { mkdirSync } from "node:fs";
const root = "test-results";
mkdirSync(root, { recursive: true });
const browser = await chromium.launch();
try {
  const errors = [];
  const p = await browser.newPage({ viewport: { width: 1440, height: 960 } });
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("request", (request) => {
    if (request.url().startsWith("http")) errors.push(request.url());
  });
  p.setDefaultTimeout(5000);
  const url = pathToFileURL("dist/extension/index.html").href;
  await p.goto(url);
  const button = (name) => p.getByRole("button", { name, exact: true });
  const snap = (name) =>
    p.screenshot({ path: root + "/" + name + ".png", animations: "disabled" });
  const visible = async (text) =>
    p.getByText(text, { exact: false }).first().waitFor();
  await visible("나의 학습실");
  assert.equal(await p.locator(".loading").count(), 0);
  assert.equal(await p.locator(".tile").count(), 3);
  await snap("dashboard");
  await button("수업 열기").click();
  await p.locator(".reading").waitFor();
  await snap("classroom");
  assert.ok((await p.locator("math").count()) > 0, "math not rendered");
  await p.locator("#grade").fill("2");
  await button("답안 제출").click();
  await visible("시도 1회");
  await button("힌트").click();
  await visible("힌트 1회");
  await button("새 대화").click();
  await visible("어디가 궁금해?");
  await p.reload();
  await button("수업 열기").click();
  await visible("힌트 1회");
  await p.locator("#ask").fill("일상에서 쓰는 예를 알려 줘.");
  await p.locator("#ask").press("Enter");
  await visible("실제 AI는 연결하지");
  await button("메모").click();
  await p
    .locator("#note")
    .fill(
      "내 설명: 최댓값 - 최솟값\n<img src=https://example.org/x onerror=alert(1)> [bad](javascript:alert(1))",
    );
  await button("메모 저장").click();
  await visible("내 설명: 최댓값");
  assert.equal(
    await p.locator(".note img,.note a[href^=javascript]").count(),
    0,
  );
  await button("자료").click();
  await button("추가").click();
  await p.locator("#resourceTitle").fill("연습 노트");
  await p.locator("#resourceContent").fill("관측값의 최댓값과 최솟값");
  await button("자료 저장").click();
  await visible("연습 노트");
  await p.locator(".note [type=checkbox]").check();
  await button("1개 첨부하고 질문").click();
  await p.locator("#grade").fill("6");
  await button("답안 제출").click();
  await visible("통과 · 피드백");
  await snap("feedback");
  await button("홈으로").click();
  await visible("67%");
  await button("학습 일지").click();
  await visible("내 설명: 최댓값");
  await p.locator("nav button").nth(2).click();
  await button("복습 시작").click();
  await button("해설 확인").click();
  await button("알맞음").click();
  await visible("지금 복습할 카드 2장");
  await button("내 과목").click();
  await p.locator(".courseRow").first().waitFor();
  const downloadPromise = p.waitForEvent("download");
  await button("백업 JSON").first().click();
  const dl = await downloadPromise;
  assert.ok(dl.suggestedFilename().endsWith(".json"));
  await button("보관").first().click();
  await button("보관함").click();
  await button("복원").click();
  await button("홈").click();
  await visible("나의 학습실");
  for (const w of [1280, 1024, 768, 390]) {
    await p.setViewportSize({ width: w, height: 844 });
    assert.ok(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      "home overflow " + w,
    );
    if (w === 390) await snap("mobile-home");
    await button("수업 열기").click();
    await p.locator(".reading").waitFor();
    assert.ok(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      "lesson overflow " + w,
    );
    if (w === 390) {
      await snap("mobile-lesson");
      await p.locator(".readerBar .chatToggle").click();
      await p.locator(".chat.visible").waitFor();
      await button("패널 닫기").click();
    }
    await button("홈으로").click();
    await visible("나의 학습실");
  }
  assert.deepEqual(errors, []);
  console.log(
    "Demo · 5 widths · grade/hint/reopen/notes/material/review/download/archive · no page errors or HTTP requests",
  );
} finally {
  await browser.close();
}
