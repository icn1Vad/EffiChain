const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");
const { spawn } = require("node:child_process");

const root = path.resolve(__dirname, "..");
const edgePath =
  "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\148.0.3967.54\\msedge.exe";
const profilePath = path.join(root, "edge-cdp-profile");
const screenshotPath = path.join(root, "effichain-cdp-screenshot.png");
const port = 9223;
const appUrl = process.env.EFFICHAIN_URL || "http://127.0.0.1:3000";

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function getJson(url) {
  return new Promise((resolve, reject) => {
    http
      .get(url, (response) => {
        let body = "";
        response.on("data", (chunk) => {
          body += chunk;
        });
        response.on("end", () => resolve(JSON.parse(body)));
      })
      .on("error", reject);
  });
}

async function waitForEndpoint() {
  for (let index = 0; index < 40; index += 1) {
    try {
      return await getJson(`http://127.0.0.1:${port}/json/version`);
    } catch {
      await wait(250);
    }
  }

  throw new Error("Edge DevTools endpoint did not start.");
}

function createCdpClient(socketUrl) {
  const ws = new WebSocket(socketUrl);
  let id = 0;
  const pending = new Map();

  ws.onmessage = (event) => {
    const message = JSON.parse(event.data);
    if (message.id && pending.has(message.id)) {
      pending.get(message.id)(message);
      pending.delete(message.id);
    }
  };

  const opened = new Promise((resolve, reject) => {
    ws.onopen = resolve;
    ws.onerror = reject;
  });

  async function send(method, params = {}, sessionId) {
    await opened;
    return new Promise((resolve) => {
      const requestId = ++id;
      pending.set(requestId, resolve);
      ws.send(JSON.stringify({ id: requestId, method, params, sessionId }));
    });
  }

  return { send, close: () => ws.close() };
}

async function main() {
  const edge = spawn(
    edgePath,
    [
      "--headless=new",
      "--disable-gpu",
      "--no-first-run",
      "--no-default-browser-check",
      `--remote-debugging-port=${port}`,
      `--user-data-dir=${profilePath}`,
      "about:blank",
    ],
    { stdio: "ignore", windowsHide: true },
  );

  try {
    const version = await waitForEndpoint();
    const cdp = createCdpClient(version.webSocketDebuggerUrl);
    const target = await cdp.send("Target.createTarget", {
      url: "about:blank",
    });
    const attached = await cdp.send("Target.attachToTarget", {
      targetId: target.result.targetId,
      flatten: true,
    });
    const sessionId = attached.result.sessionId;
    const call = (method, params = {}) => cdp.send(method, params, sessionId);

    await call("Runtime.enable");
    await call("Page.enable");
    await call("Page.navigate", {
      url: appUrl,
    });

    async function evaluate(expression) {
      const result = await call("Runtime.evaluate", {
        expression,
        awaitPromise: true,
        returnByValue: true,
      });

      if (result.result.exceptionDetails) {
        const details = result.result.exceptionDetails;
        const description =
          details.exception?.description || details.exception?.value || details.text;
        throw new Error(description);
      }

      return result.result.result.value;
    }

    async function waitForExpression(expression) {
      for (let index = 0; index < 40; index += 1) {
        if (await evaluate(expression)) return;
        await wait(250);
      }

      throw new Error(`Timed out waiting for: ${expression}`);
    }

    await waitForExpression(`
      document.readyState === "complete" && Boolean(document.querySelector("#goal-title"))
    `);

    const initial = await evaluate(`
      document.body.innerText.includes("EffiChain") &&
      document.body.innerText.includes("目标与监督概览")
    `);

    await evaluate(`
      document.querySelector('[data-view="create"]').click();
      document.querySelector("#goal-title").value = "Smoke 1 Day Reading";
      document.querySelector("#goal-days").value = "1";
      document.querySelector("#goal-days").dispatchEvent(new Event("input", { bubbles: true }));
      document.querySelector("#goal-task").value = "Read for 30 minutes and upload notes.";
      document.querySelector("#challenge-form").dispatchEvent(new Event("submit", {
        bubbles: true,
        cancelable: true
      }));
    `);
    await wait(300);

    const created = await evaluate(`
      document.body.innerText.includes("Smoke 1 Day Reading") &&
      fetch("/api/state")
        .then((response) => response.json())
        .then((payload) => payload.challenges.some((item) => item.title === "Smoke 1 Day Reading"))
    `);

    await evaluate(`
      document.querySelector('[data-view="checkin"]').click();
      const card = Array.from(document.querySelectorAll("#checkin-view .challenge-card"))
        .find((element) => element.innerText.includes("Smoke 1 Day Reading"));
      card.querySelector("textarea").value = "Read and wrote 3 notes.";
      card.querySelector("button.primary-button").click();
    `);
    await wait(300);

    const submitted = await evaluate(`
      fetch("/api/state")
        .then((response) => response.json())
        .then((payload) => JSON.stringify(payload).includes("Read and wrote 3 notes."))
    `);

    const screenshot = await call("Page.captureScreenshot", {
      format: "png",
      captureBeyondViewport: true,
    });
    fs.writeFileSync(screenshotPath, Buffer.from(screenshot.result.data, "base64"));

    await cdp.send("Browser.close");
    cdp.close();

    console.log(JSON.stringify({ initial, created, submitted, screenshotPath }, null, 2));
  } finally {
    if (!edge.killed) {
      edge.kill();
    }
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
