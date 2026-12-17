import { html, nothing } from "lit";
import {
  ArrowRight,
  Plus,
  BookOpen,
  ChevronRight,
  Timer,
  CheckCheck,
  Archive,
  Folder,
  ArchiveRestore,
  FileDown,
  Download,
  Upload,
  History,
  CalendarDays,
  RefreshCw,
  Layers,
  X,
  GraduationCap,
  NotebookPen,
  Search,
  ListRestart,
} from "lucide";
import { dayKey, type Profile } from "../core/contracts.ts";
import { journal, type Summary } from "../core/learning.ts";
import { theme, icon, date, duration, md, pct, deskArt, num } from "./ui.ts";
import { dotBrief } from "../core/dot.ts";
import type { App } from "./app.ts";
function add(a: App) {
  return a.demo
    ? nothing
    : html`<button
        class="primary"
        ?disabled=${a.busy}
        @click=${() => a.showCreate()}
      >
        ${icon(Plus, 17)} 새 과목
      </button>`;
}
function title(label: string, subtitle: string, actions: unknown = nothing) {
  return html`<div class="heading row spread">
    <div>
      <h1>${label}</h1>
      <p>${subtitle}</p>
    </div>
    ${actions}
  </div>`;
}
function empty(text: string, action: unknown = nothing) {
  return html`<div class="empty">
    ${icon(BookOpen, 32)}
    <p>${text}</p>
    ${action}
  </div>`;
}
function tile(a: App, s: Summary) {
  return html`<button class="tile" @click=${() => a.open(s.id)}>
    <div class="row spread">${theme(s.title)}${icon(ChevronRight, 17)}</div>
    <h3>${s.title}</h3>
    <p>${s.total && s.passed === s.total ? "모든 단원 통과" : s.topic}</p>
    <div class="row spread">
      <span>${s.total ? s.passed + " / " + s.total + " 단원" : "계획 전"}</span
      ><b>${s.total ? s.percent + "%" : "—"}</b>
    </div>
    ${pct(s.percent)}
  </button>`;
}
export function dashboard(a: App) {
  const courses = a.courses,
    lead = courses.find((s) => !s.total || s.passed < s.total) ?? courses[0];
  const done = courses.reduce((n, s) => n + s.passed, 0);
  const days = Array.from({ length: 7 }, (_, i) => {
    const d = new Date();
    d.setDate(d.getDate() + i - 6);
    return { day: dayKey(d), label: "일월화수목금토"[d.getDay()] };
  });
  const times = days.map((d) =>
    a.lib.activity
      .filter((x) => x.day === d.day)
      .reduce((n, s) => n + s.seconds, 0),
  );
  const time = times.reduce((n, t) => n + t, 0);
  return html`<section class="page home">
    ${title("나의 학습실", lead ? "지난 수업을 이어 가거나 오늘 복습할 내용을 확인해 봐." : "배우고 싶은 주제를 정하면 첫 수업을 함께 만들 수 있어.", add(a))}
    <div class="overview">
      <article class="hero">
        ${deskArt()}
        <div>
          <span class="overline"
            >${icon(BookOpen, 16)}
            ${lead ? "이어서 학습" : "첫 수업 만들기"}</span
          >
          <h2>${lead?.title || "무엇을 배우고 싶어?"}</h2>
          <p>
            ${lead ? (lead.total === 0 ? "첫 수업 준비" : lead.total === lead.passed ? "모든 단원을 통과했어." : num(lead.unit + 1) + "  ·  " + lead.topic) : "목표에 맞는 학습 순서와 교재를 준비할게."}
          </p>
          <button
            class="dark"
            @click=${() => (lead ? a.open(lead.id) : a.showCreate())}
          >
            ${lead ? "수업 열기" : "과목 만들기"} ${icon(ArrowRight, 17)}
          </button>
        </div>
      </article>
      <article class="card dueCard">
        <div class="row spread">
          <h3>${icon(ListRestart, 19)} 오늘의 복습</h3>
          <span class="count">${a.due.length}</span>
        </div>
        ${
          a.due.length
            ? html`<div class="dueList">
                ${a.due.slice(0, 2).map(
                  (c) =>
                    html`<div class="row">
                      ${theme(c.course)}
                      <div><b>${c.title}</b><small>${c.course}</small></div>
                    </div>`,
                )}
              </div>`
            : html`<p class="subtle">
                ${a.cards.length ? date(a.cards[0].due, true) + "에 다음 복습이 있어." : "단원을 통과하면 복습 일정이 생겨."}
              </p>`
        }
        <button class="link" @click=${() => a.nav("reviews")}>
          ${a.due.length ? "복습하러 가기" : "복습 일정 보기"}
          ${icon(ArrowRight, 16)}
        </button>
      </article>
    </div>
    <div class="sectionTitle row spread">
      <h2>내 과목 <small>${courses.length}</small></h2>
      <button class="link muted" @click=${() => a.nav("library")}>
        전체 보기 ${icon(ChevronRight, 15)}
      </button>
    </div>
    ${courses.length ? html`<div class="grid">${courses.slice(0, 3).map((s) => tile(a, s))}</div>` : empty("아직 만든 과목이 없어.", html`<a href="?demo">가상 수업으로 먼저 둘러보기 →</a>`)}
    <div class="sectionTitle row spread">
      <h2>학습 기록</h2>
      <div class="row wrap">
        <button
          class="link muted"
          @click=${() => {
            a.modal = "dot";
            a.draw();
          }}
        >
          Dot 관리 요청 복사</button
        ><button class="link muted" @click=${() => a.nav("journal")}>
          일지 열기 ${icon(ChevronRight, 15)}
        </button>
      </div>
    </div>
    ${
      a.lib.advice
        ? html`<article class="card block">
            <h3>학습 코치의 제안</h3>
            <p>${a.lib.advice.action}</p>
            <small>${a.lib.advice.reason}</small
            >${a.lib.advice.practice ? html`<p class="plain">연습 · ${a.lib.advice.practice}</p>` : nothing}
          </article>`
        : nothing
    }
    <div class="stats card">
      <div>
        <small>${icon(Timer)} 최근 7일</small
        ><strong>${a.demo ? "체험 중" : duration(time)}</strong>
      </div>
      <div class="miniChart" aria-label="최근 7일 활동 시간">
        ${days.map((d, i) => html`<div title=${d.day + " · " + duration(times[i])}><span style="height:${Math.max(3, Math.round((46 * times[i]) / Math.max(...times, 1)))}px"></span>${d.label}</div>`)}
      </div>
      <div>
        <small>${icon(CheckCheck)} 통과한 단원</small><strong>${done}개</strong>
      </div>
      <div>
        <small>${icon(Layers)} 복습 카드</small
        ><strong>${a.cards.length}장</strong>
      </div>
    </div>
  </section>`;
}
const filterBox = (a: App) =>
  html`<label class="search"
    >${icon(Search, 16)}<input
      placeholder="검색"
      aria-label="검색"
      .value=${a.filter}
      @input=${(e: Event) => {
        a.filter = (e.target as HTMLInputElement).value;
        a.draw();
      }}
  /></label>`;
