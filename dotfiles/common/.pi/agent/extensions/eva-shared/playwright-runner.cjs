const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;

async function main() {
  const [packagePath, endpoint, targetId] = process.argv.slice(2);
  const { chromium } = require(packagePath);
  let code = "";
  process.stdin.setEncoding("utf8");
  for await (const chunk of process.stdin) code += chunk;

  const browser = await chromium.connectOverCDP(endpoint, { noDefaults: true, timeout: 5_000 });
  let activePage;
  for (const context of browser.contexts()) {
    for (const page of context.pages()) {
      const cdp = await context.newCDPSession(page);
      const { targetInfo } = await cdp.send("Target.getTargetInfo").finally(() => cdp.detach());
      if (targetInfo.targetId === targetId) {
        activePage = page;
        break;
      }
    }
    if (activePage) break;
  }
  if (!activePage) throw new Error("The selected Chrome tab is no longer available.");
  activePage.setDefaultTimeout(8_000);
  activePage.setDefaultNavigationTimeout(12_000);
  const result = await new AsyncFunction("page", code)(activePage);
  if (result !== undefined) {
    await new Promise((resolve) => process.stdout.write(JSON.stringify(result, null, 2) + "\n", resolve));
  }
}

// Exiting disconnects this short-lived CDP client and leaves Chrome running.
main().then(() => process.exit(0), (error) => {
  process.stderr.write((error instanceof Error ? error.message : String(error)) + "\n", () => process.exit(1));
});
