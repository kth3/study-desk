import type { Source } from "../core/contracts.ts";
import { html, nothing } from "lit";
import { unsafeHTML } from "lit/directives/unsafe-html.js";
import {
  createElement,
  type IconNode,
  BookOpen,
  Languages,
  Globe,
  Atom,
  ChartNoAxesColumn,
  CodeXml,
  Music2,
} from "lucide";
import DOMPurify from "dompurify";
import katex from "katex";
import { Marked, type Tokens } from "marked";
export const icon = (shape: IconNode, size = 18) =>
  createElement(shape, {
    width: size,
    height: size,
    "stroke-width": 1.8,
    "aria-hidden": "true",
  });
export const brand = () =>
  html`<span class="brand"
    ><img src="icon48.png" width="32" height="32" alt="" />Study Desk</span
  >`;
export const date = (d: string | number, withTime = false) =>
  new Date(d).toLocaleString("ko-KR", {
    month: "short",
    day: "numeric",
    ...(withTime ? { hour: "2-digit", minute: "2-digit" } : {}),
  });
export const num = (n: number) => String(n).padStart(2, "0");
export const duration = (n: number) =>
  n < 60
    ? n + "초"
    : (n >= 3600 ? Math.floor(n / 3600) + "시간 " : "") +
      Math.floor((n % 3600) / 60) +
      "분";
export const pct = (value: number) =>
  html`<span
    role="progressbar"
    aria-valuemin="0"
    aria-valuemax="100"
    aria-valuenow=${value}
    class="bar"
    ><i style="width:${value}%"></i
  ></span>`;
