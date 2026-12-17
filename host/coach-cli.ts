import { coach } from "./coach.ts";
try {
  const [op, id] = process.argv.slice(2);
  if (!["status", "claim", "apply"].includes(op))
    throw Error("Usage: node coach.cjs status | claim | apply <id>");
  console.log(JSON.stringify(coach(__dirname, op, id), null, 2));
} catch (e) {
  console.error((e as Error).message);
  process.exitCode = 1;
}
