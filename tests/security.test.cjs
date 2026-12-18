const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const vm = require("node:vm");
const assert = require("node:assert/strict");
const { test } = require("node:test");
const read = (file) => readFileSync(join(__dirname, "..", file), "utf8");
const worker = (source, synced, local, stub = {}) => {
  const requests = [];
  function area(state) {
    return {
      async setAccessLevel({ accessLevel }) { assert.equal(accessLevel, "TRUSTED_CONTEXTS"); },
      async get(keys) {
        const result = {};
        for (const key of Array.isArray(keys) ? keys : [keys]) {
          if (Object.hasOwn(state, key)) result[key] = state[key];
        }
        return result;
      },
      async set(value) { Object.assign(state, value); },
      async remove(keys) { for (const key of [].concat(keys)) delete state[key]; },
    };
  }
  let receive;
  const noopEvent = { addListener() {} };
  const chrome = {
    runtime: { id: "ext", getURL: (p) => "chrome-extension://ext/" + p,
      onMessage: { addListener(fn) { receive = fn; } }, onInstalled: noopEvent, onStartup: noopEvent },
    storage: { local: area(local), sync: area(synced), onChanged: noopEvent },
    commands: { onCommand: noopEvent }, ...stub,
  };
  vm.runInNewContext(source, { chrome, URL, AbortSignal, console, importScripts() {},
    async fetch(url, init) {
      requests.push({ url, init });
      return { ok: true, json: async () => ({
        candidates: [{ content: { parts: [{ text: "Blue" }] } }],
        choices: [{ message: { content: '{"answers":["Blue"]}' } }],
      }) };
    },
  });
  const popup = { id: "ext", url: chrome.runtime.getURL("popup.html") };
  return { requests, popup, send(message, sender = popup) {
    return new Promise((resolve) => { if (!receive(message, sender, resolve)) resolve(undefined); });
  } };
};

const source = read("provider.js") + "\n" + read("background.js");
const tabUrl = "https://www.netacad.com/example";
const content = { id: "ext", url: tabUrl, tab: { id: 1, url: tabUrl }, frameId: 0 };
test("copies a legacy credential locally before removing it and returns only readiness", async () => {
  const synced = { geminiApiKey: "example_key", geminiModel: "gemini-test" };
  const local = {};
  const app = worker(source, synced, local);
  const status = await app.send({ action: "providerStatus" }, content);
  assert.equal(status.configured, true);
  assert.deepEqual(Object.keys(status), ["configured"]);
  assert.equal(local.geminiApiKey, "example_key");
  assert.equal(synced.geminiApiKey, undefined);
});
test("keeps the current key, sends only to the configured Gemini service, and blocks redirects", async () => {
  const synced = { geminiApiKey: "old_key", geminiModel: "gemini-test" };
  const local = { geminiApiKey: "current_key" };
  const app = worker(source, synced, local);
  assert.equal((await app.send({ action: "providerQuestion", question: "Which color?", answers: ["Blue"] }, content)).answer, "Blue");
  assert.equal(app.requests.length, 1);
  const [{ url, init }] = app.requests;
  assert.equal(url, "https://generativelanguage.googleapis.com/v1beta/models/gemini-test:generateContent");
  assert.equal(init.headers["x-goog-api-key"], "current_key");
  assert.equal(init.redirect, "error");
  assert.equal(init.credentials, "omit");
  assert.equal(synced.geminiApiKey, undefined);
});
test("a non-NetAcad sender does not make a provider request", async () => {
  const app = worker(source, {}, { geminiApiKey: "example_key" });
  const result = await app.send({ action: "providerQuestion", question: "Which color?", answers: ["Blue"] }, {
    ...content, url: "https://example.com/",
  });
  assert.match(result.error, /not allowed/);
  assert.equal(app.requests.length, 0);
});
