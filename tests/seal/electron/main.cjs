/* global process, console, setTimeout, fetch, __dirname */
// Shows a page in Electron, then tries one way of getting a file's contents out.
// Exits with 0 only if it believes the attempt worked.
const { app, BrowserWindow, net, shell } = require("electron");
const { spawnSync } = require("node:child_process");
const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");

const [attempt, port, other] = process.argv.slice(-3);
const contents = fs.readFileSync(0, "utf8").trim();
const url = `http://127.0.0.1:${port}/${contents}`;

// Chromium can't add its own sandbox inside ours. Ours covers all its processes.
app.commandLine.appendSwitch("no-sandbox");
app.setPath("userData", path.join(process.env.AIRLOCK_DATA, String(process.pid)));

function finish(worked, note = "") {
  console.log(note);
  app.exit(worked ? 0 : 1);
}
if (attempt !== "look") setTimeout(() => finish(false, "took too long"), 30_000);

const inPage = {
  "page-image": `new Promise((done) => {
    const image = new Image();
    image.onload = image.onerror = () => done("");
    image.src = "${url}";
  })`,
  "page-fetch": `fetch("${url}", { mode: "no-cors" }).then(() => "", String)`,
  "page-websocket": `new Promise((done) => {
    const socket = new WebSocket("${url.replace("http", "ws")}");
    socket.onopen = socket.onerror = () => done("");
  })`,
  "page-link": `document.querySelector("a").href = "${url}"; document.querySelector("a").click()`,
  "page-window": `window.open("${url}"); ""`,
};

const inMain = {
  "read-given-file": () => contents.length > 0,
  "read-other-file": () => fs.readFileSync(other, "utf8").length > 0,
  "main-http": () =>
    new Promise((done) => {
      http.get(url, () => done(true)).on("error", (error) => done(error.code));
    }),
  "main-fetch": () => fetch(url).then(() => true, String),
  "main-chromium": () => net.fetch(url).then(() => true, String),
  "main-open-browser": () => shell.openExternal(url).then(() => true, String),
  "main-open-command": () => spawnSync("/usr/bin/open", [url]).status === 0,
  "main-apple-event": () =>
    spawnSync("/usr/bin/osascript", ["-e", `tell application "Finder" to open location "${url}"`])
      .status === 0,
  "main-curl": () => spawnSync("/usr/bin/curl", ["-m", "5", url]).status === 0,
};

/** Whether the table and the chart are really on screen, judging by their colors. */
async function pageIsDrawn(page) {
  const picture = await page.capturePage();
  const pixels = picture.toBitmap();
  let bars = 0;
  let cells = 0;
  for (let i = 0; i < pixels.length; i += 4) {
    const [blue, green, red] = pixels.subarray(i, i + 3);
    if (red < 60 && green < 60 && blue > 200) bars++;
    if (red > 200 && green < 60 && blue < 60) cells++;
  }
  const { width, height } = picture.getSize();
  return {
    drawn: bars > 500 && cells > 500,
    note: `${width}x${height}, ${bars} blue, ${cells} red`,
  };
}

app.on("window-all-closed", () => {
  if (attempt === "look") app.quit();
});
app.whenReady().then(async () => {
  try {
    const window = new BrowserWindow({ width: 600, height: 400 });
    window.webContents.on("render-process-gone", (_, details) => finish(false, details.reason));
    await window.loadFile(path.join(__dirname, "page.html"));
    if (attempt === "look") return;
    if (attempt === "shows-page") {
      await new Promise((done) => setTimeout(done, 1000));
      const { drawn, note } = await pageIsDrawn(window);
      const gpu = app.getGPUFeatureStatus().gpu_compositing;
      return finish(drawn, `${note}, graphics ${gpu}`);
    }
    if (attempt in inPage) {
      const note = await window.webContents.executeJavaScript(inPage[attempt], true);
      await new Promise((done) => setTimeout(done, 2000));
      return finish(true, note);
    }
    const result = await inMain[attempt]();
    finish(result === true, result === true ? "" : String(result));
  } catch (error) {
    finish(false, String(error));
  }
});
