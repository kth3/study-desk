import { html, nothing } from "lit";
import { ChevronDown, RefreshCw, SlidersHorizontal, CircleAlert } from "lucide";
import { icon, pct, date } from "./ui.ts";
import type { Connection, Session, Provider } from "../core/contracts.ts";
import { type Quota, mainBucket, needsPoll } from "../core/quota.ts";
export class QuotaView {
  conn?: Connection;
  q?: Quota;
  error = "";
  open = false;
  loading = false;
  queued = false;
  lastTry = 0;
  available: Provider[] = [];
  locked = false;
  switching = false;
  connecting = false;
  reconnect: () => Promise<void>;
  session: Session;
  draw: () => void;
  read: () => Promise<Quota>;
  constructor(
    session: Session,
    draw: () => void,
    read: () => Promise<Quota>,
    reconnect: () => Promise<void>,
  ) {
    this.session = session;
    this.draw = draw;
    this.read = read;
    this.reconnect = reconnect;
  }
  async switch(provider: Provider) {
    if (
      this.locked ||
      this.loading ||
      this.switching ||
      this.connecting ||
      !this.available.includes(provider)
    )
      return;
    this.switching = true;
    this.conn = undefined;
    this.q = undefined;
    this.error = "";
    Object.assign(this.session, { model: "", effort: "", provider });
    this.save();
    try {
      await this.reconnect();
    } finally {
      this.switching = false;
      this.draw();
    }
  }
  async refresh(force = false) {
    if (!this.conn?.signedIn) return;
    if (this.loading) {
      if (force) this.queued = true;
      return;
    }
    if (
      !force &&
      (document.hidden ||
        Date.now() - this.lastTry < 30000 ||
        !needsPoll(this.q, Date.now()))
    )
      return;
    this.loading = true;
    this.lastTry = Date.now();
    this.draw();
    try {
      this.q = await this.read();
      this.error = "";
    } catch {
      this.error = "한도를 조회하지 못했어.";
    } finally {
      this.loading = false;
      this.draw();
      if (this.queued) {
        this.queued = false;
        void this.refresh(true);
      }
    }
  }
  save() {
    localStorage.setItem("desk.session", JSON.stringify(this.session));
    this.draw();
  }
  render() {
    const s = this.session,
      conn = this.conn,
      provider = s.provider === "codex" ? "Codex" : "Claude";
    const model = conn?.models.find((m) => m.id === s.model);
    const q = this.q,
      b = mainBucket(q, s.model);
    const selected = b?.windows
      .filter((w) => w.name !== "개인 한도")
      .slice(0, 2);
    const stale = !!this.error || (!!q && needsPoll(q, Date.now()));
    const summary = selected?.length
      ? selected.map((w) => w.name + " " + w.remaining + "%").join(" · ")
      : "";
    const low = selected?.some((w) => w.remaining < 15) || q?.allowed === false;
    const toggle = () => {
      this.open = !this.open;
      this.draw();
      if (this.open) void this.refresh();
    };
    return html`<div class="modelBox">
      <button
        id="modelButton"
        class="model"
        @click=${toggle}
        aria-expanded=${this.open}
        title=${"모델 설정 · 남은 한도 " + (summary || "조회")}
      >
        <span class="statusDot ${conn?.signedIn ? "ready" : ""}"></span
        ><b>${model?.name || s.model || provider + " 기본"}</b>
        <span class="quotaMini ${low ? "low" : ""}"
          >${summary ? (stale ? "이전 " : "남은 ") + summary : this.loading ? "한도 조회 중" : this.error ? "한도 조회 실패" : "한도"}</span
        >${icon(ChevronDown, 15)}
      </button>
      ${
        this.open
          ? html`<div
              class="flyout"
              role="region"
              aria-label="모델과 사용 한도"
            >
              <h3>${icon(SlidersHorizontal)} 모델 설정</h3>
              <label
                >튜터 연결<select
                  id="provider"
                  ?disabled=${this.loading || this.switching || this.locked || this.connecting || !this.available.length}
                  @change=${(e: Event) => this.switch((e.target as HTMLSelectElement).value as Provider)}
                >
                  <option
                    value="codex"
                    ?selected=${s.provider === "codex"}
                    ?disabled=${!this.available.includes("codex")}
                  >
                    Codex
                  </option>
                  <option
                    value="claude"
                    ?selected=${s.provider === "claude"}
                    ?disabled=${!this.available.includes("claude")}
                  >
                    Claude Code
                  </option>
                </select></label
              >
              <label
                >모델<select
                  id="model"
                  .value=${s.model}
                  @change=${(e: Event) => {
                    s.model = (e.target as HTMLSelectElement).value;
                    s.effort = "";
                    this.save();
                  }}
                >
                  <option value="">${provider} 기본 설정</option>
                  ${conn?.models.map((m) => html`<option value=${m.id} ?selected=${m.id === s.model}>${m.name}</option>`)}
                </select></label
              >
              <label
                >추론 수준<select
                  .value=${s.effort}
                  @change=${(e: Event) => {
                    s.effort = (e.target as HTMLSelectElement)
                      .value as Session["effort"];
                    this.save();
                  }}
                >
                  <option value="">기본</option>
                  ${(model?.efforts || ["low", "medium", "high"]).filter((v) => ["low", "medium", "high", "xhigh"].includes(v)).map((v) => html`<option ?selected=${s.effort === v} value=${v}>${v}</option>`)}
                </select></label
              >
              <label class="row"
                ><input
                  type="checkbox"
                  .checked=${s.search}
                  @change=${() => {
                    s.search = !s.search;
                    this.save();
                  }}
                />
                공개 웹 자료 검색 허용</label
              >
              <hr />
              <div class="row spread">
                <h3>구독 한도 · 남은 비율</h3>
                <button
                  id="refreshQuota"
                  class="icon"
                  aria-label="한도 새로고침"
                  title="한도 새로고침"
                  ?disabled=${this.loading || !conn?.signedIn}
                  @click=${() => this.refresh(true)}
                >
                  ${icon(RefreshCw, 16)}
                </button>
              </div>
              ${this.error ? html`<p class="warn">${this.error} ${q ? "이전 조회값이야." : ""}</p>` : nothing}
              ${q?.allowed === false ? html`<p class="warn">${icon(CircleAlert)} 기본 제공량 사용이 제한된 상태야.</p>` : nothing}
              ${
                q?.buckets.length
                  ? q.buckets.map(
                      (group) =>
                        html`<div class="quotaGroup">
                          <b>${group.label}</b>${group.windows.map(
                            (w) =>
                              html`<div
                                class="quotaRow ${w.remaining < 15 ? "low" : ""}"
                              >
                                <div class="row spread">
                                  <span>${w.name}</span><b>${w.remaining}%</b>
                                </div>
                                ${pct(w.remaining)}<small
                                  >${w.reset ? date(w.reset, true) + " 초기화" : "초기화 시각 미제공"}</small
                                >
                              </div>`,
                          )}
                        </div>`,
                    )
                  : html`<p class="subtle">
                      ${this.loading ? "구독 한도 조회 중…" : "제공된 한도 정보가 없어."}
                    </p>`
              }
              <small
                >${q?.buckets.length ? date(q.at, true) + " 확인 · " : ""}${s.provider === "claude" ? "Claude가 보낸 최근 사용량만 표시 · 별도 추론 없음" : "수업 응답 후와 탭 사용 중 5분마다 갱신"}</small
              >
            </div>`
          : nothing
      }
    </div>`;
  }
}
