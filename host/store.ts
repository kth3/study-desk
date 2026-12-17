import { overview, loadAdvice } from "./coach.ts";
import { DatabaseSync } from "node:sqlite";
import {
  lstatSync,
  mkdirSync,
  readFileSync,
  renameSync,
  writeFileSync,
} from "node:fs";
import { join, resolve } from "node:path";
import { randomUUID } from "node:crypto";
import {
  Archive,
  Entry,
  StudyError,
  dayKey,
  type RecordData,
  entry,
} from "../core/contracts.ts";
import {
  project,
  summary,
  handoff,
  journal,
  type Subject,
  type Library,
} from "../core/learning.ts";

export function directory(path: string) {
  mkdirSync(path, { recursive: true, mode: 0o700 });
  const stat = lstatSync(path);
  if (stat.isSymbolicLink() || !stat.isDirectory())
    throw new StudyError("연결된 폴더 대신 일반 데이터 폴더를 선택해 줘.");
  return path;
}
function write(path: string, body: string) {
  const previous = (() => {
    try {
      if (lstatSync(path).isFile()) return readFileSync(path, "utf8");
    } catch {
      /* new projection */
    }
  })();
  if (previous === body) return;
  const temp = path + "." + randomUUID() + ".tmp";
  writeFileSync(temp, body, { encoding: "utf8", flag: "wx", mode: 0o600 });
  renameSync(temp, path);
}
function markdown(src: string) {
  return src.replace(/<(?=[a-z!/])/gi, "&lt;").replace(/!\[/g, "\\![");
}
export function materialize(root: string, s: Subject, events: Entry[]) {
  const home = directory(join(directory(join(root, "subjects")), s.id));
  const lessons = directory(join(home, "lessons")),
    journalDir = directory(join(home, "journal")),
    materials = directory(join(home, "materials"));
  const course = {
    id: s.id,
    revision: s.revision,
    profile: s.profile,
    intro: s.intro,
    archived: s.archived,
    units: s.units.map(({ lesson, ...unit }) => ({
      ...unit,
      question: lesson?.question,
    })),
  };
  write(join(home, "course.json"), JSON.stringify(course, null, 2) + "\n");
  write(
    join(home, "events.jsonl"),
    events.map((e) => JSON.stringify(e)).join("\n") + "\n",
  );
  write(join(home, "STUDY.md"), markdown(handoff(s)));
  s.units.forEach((u, i) => {
    if (!u.lesson) return;
    const { body, example, question, sources } = u.lesson;
    write(
      join(lessons, String(i + 1).padStart(2, "0") + ".md"),
      markdown(
        [
          "# " + u.title,
          u.objective,
          "## 본문",
          body,
          "## 예제",
          example,
          "## 확인 문제",
          question,
          "기준: " + u.criterion,
          ...sources.map(
            (src) =>
              "- " +
              src.title +
              ": " +
              src.url +
              " · " +
              src.relevance +
              " · " +
              (src.proof?.kind === "captions" ? "자막만 확인" : "원문 대조") +
              " " +
              (src.proof?.at || ""),
          ),
        ].join("\n\n") + "\n",
      ),
    );
  });
  for (const m of s.materials)
    write(join(materials, m.id + ".txt"), m.title + "\n\n" + m.text);
  const byDay = new Map<string, string[]>();
  for (const row of journal(s).reverse()) {
    if (!byDay.has(row.day))
      byDay.set(row.day, ["# " + row.day + " · " + s.profile.title]);
    byDay
      .get(row.day)!
      .push("## " + (s.units[row.unit]?.title || "시작"), row.body);
  }
  for (const [day, rows] of byDay)
    write(join(journalDir, day + ".md"), markdown(rows.join("\n\n") + "\n"));
}
export class Store {
  root: string;
  db: DatabaseSync;
  constructor(root: string) {
    this.root = directory(resolve(root));
    const dbPath = join(this.root, "desk.sqlite");
    if (lstatSync(dbPath, { throwIfNoEntry: false })?.isSymbolicLink())
      throw new StudyError("데이터베이스 경로를 확인해 줘.");
    this.db = new DatabaseSync(dbPath, { timeout: 5000 });
    this.db
      .exec(`PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL;
    CREATE TABLE IF NOT EXISTS courses(id TEXT PRIMARY KEY, revision INTEGER, summary TEXT, projected INTEGER DEFAULT 0);
    CREATE TABLE IF NOT EXISTS events(subject TEXT, version INTEGER, payload TEXT NOT NULL, PRIMARY KEY(subject,version));
    CREATE TABLE IF NOT EXISTS requests(id TEXT PRIMARY KEY, subject TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS activity(day TEXT,subject TEXT,seconds INTEGER,PRIMARY KEY(day,subject));`);
  }
  close() {
    this.db.close();
  }
  transaction<T>(fn: () => T): T {
    this.db.exec("BEGIN IMMEDIATE");
    try {
      const value = fn();
      this.db.exec("COMMIT");
      return value;
    } catch (error) {
      this.db.exec("ROLLBACK");
      throw error;
    }
  }
  list(): Library {
    const subjects = this.db
      .prepare("SELECT summary FROM courses")
      .all()
      .map((r) => JSON.parse(String(r.summary)))
      .sort((a, b) => b.updated.localeCompare(a.updated));
    const activity = this.db
      .prepare("SELECT * FROM activity ORDER BY day DESC")
      .all() as unknown as Library["activity"];
    return {
      subjects,
      activity,
      folder: this.root,
      coachFolder: join(this.root, "coach"),
      advice: loadAdvice(this.root),
    };
  }
  recordTime(id: string, subject: string, seconds: number) {
    this.transaction(() => {
      if (!this.db.prepare("SELECT id FROM courses WHERE id=?").get(subject))
        throw new StudyError("과목을 찾지 못했어.");
      if (
        !this.db
          .prepare("INSERT OR IGNORE INTO requests VALUES (?,?)")
          .run(id, subject).changes
      )
        return;
      this.db
        .prepare(
          "INSERT INTO activity VALUES(?,?,?) ON CONFLICT(day,subject) DO UPDATE SET seconds=seconds+excluded.seconds",
        )
        .run(dayKey(), subject, seconds);
    });
  }
  history(id: string) {
    const events = this.db
      .prepare("SELECT payload FROM events WHERE subject=? ORDER BY version")
      .all(id)
      .map((r) => Entry.parse(JSON.parse(String(r.payload))));
    if (!events.length) throw new StudyError("과목을 찾지 못했어.");
    return events;
  }
  get(id: string) {
    return project(id, this.history(id));
  }
  export(id: string): Archive {
    return { format: "study-desk/1", events: this.history(id) };
  }
  start(request: string, events: Entry[]) {
    const id = randomUUID(),
      s = project(id, events);
    this.transaction(() => {
      this.register(request, id);
      this.db
        .prepare("INSERT INTO courses(id,revision,summary) VALUES(?,?,?)")
        .run(id, s.revision, JSON.stringify(summary(s)));
      const put = this.db.prepare("INSERT INTO events VALUES(?,?,?)");
      events.forEach((e, i) => put.run(id, i + 1, JSON.stringify(e)));
    });
    return s;
  }
  register(request: string, id: string) {
    if (
      !this.db
        .prepare("INSERT OR IGNORE INTO requests VALUES(?,?)")
        .run(request, id).changes
    )
      throw new StudyError("이미 처리한 요청이야. 최신 기록을 불러와 줘.");
  }
  append(
    id: string,
    revision: number,
    request: string,
    data: RecordData,
    completion = false,
  ) {
    return this.transaction(() => {
      const events = this.history(id);
      if (events.length !== revision)
        throw new StudyError(
          "다른 탭에서 이 과목이 바뀌었어. 최신 기록을 확인하고 다시 시도해 줘.",
        );
      if (!completion) this.register(request, id);
      const e = entry(request, data);
      events.push(e);
      const s = project(id, events);
      this.db
        .prepare("INSERT INTO events VALUES(?,?,?)")
        .run(id, s.revision, JSON.stringify(e));
      this.db
        .prepare("UPDATE courses SET revision=?,summary=? WHERE id=?")
        .run(s.revision, JSON.stringify(summary(s)), id);
      return s;
    });
  }
  // SQLite is authoritative. Serialize derived-file writes across native hosts;
  // a crash never advances the projected marker, so reconnect can repair them.
  sync() {
    try {
      if (
        !this.db
          .prepare("SELECT 1 FROM courses WHERE revision!=projected LIMIT 1")
          .get() &&
        lstatSync(join(this.root, "coach", "summary.json"), {
          throwIfNoEntry: false,
        })
      )
        return "";
      this.transaction(() => {
        for (const row of this.db
          .prepare("SELECT id FROM courses WHERE revision!=projected")
          .all()) {
          const id = String(row.id),
            events = this.history(id);
          materialize(this.root, project(id, events), events);
          this.db
            .prepare("UPDATE courses SET projected=revision WHERE id=?")
            .run(id);
        }
        const folder = directory(join(this.root, "coach"));
        write(
          join(folder, "summary.json"),
          JSON.stringify(overview(this.list().subjects), null, 2) + "\n",
        );
      });
      return "";
    } catch {
      return "기록은 DB에 저장됐지만 읽기용 파일을 갱신하지 못했어. 폴더 권한과 여유 공간을 확인한 뒤 다시 연결해 줘.";
    }
  }
}
