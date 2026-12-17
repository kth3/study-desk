import { test } from "node:test";
import assert from "node:assert/strict";
import { mainBucket, needsPoll, normalizeQuota } from "../core/quota.ts";
import { claudeQuota } from "../providers/claude.ts";
import {
  plainText,
  safeURL,
  publicAddress,
  cue,
  verifySource,
  checked,
} from "../providers/sources.ts";
import {
  type Source,
  defaults,
  type Input,
  type RecordData,
} from "../core/contracts.ts";
import { project } from "../core/learning.ts";
import { sample } from "../examples/demo.ts";
const signal = new AbortController().signal;
const src: Source = {
  title: "수학",
  url: "https://example.org/data",
  excerpt: "가장 큰 값에서 가장 작은 값을 빼면",
  relevance: "범위를 구하는 법",
  transcript: "",
};
test("subscription: actual window lengths, remaining not used, multi-bucket and empty fallback", () => {
  const multi = normalizeQuota(
    {
      accountId: "never-export",
      ordinaryUsageAllowed: false,
      rateLimitsByLimitId: {
        codex: {
          primary: {
            usedPercent: 68,
            resetsAt: 1700000000,
            windowDurationMins: 300,
          },
          secondary: { usedPercent: 40, windowDurationMins: 10080 },
        },
        extra: { primary: { usedPercent: 100 } },
      },
    },
    1000,
  );
  assert.equal(multi.allowed, false);
  assert.doesNotMatch(JSON.stringify(multi), /never-export/);
  assert.deepEqual(mainBucket(multi, "")!.windows, [
    { name: "5시간", remaining: 32, reset: 1700000000000 },
    { name: "주간", remaining: 60, reset: null },
  ]);
  assert.equal(mainBucket(multi, "extra")!.windows[0].remaining, 0);
  assert.equal(
    normalizeQuota({ rateLimits: { primary: { usedPercent: 0 } } }).buckets[0]
      .windows[0].remaining,
    100,
  );
  assert.equal(
    normalizeQuota({ rateLimits: { primary: {} } }).buckets.length,
    0,
  );
  assert.equal(needsPoll(multi, 300999), false);
  assert.equal(needsPoll(multi, 301000), true);
  const expired = normalizeQuota(
    { rateLimits: { primary: { usedPercent: 30, resetsAt: 12 } } },
    10000,
  );
  assert.equal(needsPoll(expired, 12000), true);
});
test("Claude rate_limit_event is optional and already a fraction", () => {
  assert.equal(claudeQuota({}), undefined);
  assert.deepEqual(
    claudeQuota({
      rate_limit_info: {
        unifiedWindows: { five_hour: { utilization: 0.123, resetsAt: 125 } },
      },
    })?.buckets[0].windows[0],
    { name: "5시간", remaining: 87.7, reset: 125000 },
  );
});
test("reject private targets and unsafe URLs before reading a source", () => {
  for (const a of [
    "127.0.0.1",
    "0.0.0.0",
    "10.1.2.3",
    "169.254.0.1",
    "192.168.1.1",
    "::1",
    "::ffff:10.0.0.1",
    "fd00::1",
    "fe80::1",
    "100.64.0.5",
  ])
    assert.equal(publicAddress(a), false, a);
  assert.ok(publicAddress("1.1.1.1"));
  for (const u of [
    "file:///test",
    "http://example.com",
    "https://localhost",
    "https://user@example.com",
    "https://example.com:8443",
    "https://127.1",
    "https://[::1]",
  ])
    assert.throws(() => safeURL(u));
});
test("a search snippet, hidden script, or fabricated phrase cannot be cited", async () => {
  const html =
    "<script>가장 큰 값에서 가장 작은 값을 빼면</script><article>내용 없음</article>";
  assert.doesNotMatch(plainText(html), /가장 큰/);
  const read = async (url: string) => ({ url, text: plainText(html), html });
  await assert.rejects(verifySource(src, signal, read));
  const s = project(crypto.randomUUID(), sample(0));
  const inp: Input = {
    intent: "ask",
    text: "궁금",
    quote: "",
    unit: 1,
    materials: [],
    session: defaults,
  };
  const data: RecordData = {
    type: "reply",
    result: { message: "자료에 근거함", sources: [src] },
  };
  const checkedResult = await checked(s, inp, data, signal, read);
  assert.equal(checkedResult.missing, true);
  assert.equal(data.result.sources.length, 0);
  const ok = await verifySource(src, signal, async (url) => ({
    url,
    text: "가장 큰 값에서\n 가장 작은 값을 빼면 범위다.",
    html: "",
  }));
  assert.equal(ok.proof?.kind, "text");
});
test("timestamps require a matching visible transcript cue; never infer screen inspection", async () => {
  const v = {
    ...src,
    url: "https://youtu.be/abcdefghijk?t=900",
    transcript: "https://example.org/transcript",
  };
  const read = (text: string) => async (url: string) => ({
    url,
    text,
    html: "https://www.youtube.com/watch?v=abcdefghijk\n" + text,
  });
  const result = await verifySource(
    v,
    signal,
    read("자막\n[01:24] " + src.excerpt),
  );
  assert.equal(result.url, "https://www.youtube.com/watch?v=abcdefghijk&t=84s");
  assert.equal(result.proof?.kind, "captions");
  assert.equal(
    cue("00:01:20.000 --> 00:01:22.000\n" + src.excerpt, src.excerpt),
    80,
  );
  assert.equal(cue("01:66 " + src.excerpt, src.excerpt), null);
  const noTime = await verifySource(v, signal, read("자막\n" + src.excerpt));
  assert.equal(noTime.proof?.start, null);
  assert.doesNotMatch(noTime.url, /t=/);
  await assert.rejects(
    verifySource(v, signal, async (url) => ({
      url,
      text: src.excerpt,
      html: "unrelated",
    })),
  );
});
