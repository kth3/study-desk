import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { StudyError, validateEnvelope } from "../core/contracts.ts";
import { Codex } from "../providers/codex.ts";
import { Claude } from "../providers/claude.ts";
import { Store, directory } from "./store.ts";
import { Desk } from "./service.ts";
import { Reader, frame, packets } from "./protocol.ts";

const config = JSON.parse(
  readFileSync(join(__dirname, "config.local.json"), "utf8"),
);
if (process.argv[2] !== "chrome-extension://" + config.extensionId + "/")
  process.exit(2);
let desk: Desk | undefined;
function open() {
  if (!desk) {
    const root = resolve(config.folder);
    const store = new Store(root);
    const cwd = directory(join(root, ".session"));
    desk = new Desk(store, {
      codex: config.codex ? new Codex({ ...config.codex, cwd }) : undefined,
      claude: config.claude ? new Claude({ ...config.claude, cwd }) : undefined,
    });
  }
  return desk;
}
function send(id: string, data: unknown) {
  for (const b of packets(id, data)) process.stdout.write(b);
}
const reader = new Reader();
async function receive(value: unknown) {
  let id = String((value as { id?: unknown })?.id ?? "").slice(0, 64);
  try {
    const msg = validateEnvelope(value);
    id = msg.id;
    const api = open();
    const data = await api.handle(msg, (delta) =>
      process.stdout.write(frame({ id, delta })),
    );
    send(id, { data, warning: api.store.sync() });
  } catch (error) {
    send(id, {
      error:
        error instanceof StudyError
          ? error.message
          : "기록을 읽거나 저장할 수 없어. 설치 경로·권한·여유 공간을 확인한 뒤 새로고침해 줘.",
      warning: desk?.store.sync(),
    });
  }
}
process.stdin.on("data", (chunk) => {
  try {
    reader.read(chunk, (value) => void receive(value));
  } catch {
    desk?.stop();
    process.exit(3);
  }
});
process.stdin.on("end", () => {
  desk?.stop();
  desk?.store.close();
  process.exit(0);
});
process.stdout.on("error", () => {
  desk?.stop();
  process.exit(1);
});
