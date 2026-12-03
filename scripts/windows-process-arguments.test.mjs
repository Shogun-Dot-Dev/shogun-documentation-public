import assert from "node:assert/strict";
import test from "node:test";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import spawn from "cross-spawn";

test("Windows batch forwarding preserves shell characters as literal arguments", { skip: process.platform !== "win32" }, t => {
  const directory = mkdtempSync(join(tmpdir(), "docs-spawn-regression-"));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const command = join(directory, "forward.cmd");
  writeFileSync(join(directory, "capture.cjs"), "process.stdout.write(JSON.stringify(process.argv.slice(2)));\n");
  writeFileSync(command, `@"${process.execPath}" "%~dp0capture.cjs" %*\r\n`);
  const args = ['ordinary argument', '" & echo injected & "', '%SCRIBE_ARGUMENT_VALUE%', '!SCRIBE_ARGUMENT_VALUE!', 'a|b<c>d'];
  const result = spawn.sync(command, args, {
    encoding: "utf8", timeout: 5000, windowsHide: true,
    env: { ...process.env, SCRIBE_ARGUMENT_VALUE: "must-not-expand" },
  });
  assert.ok(!result.error, result.error?.message);
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(JSON.parse(result.stdout), args);
});
