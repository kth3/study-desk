// Test double only. Not packaged with the app.
import { createInterface } from "node:readline";
import { appendFileSync } from "node:fs";
import { join } from "node:path";
const out = (data) => process.stdout.write(JSON.stringify(data) + "\n");
const mark = (label) =>
  appendFileSync(join(process.cwd(), "trace.txt"), label + "\n", "utf8");
const lesson = {
  body: "## 하나씩 더하기\n\n세 수의 합을 자료의 개수로 나눠 봐.",
  example: "1과 3의 산술평균은 2야.",
  question: "2, 4, 6의 평균은?",
  sources: [],
};
function answer(input) {
  if (input.startsWith("Design"))
    return {
      intro: "학습 순서를 정했어.",
      units: [
        {
          title: "산술평균",
          objective: "합을 개수로 나누기",
          criterion: "식을 쓰고 정확한 값을 제시한다.",
        },
        {
          title: "가중평균",
          objective: "비중을 고려하기",
          criterion: "정확한 값을 제시한다.",
        },
      ],
      first: lesson,
    };
  if (input.startsWith("Evaluate")) {
    const pass = input.includes('"submission":"(2+4+6)/3=4"');
    return {
      message: pass ? "확인했어. 통과!" : "다시 시도해 봐.",
      verdict: pass ? "pass" : "retry",
      evidence: pass ? "올바른 식을 썼어." : "제출한 값은 평균과 달라.",
      mistake: pass ? "" : "개수를 확인해.",
      next: "새 문제 풀기",
      reviewAnswer: pass ? "12 ÷ 3 = 4" : "",
    };
  }
  if (input.startsWith("Give ONE"))
    return { message: "더한 값이 몇 개인지 세어 봐.", sources: [] };
  if (input.startsWith("Write the lesson")) return lesson;
  return { message: "다른 관점에서 살펴보자.", sources: [] };
}
if (process.argv.includes("auth")) {
  mark("claude:auth");
  out({ loggedIn: true });
} else if (process.argv.includes("-p")) {
  mark("claude:turn");
  let body = "";
  for await (const chunk of process.stdin) body += chunk;
  out({
    type: "rate_limit_event",
    rate_limit_info: {
      unifiedWindows: {
        five_hour: {
          utilization: 0.25,
          resetsAt: Math.floor(Date.now() / 1000) + 6000,
        },
      },
    },
  });
  out({ type: "result", is_error: false, structured_output: answer(body) });
} else {
  for await (const line of createInterface({ input: process.stdin })) {
    const { method, params, id } = JSON.parse(line);
    mark("codex:" + method);
    if (id === undefined) continue;
    const send = (result) => out({ id, result });
    if (method === "account/read") send({ account: { type: "chatgpt" } });
    else if (method === "account/rateLimits/read")
      send({
        rateLimitsByLimitId: {
          codex: {
            primary: {
              usedPercent: 23,
              windowDurationMins: 300,
              resetsAt: Math.floor(Date.now() / 1000) + 3600,
            },
            secondary: {
              usedPercent: 41,
              windowDurationMins: 10080,
              resetsAt: Math.floor(Date.now() / 1000) + 86400,
            },
          },
        },
      });
    else if (method === "model/list")
      send({
        data: [
          {
            model: "sample-tutor",
            displayName: "Sample Tutor",
            supportedReasoningEfforts: [{ reasoningEffort: "medium" }],
            isDefault: true,
          },
        ],
      });
    else if (method === "thread/start") send({ thread: { id: "local-test" } });
    else if (method === "turn/start") {
      send({});
      const input = params.input[0].text,
        threadId = "local-test";
      const text = JSON.stringify(answer(input));
      out({
        method: "item/agentMessage/delta",
        params: { threadId, delta: text.slice(0, 18) },
      });
      await new Promise((r) =>
        setTimeout(r, input.includes("slow-test") ? 12000 : 100),
      );
      out({
        method: "item/completed",
        params: { threadId, item: { type: "agentMessage", text } },
      });
      out({
        method: "turn/completed",
        params: { threadId, turn: { status: "completed" } },
      });
    } else send({});
  }
}
