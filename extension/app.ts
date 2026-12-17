import { html, render, nothing } from "lit";
import {
  ArrowLeft,
  BookOpen,
  CalendarDays,
  Check,
  ChevronRight,
  House,
  LibraryBig,
  ListRestart,
  Menu,
  Plus,
  Settings2,
  X,
  RefreshCw,
  FolderOpen,
} from "lucide";
import {
  defaults,
  Session,
  StudyError,
  type Command,
  type Profile,
  type Archive,
  type Input,
  type Intent,
  type Provider,
  type Connection,
} from "../core/contracts.ts";
import {
  current,
  handoff,
  type Subject,
  type Library,
} from "../core/learning.ts";
import { demoRequest } from "../examples/demo.ts";
import { Bridge } from "./bridge.ts";
import { brand, icon } from "./ui.ts";
import { QuotaView } from "./quota-view.ts";
import {
  dashboard,
  collection,
  settings,
  review,
  logbook,
  newCourse,
  resourceForm,
  addUnit,
  dotDialog,
} from "./pages.ts";
import { classroom } from "./classroom.ts";
type Page = "home" | "library" | "reviews" | "journal" | "settings" | "study";
const app = document.querySelector<HTMLElement>("#app")!;
const native = location.protocol === "chrome-extension:";
const message = (e: unknown) =>
  e instanceof Error ? e.message : "작업을 완료하지 못했어.";