export function collection(a: App) {
  const courses = a.lib.subjects.filter(
    (s) =>
      s.archived === a.archive &&
      s.title.toLowerCase().includes(a.filter.trim().toLowerCase()),
  );
  return html`<section class="page">
    ${title("내 과목", "수업을 이어 가거나 과목별 기록을 내보낼 수 있어.", add(a))}
    <div class="row spread wrap">
      <div class="tabs">
        ${[false, true].map(
          (v) =>
            html`<button
              class=${a.archive === v ? "chosen" : ""}
              @click=${() => {
                a.archive = v;
                a.draw();
              }}
            >
              ${v ? "보관함" : "학습 중"}
            </button>`,
        )}
      </div>
      ${filterBox(a)}
    </div>
    <div class="courseList">
      ${courses.map(
        (s) =>
          html`<article class="card courseRow">
            <button
              class="row courseName"
              ?disabled=${s.archived}
              @click=${() => a.open(s.id)}
            >
              ${theme(s.title)}<span
                ><b>${s.title}</b
                ><small
                  >${s.topic} · ${s.total ? s.percent + "%" : "계획 전"}</small
                ></span
              >
            </button>
            <div class="row wrap">
              <button
                class="soft"
                title="다른 AI에 전달할 학습 요약"
                @click=${() => a.download(s.id, "md")}
              >
                ${icon(FileDown, 16)} 요약 MD
              </button>
              <button
                class="soft"
                title="전체 학습 기록과 자료"
                @click=${() => a.download(s.id, "json")}
              >
                ${icon(Download, 16)} 백업 JSON
              </button>
              <button
                class="soft"
                @click=${() => a.mutate({ op: "archive", subject: s.id, revision: s.revision, hidden: !s.archived }, s.archived ? "과목을 복원했어." : "보관함으로 옮겼어.")}
              >
                ${icon(s.archived ? ArchiveRestore : Archive, 16)}
                ${s.archived ? "복원" : "보관"}
              </button>
            </div>
          </article>`,
      )}
      ${courses.length ? nothing : empty("조건에 맞는 과목이 없어.")}
    </div>
    ${
      a.demo
        ? nothing
        : html`<label class="upload"
            >${icon(Upload, 16)} 백업 JSON을 새 과목으로 가져오기<input
              type="file"
              accept=".json"
              @change=${(e: Event) => {
                const el = e.target as HTMLInputElement;
                if (el.files?.[0]) void a.importFile(el.files[0]);
                el.value = "";
              }}
          /></label>`
    }
  </section>`;
}
export function settings(a: App) {
  return html`<section class="page narrow">
    ${title("환경 설정", "모델과 연결 상태, 학습 데이터 위치를 확인해 봐.")}
    <article class="card block">
      <h2>${icon(GraduationCap)} AI 튜터</h2>
      <p>
        ${a.demo ? "체험 모드는 준비된 문제와 예시 답만 사용해." : a.connecting ? "CLI 확인 중…" : a.quota.conn?.signedIn ? "CLI 로그인 확인됨 · 우측 상단에서 모델과 추론 수준을 변경할 수 있어." : "선택한 CLI의 로그인 상태를 확인해 줘."}
      </p>
      ${a.demo ? nothing : html`<button class="soft" @click=${() => a.connect()} ?disabled=${a.connecting}>${icon(RefreshCw, 15)} 연결 확인</button>`}
    </article>
    <article class="card block">
      <h2>${icon(Folder)} 저장 위치</h2>
      <p class="path">${a.lib.folder}</p>
      <p>
        ${a.demo ? "실제 과목과 연결되지 않는 별도의 체험 공간이야." : "과목별 subjects 폴더에서 STUDY.md, 교재, 일지와 자료를 읽을 수 있어. 이 파일은 자동 생성돼. 수업 기록은 앱에서 관리하고 백업은 내 과목에서 내려받아 줘."}
      </p>
      <button class="soft" @click=${() => a.nav("library")}>
        ${icon(Archive, 16)} 과목별 백업 및 복원
      </button>
    </article>
    <article class="card block">
      <h2>기록과 전송</h2>
      <p>
        AI 기능을 쓰면 목표, 현재 수업, 관련 대화와 선택한 자료가 선택한 AI로
        전송돼. 원본 전체를 자동 업로드하지 않아. 공개 웹 검색은 모델 메뉴에서
        선택할 수 있어.
      </p>
      <p>
        학습 시간은 수업 탭에 포커스가 있고 최근 90초 안에 조작한 구간의
        근사치야. 복습 일정은 FSRS로 계산하며 AI 호출이 없어.
      </p>
      ${a.demo ? nothing : html`<a href="?demo">체험 모드 열기 →</a>`}
    </article>
  </section>`;
}
export function review(a: App) {
  const u = a.reviewId ? a.s?.units[a.step] : undefined;
  return html`<section class="page narrow">
    ${title("복습", "먼저 기억에서 답을 꺼내고, 해설과 비교한 다음 난이도를 골라 줘.")}
    ${
      u?.passed
        ? html`<article class="card block recall">
            <div class="overline">
              ${icon(Layers, 16)} ${a.s!.profile.title} · ${u.title}
            </div>
            ${md(u.lesson!.question)}
            ${
              a.revealed
                ? html`<div class="solution">
                      <h3>해설</h3>
                      ${md(u.passed.reviewAnswer)}
                    </div>
                    <div class="ratings">
                      ${["다시", "어려움", "알맞음", "쉬움"].map((x, i) => html`<button class="soft" ?disabled=${a.busy} @click=${() => a.rate(i + 1)}>${x}</button>`)}
                    </div>`
                : html`<button
                    class="primary"
                    @click=${() => {
                      a.revealed = true;
                      a.draw();
                    }}
                  >
                    해설 확인
                  </button>`
            }
          </article>`
        : html`<article class="card block row spread">
            <div>
              <h2>지금 복습할 카드 ${a.due.length}장</h2>
              <p>
                ${a.due.length ? "기한이 지난 카드부터 연습해." : "지금은 밀린 복습이 없어."}
              </p>
            </div>
            <button
              class="primary"
              ?disabled=${!a.due.length || a.busy}
              @click=${() => a.review()}
            >
              복습 시작 ${icon(ArrowRight, 16)}
            </button>
          </article>`
    }
    <h2 class="sectionTitle">복습 일정</h2>
    <div class="card">
      ${
        a.cards.length
          ? a.cards.map(
              (x) =>
                html`<div class="row agenda">
                  ${theme(x.course)}
                  <div><b>${x.title}</b><small>${x.course}</small></div>
                  <span class=${Date.parse(x.due) <= Date.now() ? "accent" : ""}
                    >${date(x.due, true)}</span
                  >
                </div>`,
            )
          : empty("확인 문제를 통과하면 여기에 복습 카드가 생겨.")
      }
    </div>
  </section>`;
}
export function logbook(a: App) {
  const rows = a.logs
    .flatMap((s) =>
      journal(s).map((j) => ({
        ...j,
        id: s.id,
        course: s.profile.title,
        topic: s.units[j.unit]?.title,
      })),
    )
    .sort((a, b) => b.at.localeCompare(a.at))
    .filter((j) =>
      [j.course, j.topic, j.body]
        .join(" ")
        .toLowerCase()
        .includes(a.filter.trim().toLowerCase()),
    );
  return html`<section class="page narrow">
    ${title("학습 일지", "답안, 튜터 피드백, 메모와 복습이 날짜별로 남아.", filterBox(a))}
    ${
      rows.length
        ? rows.map(
            (r, i) =>
              html`${r.day !== rows[i - 1]?.day ? html`<h3 class="day">${icon(CalendarDays, 17)} ${r.day}</h3>` : nothing}
                <article class="card logEntry">
                  <button @click=${() => a.open(r.id, r.unit)}>
                    ${icon(History, 16)} ${r.course} · ${r.topic || "첫 수업"}
                    ${icon(ChevronRight, 14)}
                  </button>
                  ${md(r.body)}
                </article>`,
          )
        : empty("표시할 기록이 없어.")
    }
  </section>`;
}
export function dotDialog(a: App) {
  const brief = dotBrief(a.lib);
  return modal(
    a,
    "Dot 관리 요청 복사",
    html`<p>
        ${a.demo ? "체험용 예시 요약이야." : "개인 Dot 대화에 한 번 붙여 넣어 줘. 관리 폴더 경로와 명령만 전달하고, Dot이 직접 접근할 수 있을 때만 요약을 읽고 제안을 남겨."}
      </p>
      <textarea
        id="dotText"
        aria-label="Dot 요청 미리보기"
        rows="11"
        .value=${brief}
      ></textarea>
      <p>
        자동 전송이나 예약은 없어. 외부 작업으로 넘기지 않도록 요청문에
        명시했어.
      </p>
      <button
        class="primary"
        @click=${async () => {
          const field =
            document.querySelector<HTMLTextAreaElement>("#dotText")!;
          try {
            await navigator.clipboard.writeText(field.value);
            a.modal = "";
            a.toast("요청문을 복사했어. Dot 대화에 붙여 넣어 줘.");
          } catch {
            field.focus();
            field.select();
            a.toast("선택한 내용을 Ctrl+C로 복사해 줘.");
          }
        }}
      >
        요청문 복사
      </button>`,
  );
}
export function addUnit(a: App) {
  return modal(
    a,
    "원하는 수업 추가",
    html`<p>
        기존 진도는 남겨 두고 원하는 주제로 새 단원을 만들 수 있어. 질문이나
        수업 방식도 자유롭게 적어 줘.
      </p>
      <form
        @submit=${(e: SubmitEvent) => {
          e.preventDefault();
          const form = new FormData(e.currentTarget as HTMLFormElement);
          a.modal = "";
          a.outline = false;
          void a.turn("extend", String(form.get("request")));
        }}
      >
        <label
          >배우고 싶은 내용<textarea
            name="request"
            required
            maxlength="3000"
            rows="4"
            placeholder="예: 방금 나온 개념을 실제 사례로 더 깊게 공부하자."
          ></textarea>
        </label>
        <button type="submit" class="primary">수업 추가하기</button>
      </form>`,
  );
}
function modal(a: App, title: string, content: unknown) {
  return html`<div class="overlay">
    <section class="dialog" role="dialog" aria-modal="true" aria-label=${title}>
      <div class="row spread">
        <h2>${title}</h2>
        <button
          class="icon"
          aria-label="닫기"
          ?disabled=${a.busy}
          @click=${() => {
            a.modal = "";
            a.draw();
          }}
        >
          ${icon(X)}
        </button>
      </div>
      ${content}
    </section>
  </div>`;
}
export function newCourse(a: App) {
  return modal(
    a,
    "새 과목 만들기",
    html`<p>간단한 목표부터 시작해. 수업 중에 더 구체적으로 물어볼 수 있어.</p>
      <form
        @submit=${(e: SubmitEvent) => {
          e.preventDefault();
          const values = new FormData(e.currentTarget as HTMLFormElement);
          void a.create(Object.fromEntries(values) as Profile);
        }}
      >
        <label
          >과목 이름<input
            id="title"
            name="title"
            required
            maxlength="64"
            placeholder="예: 생활 속 통계"
        /></label>
        <label
          >무엇을 할 수 있게 되고 싶어?<textarea
            required
            name="goal"
            maxlength="500"
            rows="2"
            placeholder="예: 기사 속 통계가 타당한지 판단하고 싶어."
          ></textarea>
        </label>
        <label
          >현재 수준<input
            required
            name="background"
            maxlength="500"
            placeholder="예: 평균은 알고 분산은 처음이야."
        /></label>
        <label
          >원하는 수업 방식 · 선택<input
            name="style"
            maxlength="500"
            placeholder="예: 하루 15분, 사례와 그림 위주"
        /></label>
        <small
          >입력한 내용을 선택한 AI에 보내 커리큘럼과 첫 교재를 만들어. 구독
          사용량이 차감될 수 있어.</small
        >
        <button
          type="submit"
          id="startCourse"
          class="primary"
          ?disabled=${a.busy}
        >
          첫 수업 만들기 ${icon(ArrowRight, 16)}
        </button>
      </form>`,
  );
}
export function resourceForm(a: App) {
  return modal(
    a,
    "자료 추가",
    html`<form
      @submit=${(e: SubmitEvent) => {
        e.preventDefault();
        const form = new FormData(e.currentTarget as HTMLFormElement);
        void a.mutate(
          {
            op: "material",
            ...a.target,
            title: String(form.get("title")),
            text: String(form.get("text")),
          },
          "자료를 보관했어.",
        );
      }}
    >
      <label class="upload"
        >${icon(NotebookPen, 16)} TXT 또는 Markdown 파일 불러오기<input
          type="file"
          accept=".txt,.md"
          @change=${async (e: Event) => {
            const f = (e.target as HTMLInputElement).files?.[0];
            if (!f) return;
            if (f.size > 320000) {
              a.toast("자료 한 건은 8만 자까지 가능해.");
              return;
            }
            const text = await f.text();
            if (text.length > 80000) {
              a.toast("8만 자 이내로 나눠서 추가해 줘.");
              return;
            }
            document.querySelector<HTMLInputElement>("#resourceTitle")!.value =
              f.name.slice(0, 240);
            document.querySelector<HTMLTextAreaElement>(
              "#resourceContent",
            )!.value = text;
          }}
      /></label>
      <label
        >제목<input id="resourceTitle" name="title" required maxlength="240"
      /></label>
      <label
        >자료 본문<textarea
          id="resourceContent"
          name="text"
          required
          rows="8"
          maxlength="80000"
          placeholder="공부할 글이나 발췌문을 붙여 넣어도 돼."
        ></textarea>
      </label>
      <small
        >저장만 하면 AI에 전송되지 않아. 선택한 자료에 한해 한 건당 앞
        12,000자를 다음 질문에 첨부해.</small
      >
      <button type="submit" class="primary" ?disabled=${a.busy}>
        자료 저장
      </button>
    </form>`,
  );
}