export function theme(title: string) {
  const options: [RegExp, IconNode, string][] = [
    [/영어|언어|어학|일본어|중국어|english/i, Languages, "peach"],
    [/경제|투자|역사|지리|world/i, Globe, "mint"],
    [/수학|통계|확률|분석|데이터|미적분/i, ChartNoAxesColumn, "blue"],
    [/과학|물리|화학|생물|공학/i, Atom, "plum"],
    [/코딩|프로그래[밍머]|컴퓨터|파이썬|python|javascript/i, CodeXml, "ink"],
    [/음악|악기|피아노/i, Music2, "peach"],
  ];
  const [, shape, tint] = options.find(([re]) => re.test(title)) || [
    null,
    BookOpen,
    ["blue", "mint", "peach", "plum"][title.charCodeAt(0) % 4],
  ];
  return html`<span class="subjectIcon ${tint}">${icon(shape, 22)}</span>`;
}
const markdown = new Marked({ gfm: true, breaks: true });
markdown.use({
  renderer: {
    html: ({ text }: Tokens.HTML | Tokens.Tag) =>
      text
        .replaceAll("&", "&amp;")
        .replaceAll("<", "&lt;")
        .replaceAll(">", "&gt;"),
    image: () => "",
  },
  extensions: [
    {
      name: "math",
      level: "inline",
      start: (src) => src.indexOf("$"),
      tokenizer(src) {
        const m = /^(\$\$?)(?!\s)([\s\S]+?)(?<!\s)\1(?!\d)/.exec(src);
        if (m)
          return {
            type: "math",
            raw: m[0],
            formula: m[2],
            display: m[1].length === 2,
          };
      },
      renderer(token) {
        try {
          return katex.renderToString(token.formula, {
            displayMode: token.display,
            throwOnError: false,
            output: "mathml",
            trust: false,
            maxExpand: 300,
            maxSize: 10,
          });
        } catch {
          return "수식 오류";
        }
      },
    },
  ],
});
DOMPurify.addHook("afterSanitizeAttributes", (node) => {
  if (node.nodeName.toLowerCase() === "a") {
    const href = node.getAttribute("href") || "";
    if (!/^https?:\/\//i.test(href)) node.removeAttribute("href");
    else {
      node.setAttribute("target", "_blank");
      node.setAttribute("rel", "noopener noreferrer");
    }
  }
});
const cache = new Map<string, string>();
export function md(text: string) {
  if (!cache.has(text)) {
    let value: string;
    try {
      value = DOMPurify.sanitize(
        markdown.parse(text, { async: false }) as string,
        {
          USE_PROFILES: { html: true, mathMl: true },
          FORBID_TAGS: [
            "style",
            "form",
            "img",
            "input",
            "button",
            "audio",
            "video",
            "iframe",
            "object",
            "embed",
            "link",
            "meta",
          ],
          FORBID_ATTR: ["style", "name", "id", "src", "srcset"],
          ALLOW_DATA_ATTR: false,
        },
      );
    } catch {
      value = text.replaceAll("&", "&amp;").replaceAll("<", "&lt;");
    }
    if (cache.size >= 80) cache.delete(cache.keys().next().value!);
    cache.set(text, value);
  }
  return html`<div class="md">${unsafeHTML(cache.get(text)!)}</div>`;
}
export function sources(items?: Source[]) {
  return items?.length
    ? html`<div class="sources">
        <strong>참고 자료</strong>${items.map(
          (item, i) =>
            html`<details>
              <summary>
                ${i + 1}. ${item.title} ·
                ${item.proof?.kind === "captions" ? "자막만 대조 · 화면 미확인" : item.proof ? "원문 대조" : "대조 기록 없음"}
              </summary>
              <p>${item.relevance}</p>
              <blockquote>${item.excerpt}</blockquote>
              <a href=${item.url} target="_blank" rel="noopener noreferrer"
                >${item.proof?.kind === "captions" ? (item.proof.start !== null ? "확인 구간 열기" : "영상 열기 · 구간 미확인") : "원문 열기"}
                ↗</a
              >
              ${item.transcript ? html`<a href=${item.transcript} target="_blank" rel="noopener noreferrer">자막 출처 ↗</a>` : nothing}<small
                >${item.proof ? " · " + date(item.proof.at, true) : ""}</small
              >
            </details>`,
        )}
      </div>`
    : nothing;
}

export const deskArt = () =>
  html`<svg
    class="deskArt"
    viewBox="0 0 380 248"
    aria-hidden="true"
    fill="none"
  >
    <g stroke="#a7c5f8" stroke-width="1.2">
      <path
        d="M36 183L314 30M49 196L330 42M66 207L346 54M83 219L360 67M135 224L361 100M183 227L369 126M235 228L365 155M293 230L361 193M15 165L257 32M6 150L212 36M10 127L163 43"
      />
      <path
        d="M6 127L193 228M19 113L227 226M39 105L256 223M63 98L286 220M83 91L318 218M99 79L344 212M116 68L366 204M140 58L368 183M168 52L371 163M200 47L371 140M229 40L366 115M277 39L359 84"
      />
    </g>
    <ellipse cx="202" cy="194" rx="133" ry="26" fill="#96b8f2" opacity=".45" />
    <circle cx="273" cy="74" r="49" fill="#ffbb68" />
    <path
      d="M257 50q12-15 30-13"
      stroke="#fff0cd"
      stroke-width="4"
      stroke-linecap="round"
    />
    <g
      stroke="#193c77"
      stroke-width="2.4"
      stroke-linejoin="round"
      stroke-linecap="round"
    >
      <path d="m64 151 130-46 127 49-128 62z" fill="#1d56c9" />
      <path d="m64 141 129 44 127-46 1 15-127 59-130-62z" fill="#fffaf0" />
      <path d="m52 132 130-49 142 51-132 61z" fill="#3c78ed" />
      <path
        d="m61 129 16-69q74-10 125 44 50-26 111-24l-5 65q-52 1-116 45-52-57-131-61Z"
        fill="#fffdf6"
      />
      <path
        d="m191 187 11-83M71 122q63-6 113 54M202 175q44-33 99-39"
        stroke="#9bb7d9"
        stroke-width="1.75"
      />
      <path
        d="M88 78q45-3 83 26m-86-14q42-3 78 22m-81-9q31 0 50 12m87-1 17-5m7 9 52-17m-80 35 78-24m-83 36 43-12"
        stroke="#78a2de"
        stroke-width="3.4"
      />
      <path d="m257 91-7 39-11-5-12 12 7-39z" fill="#f8754a" />
      <path d="M83 61q11-5 19-5 60 1 100 48" stroke="#204174" />
      <g transform="rotate(25 147 79)">
        <rect x="141" y="11" width="15" height="101" rx="3" fill="#f7ae42" />
        <path d="M141 112l8 20 7-20z" fill="#ffebc5" />
        <path d="M147 126l2 6 3-7z" fill="#193c77" />
        <path d="M141 27h15M148 32v76" />
        <rect x="141" y="11" width="15" height="12" rx="3" fill="#fd8b72" />
      </g>
      <path
        d="M320 52v23m-11-12h22M44 79v17m-8-8h16"
        stroke="#315eb0"
        stroke-width="3"
      />
    </g>
  </svg>`;