let saved = defaults;
try {
  saved = Session.parse(
    JSON.parse(localStorage.getItem("desk.session") || "null"),
  );
} catch {
  /* use CLI defaults */
}
export class App {
  bridge = new Bridge();
  demo = !native || location.search === "?demo";
  page: Page = "home";
  modal: "create" | "resource" | "dot" | "extend" | "" = "";
  menu = false;
  step = 0;
  chat = false;
  outline = false;
  panel: "tutor" | "notes" | "materials" = "tutor";
  lib: Library = { subjects: [], activity: [], folder: "" };
  s?: Subject;
  failure = "";
  notice = "";
  timeout = 0;
  requestId = "";
  buffer = "";
  sending?: Input;
  retry?: Input;
  quote = "";
  attached: string[] = [];
  revealed = false;
  reviewId = "";
  active = false;
  quota: QuotaView = new QuotaView(
    saved,
    () => this.draw(),
    () =>
      this.bridge.request({
        op: "limits",
        provider: this.quota.session.provider,
      }),
    () => this.connect(),
  );
  logs: Subject[] = [];
  filter = "";
  archive = false;
  pending = false;
  drafts = new Map<string, string>();
  ready = false;
  online = false;
  connectionError = "";
  connecting = false;
  lastActivity = Date.now();
  seconds = 0;
  bus = native
    ? new BroadcastChannel(this.demo ? "study-demo" : "study-desk")
    : undefined;
  get key() {
    return this.s?.id + ":" + this.step;
  }
  get courses() {
    return this.lib.subjects.filter((s) => !s.archived);
  }
  get cards() {
    return this.courses
      .flatMap((s) =>
        s.cards.map((c) => ({ ...c, subject: s.id, course: s.title })),
      )
      .sort((a, b) => a.due.localeCompare(b.due));
  }
  get due() {
    return this.cards.filter((c) => Date.parse(c.due) <= Date.now());
  }
  get busy() {
    return !!this.requestId || this.pending;
  }
  get target() {
    return { subject: this.s!.id, revision: this.s!.revision };
  }
  async call<T>(
    cmd: Command,
    id: string = crypto.randomUUID(),
    signal?: (s: string) => void,
  ): Promise<T> {
    if (this.demo) return (await demoRequest(cmd, id, signal)) as T;
    return this.bridge.request<T>(cmd, id, signal);
  }
  async init() {
    await this.reload();
    app.replaceChildren();
    this.ready = true;
    this.draw();
    if (this.online && !this.demo) {
      this.quota.available = await this.call<Provider[]>({ op: "providers" });
      if (
        !this.quota.available.includes(saved.provider) &&
        this.quota.available[0]
      ) {
        saved.provider = this.quota.available[0];
        saved.model = "";
        saved.effort = "";
      }
      void this.connect();
    }
    if (this.bus)
      this.bus.onmessage = () => {
        if (!this.busy) void this.refreshScreen();
      };
    document.addEventListener("click", (e) => {
      if (
        this.quota.open &&
        !e
          .composedPath()
          .some(
            (node) =>
              node instanceof Element && node.classList.contains("modelBox"),
          )
      ) {
        this.quota.open = false;
        this.draw();
      }
    });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        this.modal = "";
        this.quota.open = false;
        this.menu = false;
        this.outline = false;
        this.chat = false;
        this.draw();
      }
    });
    for (const evt of ["pointerdown", "keydown", "wheel"])
      document.addEventListener(evt, () => (this.lastActivity = Date.now()), {
        passive: true,
      });
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) {
        this.flushTime();
        return;
      }
      this.lastActivity = Date.now();
      void this.quota.refresh();
      if (!this.busy) void this.refreshScreen();
    });
    window.addEventListener("pagehide", () => this.flushTime());
    setInterval(() => {
      if (
        !document.hidden &&
        this.page === "study" &&
        this.s &&
        !this.demo &&
        document.hasFocus() &&
        Date.now() - this.lastActivity < 90000
      ) {
        this.seconds++;
        if (this.seconds >= 30) this.flushTime();
      }
    }, 1000);
    setInterval(() => {
      if (!this.demo && this.online) void this.quota.refresh();
      if (
        this.page === "home" &&
        !document.hidden &&
        !this.demo &&
        this.online &&
        !this.busy &&
        !this.modal
      )
        void this.refreshScreen();
      if (!document.hidden) this.draw();
    }, 15000);
  }
  flushTime() {
    if (!this.s || !this.seconds) return;
    const seconds = this.seconds;
    this.seconds = 0;
    void this.call({ op: "time", subject: this.s.id, seconds }).catch(() =>
      this.toast("학습 시간을 저장하지 못했어."),
    );
  }
  async refreshScreen() {
    const old = this.s;
    await this.reload();
    if (this.busy) return;
    if (this.page === "journal") {
      await this.loadLogs();
    }
    if (
      old &&
      this.s === old &&
      this.lib.subjects.find((r) => r.id === old.id)?.revision !== old.revision
    ) {
      const latest = await this.call<Subject>({ op: "get", subject: old.id });
      if (!this.busy && this.s === old) {
        this.s = latest;
        this.retry = undefined;
        if (latest.archived) {
          this.s = undefined;
          this.page = "home";
        }
      }
    }
    this.draw();
  }
  async connect() {
    if (this.connecting) return;
    this.connecting = true;
    this.quota.connecting = true;
    this.connectionError = "";
    this.draw();
    try {
      const c = await this.call<Connection>({
        op: "connect",
        provider: this.quota.session.provider,
      });
      this.quota.conn = c;
      if (!c.signedIn)
        this.connectionError =
          (this.quota.session.provider === "codex" ? "Codex" : "Claude Code") +
          " 로그인이 필요해. CLI에서 로그인 후 다시 연결해 줘.";
      else {
        if (
          this.quota.session.model &&
          !c.models.some((m) => m.id === this.quota.session.model)
        ) {
          this.quota.session.model = "";
          this.quota.session.effort = "";
          this.quota.save();
        }
        void this.quota.refresh(true);
      }
    } catch (e) {
      this.connectionError = message(e);
    } finally {
      this.connecting = false;
      this.quota.connecting = false;
      this.draw();
    }
  }
  async reload() {
    try {
      this.lib = await this.call<Library>({ op: "list" });
      this.online = true;
    } catch (e) {
      this.online = false;
      this.failure = message(e);
    }
  }
  async run(fn: () => Promise<void>) {
    if (this.busy) return;
    this.pending = true;
    this.failure = "";
    this.draw();
    try {
      await fn();
    } catch (e) {
      this.failure = message(e);
    } finally {
      this.pending = false;
      this.draw();
    }
  }
  async loadLogs() {
    this.logs = await Promise.all(
      this.courses.map((s) => this.call<Subject>({ op: "get", subject: s.id })),
    );
  }
  async nav(page: Page) {
    await this.run(async () => {
      this.flushTime();
      this.menu = false;
      this.modal = "";
      this.filter = "";
      this.archive = false;
      await this.reload();
      if (page === "journal") await this.loadLogs();
      if (page === "reviews") this.revealed = false;
      this.page = page;
      this.s = undefined;
      this.reviewId = "";
      document.title = "Study Desk · 나의 학습실";
      window.scrollTo(0, 0);
    });
  }
  select(step: number) {
    this.step = step;
    this.quote = "";
    this.outline = false;
    this.attached = [];
    this.chat = false;
    this.panel = "tutor";
    this.retry = undefined;
    this.draw();
    document.querySelector(".paper")?.scrollTo(0, 0);
    this.bottom();
  }
  async open(id: string, step?: number) {
    await this.run(async () => {
      this.flushTime();
      this.s = await this.call<Subject>({ op: "get", subject: id });
      this.page = "study";
      this.menu = false;
      this.select(step ?? current(this.s));
      document.title = this.s.profile.title + " · Study Desk";
      this.lastActivity = Date.now();
    });
  }
  toast(msg: string) {
    this.notice = msg;
    this.draw();
    clearTimeout(this.timeout);
    this.timeout = window.setTimeout(() => {
      this.notice = "";
      this.draw();
    }, 3200);
  }
  bottom() {
    requestAnimationFrame(() => {
      const el = document.querySelector(".messages");
      if (el) el.scrollTop = el.scrollHeight;
    });
  }
  async changed() {
    await this.reload();
    this.bus?.postMessage("changed");
  }
  async create(profile: Profile) {
    await this.run(async () => {
      this.s = await this.call({ op: "create", profile });
      this.modal = "";
      this.page = "study";
      this.select(0);
      document.title = profile.title + " · Study Desk";
      await this.changed();
    });
    if (!this.failure && this.s) await this.turn("plan");
  }
  async mutate(cmd: Command, done: string) {
    await this.run(async () => {
      try {
        this.s = await this.call(cmd);
        if (cmd.op === "material") {
          this.modal = "";
          this.panel = "materials";
        }
        if (cmd.op === "note") this.drafts.delete(this.key + ":note");
        if (cmd.op === "archive") {
          this.page = "library";
          this.s = undefined;
        }
        if (cmd.op === "resetChat") this.retry = undefined;
        await this.changed();
        this.toast(done);
      } catch (e) {
        if (this.s) this.s = await this.call({ op: "get", subject: this.s.id });
        throw e;
      }
    });
  }
  async turn(intent: Intent, text?: string, previous?: Input) {
    if (this.busy || !this.s) return;
    const s = this.s;
    const presets = {
      extend: "별도 수업을 추가해 줘.",
      plan: "목표와 출발점에 맞게 학습 순서를 정하고 첫 수업을 시작해 줘.",
      lesson: "이 단원을 시작하자.",
      hint: "정답 없이 다음 힌트만 줘.",
      solve: "풀이 과정을 설명해 줘.",
      practice: "같은 기준으로 다른 확인 문제를 내 줘.",
      ask: "",
      grade: "",
    };
    const input: Input = previous
      ? { ...previous, session: { ...this.quota.session } }
      : {
          intent,
          text: (text || presets[intent]).trim(),
          unit: this.step,
          session: { ...this.quota.session },
          materials: this.attached.slice(),
          quote: this.quote,
        };
    if (!input.text) {
      this.toast("먼저 내용을 입력해 줘.");
      return;
    }
    this.quota.locked = true;
    this.requestId = crypto.randomUUID();
    this.buffer = "";
    this.sending = input;
    this.failure = "";
    this.retry = undefined;
    this.panel = "tutor";
    this.chat = true;
    this.draw();
    this.bottom();
    try {
      this.s = await this.call<Subject>(
        { op: "turn", ...this.target, input },
        this.requestId,
        (delta) => {
          this.buffer = delta;
          this.draw();
          this.bottom();
        },
      );
      this.drafts.delete(this.key + ":" + intent);
      this.quote = "";
      this.attached = [];
      if (intent === "extend") this.select(current(this.s));
      if (["plan", "lesson", "extend"].includes(intent)) {
        this.chat = false;
        document.querySelector(".paper")?.scrollTo(0, 0);
      }
      if (intent === "practice") {
        this.drafts.delete(this.key + ":grade");
        this.chat = false;
      }
      if (intent === "grade") this.bus?.postMessage("changed");
    } catch (e) {
      this.failure = message(e);
      try {
        this.s = await this.call({ op: "get", subject: s.id });
        if (
          this.s?.last?.request === this.requestId ||
          this.s?.revision === s.revision
        )
          this.retry = input;
      } catch {
        this.failure += " 새로고침 후 저장 여부를 확인해 줘.";
      }
    } finally {
      this.quota.locked = false;
      this.requestId = "";
      this.sending = undefined;
      this.buffer = "";
      if (!this.demo) void this.quota.refresh(true);
      await this.changed();
      this.draw();
      this.bottom();
    }
  }
  async cancel() {
    if (this.requestId && !this.demo)
      await this.call({ op: "cancel", target: this.requestId }).catch(
        (e) => (this.failure = message(e)),
      );
  }
  async review() {
    const target = this.due[0];
    if (!target) return;
    await this.run(async () => {
      this.s = await this.call({ op: "get", subject: target.subject });
      this.reviewId = target.subject;
      this.step = target.unit;
      this.revealed = false;
    });
  }
  async rate(rating: number) {
    if (!this.s || !this.revealed) return;
    await this.mutate(
      { op: "review", ...this.target, unit: this.step, rating },
      "다음 복습일을 계산했어.",
    );
    this.reviewId = "";
    this.s = undefined;
    this.revealed = false;
    this.draw();
  }
  async importFile(file: File) {
    await this.run(async () => {
      if (file.size > 30 * 1024 * 1024)
        throw new StudyError("30 MiB 이하의 과목 파일을 선택해 줘.");
      let archive: Archive;
      try {
        archive = JSON.parse(await file.text());
      } catch {
        throw new StudyError("Study Desk에서 내보낸 JSON 파일을 선택해 줘.");
      }
      const s = await this.call<Subject>({ op: "import", archive });
      await this.changed();
      this.toast(s.profile.title + " 사본을 추가했어.");
      this.page = "library";
    });
  }
  async download(id: string, kind: "md" | "json") {
    await this.run(async () => {
      const title = this.lib.subjects
        .find((x) => x.id === id)!
        .title.replace(/[\\/:*?"<>|]/g, "_");
      const body =
        kind === "md"
          ? handoff(await this.call({ op: "get", subject: id }))
          : JSON.stringify(await this.call({ op: "export", subject: id }));
      const a = document.createElement("a");
      a.download = title + "-study." + kind;
      a.href = URL.createObjectURL(
        new Blob([body], { type: "text/plain;charset=utf-8" }),
      );
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 20000);
    });
  }
  showCreate() {
    if (this.demo) {
      this.toast("체험 모드에서는 예시 과목을 이용해 줘.");
      return;
    }
    this.modal = "create";
    this.draw();
    document.querySelector<HTMLInputElement>("#title")?.focus();
  }
  sidebar() {
    const links = [
      ["home", "홈", House],
      ["library", "내 과목", LibraryBig],
      ["reviews", "복습", ListRestart],
      ["journal", "학습 일지", CalendarDays],
    ] as const;
    return html`<aside class="sidebar ${this.menu ? "visible" : ""}">
        <a
          href="#"
          @click=${(e: Event) => {
            e.preventDefault();
            void this.nav("home");
          }}
          >${brand()}</a
        >
        <nav>
          ${links.map(([id, title, shape]) => html`<button class=${this.page === id ? "current" : ""} ?disabled=${this.busy} @click=${() => this.nav(id)}>${icon(shape, 19)} ${title}${id === "reviews" && this.due.length ? html`<span class="pill">${this.due.length}</span>` : nothing}</button>`)}
        </nav>
        <div class="sideGroup">
          <div class="row spread">
            <small>바로 가기</small
            >${this.demo ? nothing : html`<button class="icon" aria-label="과목 만들기" @click=${() => this.showCreate()}>${icon(Plus, 16)}</button>`}
          </div>
          ${this.courses.slice(0, 7).map((s, i) => html`<button class="quick" @click=${() => this.open(s.id)}><i class="dot c${i % 4}"></i><span>${s.title}</span></button>`)}
          ${this.courses.length ? nothing : html`<p class="subtle">추가한 과목이 여기에 표시돼.</p>`}
        </div>
        <div class="sideBottom">
          <button
            @click=${() => this.nav("settings")}
            class=${this.page === "settings" ? "current" : ""}
          >
            ${icon(Settings2)} 환경 설정
          </button>
          <div class="local">
            ${icon(FolderOpen, 17)}
            ${this.demo ? "가상 학습 기록" : "내 PC에 저장"}
          </div>
        </div>
      </aside>
      ${
        this.menu
          ? html`<button
              class="shade"
              aria-label="메뉴 닫기"
              @click=${() => {
                this.menu = false;
                this.draw();
              }}
            ></button>`
          : nothing
      }`;
  }
  draw() {
    if (!this.ready) return;
    const studying = this.page === "study" && !!this.s;
    const views = {
      home: dashboard,
      library: collection,
      reviews: review,
      journal: logbook,
      settings,
      study: classroom,
    };
    render(
      html`<div class="shell ${studying ? "lessonShell" : ""}">
          ${studying ? nothing : this.sidebar()}
          <main>
            <header class="top">
              ${
                studying
                  ? html`<div class="row breadcrumb">
                      <button
                        class="icon"
                        aria-label="홈으로"
                        ?disabled=${this.busy}
                        @click=${() => this.nav("home")}
                      >
                        ${icon(ArrowLeft, 21)}</button
                      ><b>${this.s!.profile.title}</b
                      >${icon(ChevronRight, 14)}<span
                        >${this.s!.units[this.step]?.title || "수업 준비"}</span
                      >
                    </div>`
                  : html`<div class="row">
                      <button
                        class="icon mobile"
                        aria-label="메뉴"
                        @click=${() => {
                          this.menu = true;
                          this.draw();
                        }}
                      >
                        ${icon(Menu)}</button
                      ><span class="date"
                        >${new Date().toLocaleDateString("ko-KR", { year: "numeric", month: "long", day: "numeric", weekday: "long" })}</span
                      >
                    </div>`
              }
              <div class="row">
                ${this.demo ? html`<span class="tag">${icon(BookOpen, 14)} 체험 모드 · AI 미사용</span>${native ? html`<a href="index.html">체험 종료</a>` : nothing}` : this.quota.render()}
              </div>
            </header>
            ${this.connectionError || this.bridge.warning ? html`<div class="warning">${this.bridge.warning || this.connectionError}<button ?disabled=${this.connecting} @click=${() => this.connect()}>${icon(RefreshCw, 14)} 다시 연결</button></div>` : nothing}
            ${
              !this.online
                ? html`<section class="offline">
                    <h1>학습실에 연결하지 못했어.</h1>
                    <p>${this.failure}</p>
                    <button class="primary" @click=${() => location.reload()}>
                      다시 연결
                    </button>
                    <a href="?demo">예시로 둘러보기</a>
                  </section>`
                : views[this.page](this)
            }
          </main>
        </div>
        ${this.modal === "dot" ? dotDialog(this) : this.modal === "create" ? newCourse(this) : this.modal === "resource" ? resourceForm(this) : this.modal === "extend" ? addUnit(this) : nothing}
        ${
          this.online && this.failure
            ? html`<aside class="toast failure" role="alert">
                ${this.failure}${this.retry ? html`<button @click=${() => this.turn(this.retry!.intent, "", this.retry)}>다시 요청</button>` : nothing}<button
                  class="icon"
                  aria-label="닫기"
                  @click=${() => {
                    this.failure = "";
                    this.draw();
                  }}
                >
                  ${icon(X)}
                </button>
              </aside>`
            : this.notice
              ? html`<div class="toast" role="status">
                  ${icon(Check)} ${this.notice}
                </div>`
              : nothing
        }`,
      app,
    );
  }
}
void new App().init();
