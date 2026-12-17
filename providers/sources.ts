import { lookup } from "node:dns/promises";
import { request } from "node:https";
import { isIP } from "node:net";
import ipaddr from "ipaddr.js";
import { Parser } from "htmlparser2";
import {
  type Source,
  type RecordData,
  type Input,
  StudyError,
} from "../core/contracts.ts";
import type { Subject } from "../core/learning.ts";

// Only public, direct HTTPS text. Each redirect is checked and the approved
// DNS answer is pinned to the connection. Do not forward cookies or auth.
export function publicAddress(address: string) {
  const ip = ipaddr.process(address);
  if (ip.range() !== "unicast") return false;
  if (ip.kind() === "ipv6" && (ip.toByteArray()[0] & 0xe0) !== 0x20)
    return false;
  return true;
}
export function safeURL(value: string) {
  const u = new URL(value);
  if (
    u.protocol !== "https:" ||
    u.port ||
    u.username ||
    u.password ||
    !u.hostname.includes(".") ||
    isIP(u.hostname) ||
    u.hostname.includes(":") ||
    /\.(local|internal|localhost|home|lan|test|invalid)\.?$/i.test(u.hostname)
  )
    throw Error("Public HTTPS pages only");
  u.hash = "";
  return u;
}
const excluded = new Set([
  "script",
  "noscript",
  "style",
  "template",
  "svg",
  "nav",
  "footer",
  "head",
  "iframe",
  "form",
]);
export function plainText(body: string) {
  const out: string[] = [];
  let depth = 0;
  const parser = new Parser(
    {
      onopentag(name) {
        if (excluded.has(name)) depth++;
      },
      onclosetag(name) {
        if (excluded.has(name)) depth--;
        else if (!depth && /^(br|p|li|div|td|tr|h[1-6])$/.test(name))
          out.push("\n");
      },
      ontext(t) {
        if (!depth) out.push(t);
      },
    },
    { decodeEntities: true },
  );
  parser.end(body);
  return out.join("");
}
export async function readPage(
  value: string,
  signal: AbortSignal,
  redirects = 0,
): Promise<{ text: string; url: string; html: string }> {
  signal.throwIfAborted();
  const u = safeURL(value);
  const answers = await lookup(u.hostname, { all: true });
  if (!answers.length || !answers.every((a) => publicAddress(a.address)))
    throw Error("Not public");
  const addr = answers.find((a) => a.family === 4) || answers[0];
  return new Promise((resolve, reject) => {
    const req = request(
      u,
      {
        method: "GET",
        agent: false,
        signal,
        family: addr.family,
        lookup: (_host, _opts, cb) => cb(null, addr.address, addr.family),
        headers: {
          "user-agent":
            "StudyDesk/0.1 (educational source check; +https://github.com/kth3/study-desk)",
          accept: "text/html, text/plain, text/vtt",
          "accept-encoding": "identity",
        },
      },
      (res) => {
        res.on("error", reject);
        if (
          res.statusCode &&
          [301, 302, 303, 307, 308].includes(res.statusCode) &&
          res.headers.location &&
          redirects < 3
        ) {
          res.destroy();
          try {
            resolve(
              readPage(
                new URL(res.headers.location, u).href,
                signal,
                redirects + 1,
              ),
            );
          } catch (e) {
            reject(e);
          }
          return;
        }
        const ct = res.headers["content-type"] || "";
        if (res.statusCode !== 200 || !/^text\/(html|plain|vtt)\b/i.test(ct)) {
          res.destroy();
          reject(Error("Not a text page"));
          return;
        }
        let size = 0;
        const chunks: Buffer[] = [];
        res.on("data", (chunk) => {
          size += chunk.length;
          if (size > 3 * 1024 * 1024) {
            res.destroy();
            reject(Error("Page too large"));
            return;
          }
          chunks.push(chunk);
        });
        res.on("end", () => {
          const body = Buffer.concat(chunks).toString("utf8");
          resolve({
            text: /text\/html/i.test(ct) ? plainText(body) : body,
            url: u.href,
            html: body,
          });
        });
      },
    );
    req.on("error", reject);
    req.end();
  });
}
function normal(text: string) {
  return text
    .normalize("NFKC")
    .replace(/[\s\u200b\u00ad]+/gu, "")
    .toLowerCase();
}
export function videoId(url: URL) {
  const name = url.hostname.replace(/^(www\.|m\.|music\.)/, "");
  if (!["youtube.com", "youtube-nocookie.com", "youtu.be"].includes(name))
    return undefined;
  const id =
    name === "youtu.be"
      ? url.pathname.slice(1)
      : url.searchParams.get("v") || url.pathname.split("/")[2] || "";
  if (!/^[\w-]{11}$/.test(id)) throw Error("Video id missing");
  return id;
}
export function cue(text: string, excerpt: string) {
  const lines = text.split(/\r?\n/);
  // Do not infer times from nearby search hits, chapter headings or prose.
  for (let i = 0; i < lines.length; i++) {
    const m =
      /^\s*\[?(?:(\d{1,2}):)?(\d{1,2}):(\d{2})(?:[.,]\d+)?\]?\s+(.*)$/.exec(
        lines[i],
      );
    if (!m || +m[2] > 59 || +m[3] > 59) continue;
    let phrase = m[4];
    if (phrase.startsWith("-->")) {
      phrase = "";
      for (
        let j = i + 1;
        j < lines.length && lines[j].trim() && j <= i + 8;
        j++
      ) {
        if (lines[j].includes("-->")) break;
        phrase += " " + lines[j];
      }
    }
    if (normal(phrase).includes(normal(excerpt)))
      return Number(m[1] || 0) * 3600 + Number(m[2]) * 60 + Number(m[3]);
  }
  return null;
}
// A publisher may list the video and a separate SRT/VTT on one lesson page.
// Link them only when the association is unambiguous.
function subtitleLink(html: string, base: string, id: string) {
  const videos = new Set<string>(),
    captions = new Set<string>();
  const parser = new Parser({
    onopentag(tag, attrs) {
      if (!["a", "track", "iframe"].includes(tag)) return;
      const href = attrs.href || attrs.src;
      if (!href) return;
      try {
        const link = new URL(href, base);
        if (/\.(srt|vtt)$/i.test(link.pathname))
          captions.add(safeURL(link.href).href);
        const v = videoId(link);
        if (v) videos.add(v);
      } catch {
        /* non-video navigation */
      }
    },
  });
  parser.end(html);
  if (videos.size === 1 && videos.has(id) && captions.size === 1)
    return [...captions][0];
}
export async function verifySource(
  src: Source,
  signal: AbortSignal,
  read = readPage,
): Promise<Source> {
  const u = safeURL(src.url),
    video = videoId(u);
  const phrase = normal(src.excerpt);
  if (phrase.length < 8 || src.excerpt.trim().split(/\s+/).length > 23)
    throw Error("Unsuitable excerpt");
  const page = await read(
    video ? safeURL(src.transcript).href : u.href,
    signal,
  );
  const at = new Date().toISOString();
  if (video) {
    const link = subtitleLink(page.html, page.url, video);
    const transcript = link ? await read(link, signal) : page;
    if (
      !page.html.includes(video) ||
      !normal(transcript.text).includes(phrase) ||
      !/(transcript|subtitle|caption|자막|대본|[0-9]:[0-9][0-9])/i.test(
        transcript.text,
      )
    )
      throw Error("Transcript does not match");
    const start = cue(transcript.text, src.excerpt);
    return {
      ...src,
      transcript: transcript.url,
      url:
        "https://www.youtube.com/watch?v=" +
        video +
        (start === null ? "" : "&t=" + start + "s"),
      proof: { kind: "captions", at, start },
    };
  }
  if (videoId(new URL(page.url)) || !normal(page.text).includes(phrase))
    throw Error("Quote not located");
  return {
    ...src,
    transcript: "",
    url: page.url + new URL(src.url).hash,
    proof: { kind: "text", at, start: null },
  };
}
export function sourceGroup(data: RecordData) {
  switch (data.type) {
    case "plan":
      return data.result.first;
    case "extend":
      return data.result.lesson;
    case "lesson":
    case "reply":
    case "practice":
      return data.result;
    default:
      return undefined;
  }
}
export async function checked(
  s: Subject,
  input: Input,
  data: RecordData,
  signal: AbortSignal,
  read = readPage,
) {
  const group = sourceGroup(data);
  if (!group) return { data, missing: false };
  const refs = group.sources;
  const reuse =
    (input.intent === "practice" && s.units[input.unit]?.lesson?.sources) || [];
  group.sources = [];
  if (input.session.search) {
    const bounded = AbortSignal.any([signal, AbortSignal.timeout(10000)]);
    const attempts = await Promise.allSettled(
      refs.slice(0, 4).map((ref) => verifySource(ref, bounded, read)),
    );
    for (const result of attempts)
      if (
        result.status === "fulfilled" &&
        !group.sources.some((x) => x.url === result.value.url)
      )
        group.sources.push(result.value);
  }
  if (signal.aborted) throw new StudyError("확인을 중지했어.");
  if (!group.sources.length && reuse.length) group.sources.push(...reuse);
  const missing =
    input.session.search &&
    !group.sources.length &&
    (refs.length > 0 ||
      ["plan", "lesson", "extend", "practice"].includes(input.intent));
  return { data, missing };
}
export function unresolved(data: RecordData) {
  const g = sourceGroup(data);
  const note =
    "\n\n> 원문 대조에 성공한 외부 자료가 없어. 이번 내용은 AI 설명이며 출처 확인이 필요해.";
  if (g && "body" in g) g.body = g.body.slice(0, 15500) + note;
  else if (g && "message" in g)
    g.message =
      g.message.slice(0, data.type === "practice" ? 1650 : 8500) + note;
  return data;
}
