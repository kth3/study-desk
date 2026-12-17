import { z } from "zod";

const text = (max: number) => z.string().trim().min(1).max(max);
const short = text(240);
const id = z.uuid();
const index = z.int().min(0).max(63);
export const Profile = z.strictObject({
  title: text(64),
  goal: text(500),
  background: text(500),
  style: z.string().trim().max(500),
});
export type Profile = z.infer<typeof Profile>;
export const Provider = z.enum(["codex", "claude"]);
export type Provider = z.infer<typeof Provider>;
export const Session = z.strictObject({
  provider: Provider,
  model: z.string().regex(/^[a-zA-Z0-9._:-]{0,90}$/),
  effort: z.enum(["", "low", "medium", "high", "xhigh"]),
  search: z.boolean(),
});
export type Session = z.infer<typeof Session>;
export const defaults: Session = {
  provider: "codex",
  model: "",
  effort: "",
  search: true,
};
export const Syllabus = z.strictObject({
  title: text(100),
  objective: short,
  criterion: text(480),
});
const link = z.url({ protocol: /^https$/ }).max(1800);
export const Source = z.strictObject({
  title: short,
  url: link,
  excerpt: text(230),
  relevance: text(450),
  transcript: z.union([z.literal(""), link]),
  proof: z
    .strictObject({
      kind: z.enum(["text", "captions"]),
      at: z.iso.datetime(),
      start: z.int().nonnegative().nullable(),
    })
    .optional(),
});
export type Source = z.infer<typeof Source>;
export const Lesson = z.strictObject({
  body: text(16000),
  example: text(5000),
  question: text(2500),
  sources: z.array(Source).max(8),
});
export type Lesson = z.infer<typeof Lesson>;
export const Plan = z.strictObject({
  intro: text(800),
  units: z.array(Syllabus).min(1).max(24),
  first: Lesson,
});
export const Response = z.strictObject({
  message: text(9000),
  sources: z.array(Source).max(8),
});
export const Grade = z.strictObject({
  message: text(5000),
  verdict: z.enum(["pass", "retry"]),
  evidence: text(1000),
  mistake: z.string().max(700),
  next: short,
  reviewAnswer: z.string().max(2500),
});
export const Problem = z.strictObject({
  message: text(1800),
  question: text(2500),
  sources: z.array(Source).max(8),
});
export const Extra = z.strictObject({
  title: text(100),
  objective: short,
  criterion: text(480),
  lesson: Lesson,
});
export const Intent = z.enum([
  "plan",
  "lesson",
  "extend",
  "ask",
  "hint",
  "solve",
  "practice",
  "grade",
]);
export type Intent = z.infer<typeof Intent>;
export const Input = z.strictObject({
  intent: Intent,
  unit: index,
  text: text(6000),
  quote: z.string().max(1600),
  materials: z.array(id).max(3),
  session: Session,
});
export type Input = z.infer<typeof Input>;
const RecordData = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("create"), profile: Profile }),
  z.strictObject({ type: z.literal("submit"), input: Input }),
  z.strictObject({ type: z.literal("plan"), result: Plan }),
  z.strictObject({ type: z.literal("lesson"), result: Lesson }),
  z.strictObject({ type: z.literal("extend"), result: Extra }),
  z.strictObject({ type: z.literal("focus"), unit: index }),
  z.strictObject({ type: z.literal("reply"), result: Response }),
  z.strictObject({ type: z.literal("practice"), result: Problem }),
  z.strictObject({ type: z.literal("grade"), result: Grade }),
  z.strictObject({ type: z.literal("note"), unit: index, text: text(8000) }),
  z.strictObject({
    type: z.literal("material"),
    title: short,
    text: text(80000),
  }),
  z.strictObject({
    type: z.literal("review"),
    unit: index,
    rating: z.int().min(1).max(4),
  }),
  z.strictObject({ type: z.literal("archive"), hidden: z.boolean() }),
  z.strictObject({ type: z.literal("resetChat"), unit: index }),
]);
export type RecordData = z.infer<typeof RecordData>;
export const Entry = z.strictObject({
  at: z.iso.datetime(),
  request: id,
  day: z.iso.date(),
  data: RecordData,
});
export type Entry = z.infer<typeof Entry>;
export const Archive = z.strictObject({
  format: z.literal("study-desk/1"),
  events: z.array(Entry).min(1).max(30000),
});
export type Archive = z.infer<typeof Archive>;
const target = { subject: id, revision: z.int().nonnegative() };
export const Command = z.discriminatedUnion("op", [
  z.strictObject({ op: z.literal("list") }),
  z.strictObject({ op: z.literal("providers") }),
  z.strictObject({ op: z.literal("connect"), provider: Provider }),
  z.strictObject({ op: z.literal("limits"), provider: Provider }),
  z.strictObject({ op: z.literal("cancel"), target: id }),
  z.strictObject({ op: z.literal("get"), subject: id }),
  z.strictObject({ op: z.literal("export"), subject: id }),
  z.strictObject({ op: z.literal("import"), archive: Archive }),
  z.strictObject({ op: z.literal("create"), profile: Profile }),
  z.strictObject({ op: z.literal("turn"), ...target, input: Input }),
  z.strictObject({ op: z.literal("focus"), ...target, unit: index }),
  z.strictObject({
    op: z.literal("note"),
    ...target,
    unit: index,
    text: text(8000),
  }),
  z.strictObject({
    op: z.literal("material"),
    ...target,
    title: short,
    text: text(80000),
  }),
  z.strictObject({
    op: z.literal("review"),
    ...target,
    unit: index,
    rating: z.int().min(1).max(4),
  }),
  z.strictObject({ op: z.literal("archive"), ...target, hidden: z.boolean() }),
  z.strictObject({ op: z.literal("resetChat"), ...target, unit: index }),
  z.strictObject({
    op: z.literal("time"),
    subject: id,
    seconds: z.int().min(1).max(90),
  }),
]);
export type Command = z.infer<typeof Command>;
export const Envelope = z.strictObject({ id, command: Command });
export type Envelope = z.infer<typeof Envelope>;
export interface Model {
  id: string;
  name: string;
  efforts: string[];
  isDefault: boolean;
}
export interface Connection {
  signedIn: boolean;
  models: Model[];
  available?: Provider[];
}
export type Signal = (chunk: string) => void;
export class StudyError extends Error {}
export function dayKey(d = new Date()) {
  return [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, "0"),
    String(d.getDate()).padStart(2, "0"),
  ].join("-");
}
export function entry(
  request: string,
  data: RecordData,
  when = new Date(),
): Entry {
  return Entry.parse({
    request,
    data,
    at: when.toISOString(),
    day: dayKey(when),
  });
}
export function validateEnvelope(data: unknown): Envelope {
  const parsed = Envelope.safeParse(data);
  if (!parsed.success)
    throw new StudyError(
      "입력 형식이나 길이를 확인해 줘. 올바른 Study Desk 요청이 아니야.",
    );
  return parsed.data;
}
