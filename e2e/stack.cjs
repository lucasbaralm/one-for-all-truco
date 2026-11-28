#!/usr/bin/env node
// Brings up only the test stack (fake Supabase + room servers + Next) and stays up until Ctrl+C, to open the game
// by hand in the browser with a fake session (`localStorage["sb-localhost-auth-token"]`, see kit.sessionJson) or
// to investigate a test failure by looking at the Next/wrangler log.
//   node e2e/stack.cjs            # speed 1 (real time)
//   SPEED=8 node e2e/stack.cjs

const kit = require("./kit.cjs");

(async () => {
  const stack = await kit.startStack({ speed: Number(process.env.SPEED) || 1, next: true });
  console.log(`PRONTO: ${kit.BASE}  (room servers em :${kit.PORTS.party}, Supabase de mentira em :${kit.PORTS.supabase})`);
  const stop = async () => {
    await stack.stop();
    process.exit(0);
  };
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
  setInterval(() => {
    const t = stack.next.text();
    if (/error|Error/.test(t.slice(-600))) console.log("[next]", t.slice(-600));
  }, 5000);
})();
