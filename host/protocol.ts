import { StudyError } from "../core/contracts.ts";
export const LIMIT = 32 * 1024 * 1024;
export class Reader {
  buffer: Buffer = Buffer.alloc(0);
  read(chunk: Buffer, receive: (value: unknown) => void) {
    this.buffer = this.buffer.length
      ? Buffer.concat([this.buffer, chunk])
      : chunk;
    while (this.buffer.length >= 4) {
      const size = this.buffer.readUInt32LE(0);
      if (!size || size > LIMIT)
        throw new StudyError("요청은 32 MiB 이하여야 해.");
      if (this.buffer.length < 4 + size) return;
      const body = this.buffer.toString("utf8", 4, size + 4);
      this.buffer = this.buffer.subarray(size + 4);
      receive(JSON.parse(body));
    }
  }
}
export function frame(data: unknown) {
  const body = Buffer.from(JSON.stringify(data), "utf8");
  const header = Buffer.alloc(4);
  header.writeUInt32LE(body.length);
  return Buffer.concat([header, body]);
}
// Chrome limits each native → extension message to 1 MiB.
export function packets(id: string, data: unknown) {
  const text = JSON.stringify(data);
  if (Buffer.byteLength(text) < 750000)
    return [frame({ id, ...(data as object) })];
  const packets: Buffer[] = [];
  for (let i = 0; i < text.length; i += 100000)
    packets.push(
      frame({
        id,
        part: text.slice(i, i + 100000),
        last: i + 100000 >= text.length,
      }),
    );
  return packets;
}
