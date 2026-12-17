import { html, nothing } from "lit";
import { keyed } from "lit/directives/keyed.js";
import {
  ArrowRight,
  BookOpen,
  Bookmark,
  Check,
  CheckCircle2,
  ChevronRight,
  ClipboardCheck,
  FileText,
  Lightbulb,
  Link2,
  ListTree,
  MessageCircle,
  NotebookPen,
  Paperclip,
  Plus,
  Quote,
  RefreshCw,
  SendHorizontal,
  Sparkles,
  Square,
  X,
} from "lucide";
import {
  current,
  progress,
  type Subject,
  type Unit,
  type Message,
} from "../core/learning.ts";
import { date, icon, md, num, pct, sources } from "./ui.ts";
import type { App } from "./app.ts";
function togglePanel(a: App, panel: App["panel"]) {
  a.panel = panel;
  a.chat = true;
  a.draw();
  if (panel === "tutor") a.bottom();
}
function outline(a: App, s: Subject) {
  const p = progress(s);
  return html`<aside class="outline ${a.outline ? "visible" : ""}">
    <div class="row spread">
      <h3>${icon(ListTree, 18)} 학습 순서</h3>
      <button
        aria-label="목차 닫기"
        class="icon outlineToggle"
        @click=${() => {
          a.outline = false;
          a.draw();
        }}
      >
        ${icon(X)}
      </button>
    </div>
    <div class="row spread outProgress">
      <span>${p.passed} / ${p.total} 단원</span
      ><b>${p.total ? p.percent + "%" : "계획 전"}</b>
    </div>
    ${pct(p.percent)}
    <div class="syllabus">
      ${s.units.map(
        (u, i) =>
          html`<button
            ?disabled=${a.busy || (a.demo && !u.lesson && i !== current(s))}
            class=${i === a.step ? "chosen" : ""}
            @click=${() => a.select(i)}
          >
            <span class="stepNum ${u.passed ? "done" : ""}"
              >${u.passed ? icon(Check, 14) : num(i + 1)}</span
            ><span>${u.title}</span
            >${i === current(s) && !u.passed ? icon(Bookmark, 13) : nothing}
          </button>`,
      )}
    </div>
    ${
      a.demo
        ? nothing
        : html`<button
            class="soft extra"
            ?disabled=${a.busy || !s.units.length}
            @click=${() => {
              a.modal = "extend";
              a.draw();
            }}
          >
            ${icon(Plus, 16)} 원하는 수업 추가
          </button>`
    }
    <div class="purpose">
      <small>${icon(Bookmark, 14)} 나의 목표</small>${s.profile.goal}
    </div>
  </aside>`;
}
function draft(a: App, kind: "grade" | "ask" | "note", placeholder: string) {
  const k = a.key + ":" + kind;
  const submit = () => {
    const value = a.drafts.get(k)?.trim();
    if (!value) {
      a.toast("먼저 내용을 입력해 줘.");
      return;
    }
    if (kind === "note")
      void a.mutate(
        { op: "note", ...a.target, unit: a.step, text: value },
        "일지에 메모를 남겼어.",
      );
    else void a.turn(kind, value);
  };
  return html`<form
    class="draft ${kind}"
    @submit=${(e: Event) => {
      e.preventDefault();
      submit();
    }}
  >
    <textarea
      placeholder=${placeholder}
      aria-label=${placeholder}
      id=${kind}
      .value=${a.drafts.get(k) || ""}
      ?disabled=${a.busy}
      rows=${kind === "grade" ? 3 : 2}
      maxlength=${kind === "note" ? 8000 : 6000}
      @input=${(e: Event) => a.drafts.set(k, (e.target as HTMLTextAreaElement).value)}
      @keydown=${(e: KeyboardEvent) => {
        if (
          !e.isComposing &&
          e.key === "Enter" &&
          !e.shiftKey &&
          (kind === "ask" || e.ctrlKey || e.metaKey)
        ) {
          e.preventDefault();
          submit();
        }
      }}
    ></textarea>
    <div class="row spread">
      ${kind === "ask" ? html`<button type="button" title="자료 첨부" aria-label="자료 첨부" class="icon" @click=${() => togglePanel(a, "materials")}>${icon(Paperclip, 17)}</button>` : html`<small>Ctrl + Enter</small>`}
      ${a.requestId && kind === "ask" && !a.demo ? html`<button type="button" class="soft" @click=${() => a.cancel()}>${icon(Square, 13)} 중지</button>` : html`<button type="submit" class="primary" ?disabled=${a.busy} aria-label=${kind === "ask" ? "질문 전송" : kind === "note" ? "메모 저장" : "답안 제출"}>${kind === "ask" ? icon(SendHorizontal, 17) : kind === "note" ? "메모 저장" : "답안 제출"}</button>`}
    </div>
  </form>`;
}
function exercise(a: App, s: Subject, u: Unit) {
  const last = [...s.messages]
    .reverse()
    .find((m) => m.intent === "grade" && m.unit === a.step && m.grade);
  return html`<section class="exercise" id="exercise">
    <div class="row spread">
      <h3>${icon(ClipboardCheck)} 확인 문제</h3>
      ${u.passed ? html`<span class="passed">${icon(CheckCircle2, 16)} 통과</span>` : html`<small>시도 ${u.attempts}회 · 힌트 ${u.hints}회</small>`}
    </div>
    ${md(u.lesson!.question)}
    <details>
      <summary>통과 기준</summary>
      <p>${u.criterion}</p>
    </details>
    ${
      u.passed
        ? html`<div class="solution">
              <small>내 답안</small>
              <p class="plain">${u.passed.attempt}</p>
              ${md(u.passed.evidence)}
            </div>
            ${s.units.some((v) => !v.passed) ? html`<button class="primary" ?disabled=${a.busy} @click=${() => a.select(current(s))}>다음 단원 ${icon(ArrowRight, 16)}</button>` : html`<button class="primary" @click=${() => a.nav("reviews")}>복습 일정 확인</button>`}`
        : a.step !== current(s)
          ? html`<button
              class="primary"
              ?disabled=${a.busy}
              @click=${() => a.mutate({ op: "focus", ...a.target, unit: a.step }, "이 단원에서 계속할게.")}
            >
              이 단원에서 이어가기
            </button>`
          : u.revealed
            ? html`<p>풀이를 확인했으니 다른 문제로 실력을 확인해 보자.</p>
                <button
                  class="primary"
                  ?disabled=${a.busy}
                  @click=${() => a.turn("practice")}
                >
                  새 문제 받기
                </button>`
            : html`${last && u.next ? html`<p class="feedback">${last.grade?.mistake} ${u.next}</p>` : nothing}
                ${draft(a, "grade", "내 답과 풀이를 적어 봐.")}
                <div class="row wrap hints">
                  <button
                    class="soft"
                    ?disabled=${a.busy}
                    @click=${() => a.turn("hint")}
                  >
                    ${icon(Lightbulb, 15)} 힌트
                  </button>
                  <button
                    class="soft"
                    ?disabled=${a.busy}
                    @click=${() => a.turn("solve")}
                  >
                    풀이 보기
                  </button>
                  <button
                    class="soft"
                    ?disabled=${a.busy}
                    @click=${() => a.turn("practice")}
                  >
                    다른 문제
                  </button>
                </div>`
    }
  </section>`;
}
function textbook(a: App, s: Subject, u: Unit | undefined) {
  if (!u?.lesson)
    return html`<article class="reading preparing">
      <span class="overline"
        >${icon(BookOpen)} ${u ? "다음 단원" : "시작하기"}</span
      >
      <h1>${u?.title || s.profile.title}</h1>
      <p>${u?.objective || s.profile.goal}</p>
      ${
        a.requestId
          ? html`<p class="thinking">
                ${u ? "교재와 예제를 준비하고 있어…" : "학습 계획과 첫 교재를 준비하고 있어…"}
              </p>
              ${a.buffer ? md(a.buffer) : nothing}`
          : html`<button
              class="primary"
              ?disabled=${a.busy}
              @click=${() => a.turn(u ? "lesson" : "plan")}
            >
              ${u ? "수업 시작" : "첫 수업 만들기"} ${icon(ArrowRight, 16)}
            </button>`
      }
    </article>`;
  const quote = () => {
    const sel = window.getSelection();
    if (
      !sel?.toString().trim() ||
      !sel.anchorNode ||
      !document.querySelector(".reading")?.contains(sel.anchorNode)
    ) {
      a.toast("교재에서 궁금한 문장을 먼저 드래그해 줘.");
      return;
    }
    a.quote = sel.toString().slice(0, 1600);
    togglePanel(a, "tutor");
    document.getElementById("ask")?.focus();
  };
  return html`<article class="reading">
    <div class="row spread">
      <span class="overline">LESSON ${num(a.step + 1)}</span
      ><button
        class="link muted"
        @mousedown=${(e: Event) => e.preventDefault()}
        @click=${quote}
      >
        ${icon(Quote, 15)} 선택 문장 질문
      </button>
    </div>
    <h1>${u.title}</h1>
    <p class="objective">${u.objective}</p>
    ${md(u.lesson.body)}
    <div class="example">
      <h3>${icon(Lightbulb, 17)} 예제로 이해하기</h3>
      ${md(u.lesson.example)}
    </div>
    ${sources(u.lesson.sources)} ${exercise(a, s, u)}
  </article>`;
}
function bubble(s: Subject, m: Message) {
  return html`<article class="bubble ${m.who}">
    ${
      m.who === "user"
        ? html`${m.quote ? html`<blockquote>${m.quote}</blockquote>` : nothing}
            ${m.materials?.map((id) => html`<small>${icon(Paperclip, 13)} ${s.materials.find((x) => x.id === id)?.title}</small>`)}
            <div class="plain">${m.text}</div>`
        : html`<div class="speaker">
              ${icon(Sparkles, 15)}
              ${m.grade ? (m.grade.verdict === "pass" ? "통과 · 피드백" : "다시 연습") : "튜터"}<small
                >${[m.provider, m.model].filter(Boolean).join(" · ")}</small
              >
            </div>
            ${md(m.text)}${sources(m.sources)}`
    }
  </article>`;
}
function tutor(a: App, s: Subject) {
  const messages = s.messages
    .slice(s.cuts[a.step] ?? 0)
    .filter((m) => m.unit === a.step);
  const last = s.last?.input;
  return html`<div class="messages" aria-live="polite">
      ${messages.map((m) => bubble(s, m))}
      ${
        !messages.length && !a.sending
          ? html`<div class="chatWelcome">
              ${icon(Sparkles, 23)}<b>어디가 궁금해?</b>
              <p>
                교재에서 문장을 선택해 질문하거나 예시를 더 요청할 수 있어. 새
                대화도 학습 위치와 힌트를 기억해.
              </p>
            </div>`
          : nothing
      }
      ${
        a.sending
          ? html`<article class="bubble user">
                <div class="plain">${a.sending.text}</div>
              </article>
              <article class="bubble tutor">
                <span class="speaker">${icon(Sparkles, 15)} 튜터</span
                >${a.buffer ? html`<div class="plain">${a.buffer}</div>` : html`<span class="thinking">생각하고 있어…</span>`}
              </article>`
          : nothing
      }
      ${!a.busy && last && last.unit === a.step ? html`<button class="soft" @click=${() => a.turn(last.intent, "", last)}>${icon(RefreshCw, 15)} 중단된 요청 다시 보내기</button>` : nothing}
    </div>
    <div class="composer">
      ${
        s.units[a.step]?.lesson
          ? html` ${messages.length ? html`<button class="link muted newchat" ?disabled=${a.busy} title="진도와 학습 기록은 유지하고 대화만 새로 시작해." @click=${() => a.mutate({ op: "resetChat", ...a.target, unit: a.step }, "진도를 유지한 채 새 대화를 시작했어.")}>${icon(Plus, 14)} 새 대화</button>` : nothing}
              ${
                a.quote
                  ? html`<button
                      class="quote"
                      @click=${() => {
                        a.quote = "";
                        a.draw();
                      }}
                    >
                      ${icon(Quote, 14)}<span>${a.quote}</span>${icon(X, 14)}
                    </button>`
                  : nothing
              }
              ${a.attached.map(
                (id) =>
                  html`<button
                    class="quote"
                    @click=${() => {
                      a.attached = a.attached.filter((x) => x !== id);
                      a.draw();
                    }}
                  >
                    ${icon(Link2, 14)}<span>${s.materials.find((m) => m.id === id)?.title}</span>${icon(X, 14)}
                  </button>`,
              )}
              ${draft(a, "ask", "튜터에게 질문하기")}
              <small>Enter 전송 · Shift + Enter 줄바꿈</small>`
          : a.requestId && !a.demo
            ? html`<button class="soft" @click=${() => a.cancel()}>
                ${icon(Square, 14)} 생성 중지
              </button>`
            : nothing
      }
    </div>`;
}
function notebook(a: App, s: Subject) {
  return html`<div class="panelList">
    <h3>단원 메모</h3>
    ${s.units[a.step]?.lesson ? draft(a, "note", "기억할 내용을 적어 둬.") : html`<p>수업을 시작한 뒤 메모할 수 있어.</p>`}
    ${s.notes
      .filter((n) => n.unit === a.step)
      .reverse()
      .map(
        (n) =>
          html`<div class="note">
            <small>${date(n.at, true)}</small>${md(n.text)}
          </div>`,
      )}
  </div>`;
}
function materials(a: App, s: Subject) {
  return html`<div class="panelList">
    <div class="row spread">
      <h3>과목 자료</h3>
      <button
        class="soft"
        @click=${() => {
          a.modal = "resource";
          a.draw();
        }}
      >
        ${icon(Plus, 15)} 추가
      </button>
    </div>
    <p>
      다음 요청에 첨부할 자료를 최대 3개 선택해. 각 자료의 앞 12,000자가 전송돼.
    </p>
    ${s.materials.map(
      (m) =>
        html`<div class="note">
          <label class="row"
            ><input
              type="checkbox"
              .checked=${a.attached.includes(m.id)}
              ?disabled=${!a.attached.includes(m.id) && a.attached.length >= 3}
              @change=${() => {
                a.attached = a.attached.includes(m.id)
                  ? a.attached.filter((v) => v !== m.id)
                  : [...a.attached, m.id];
                a.draw();
              }}
            />
            ${m.title}</label
          >
          <details>
            <summary>본문 · ${m.text.length.toLocaleString()}자</summary>
            ${md(m.text)}
          </details>
        </div>`,
    )}
    ${a.attached.length ? html`<button class="primary" @click=${() => togglePanel(a, "tutor")}>${a.attached.length}개 첨부하고 질문 ${icon(ChevronRight, 16)}</button>` : nothing}
  </div>`;
}
export function classroom(a: App) {
  const s = a.s!,
    u = s.units[a.step];
  const tabs = [
    ["tutor", "튜터", MessageCircle],
    ["notes", "메모", NotebookPen],
    ["materials", "자료", FileText],
  ] as const;
  return html`<div class="readerBar">
      <button
        class="outlineToggle"
        @click=${() => {
          a.outline = true;
          a.draw();
        }}
      >
        ${icon(ListTree, 17)} 목차</button
      ><button
        @click=${() => document.getElementById("exercise")?.scrollIntoView({ behavior: "smooth" })}
      >
        ${icon(ClipboardCheck, 17)} 문제로 이동</button
      ><button class="chatToggle" @click=${() => togglePanel(a, "tutor")}>
        ${icon(MessageCircle, 17)} 튜터
      </button>
    </div>
    <div class="reader">
      ${outline(a, s)}
      <section class="paper">${keyed(a.key, textbook(a, s, u))}</section>
      <aside class="chat ${a.chat ? "visible" : ""}">
        <div class="chatTabs">
          ${tabs.map(([k, name, shape]) => html`<button class=${a.panel === k ? "active" : ""} @click=${() => togglePanel(a, k)}>${icon(shape, 16)} ${name}</button>`)}
          <button
            aria-label="패널 닫기"
            class="chatToggle"
            @click=${() => {
              a.chat = false;
              a.draw();
            }}
          >
            ${icon(X, 16)}
          </button>
        </div>
        ${a.panel === "tutor" ? tutor(a, s) : a.panel === "notes" ? notebook(a, s) : materials(a, s)}
      </aside>
    </div>`;
}
