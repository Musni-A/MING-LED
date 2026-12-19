import assert from "node:assert/strict";
import { test } from "node:test";
import { apiBaseURL } from "../src/api/apiBase.js";

const server = "https://ming-led-server.onrender.com/api";

test("Render's static website uses the backend even when built with a relative URL", () => {
  for (const configured of [server, server + "/", "/api", undefined, "http://localhost:5000"]) {
    assert.equal(apiBaseURL("ming-led.onrender.com", configured), server);
  }
});

test("the deployed Vercel and Netlify sites keep requests on their API proxy", () => {
  for (const host of ["ming-led.vercel.app", "ming-led.netlify.app"]) {
    for (const configured of [server, "http://localhost:5000", "http://localhost:5000/api/", "/api", undefined]) {
      assert.equal(apiBaseURL(host, configured), "/api");
    }
  }
});

test("Android and Wi-Fi development use their own origin, and custom API settings still work", () => {
  assert.equal(apiBaseURL("ming-led-server.onrender.com", server, true), "/api");
  assert.equal(apiBaseURL("192.168.1.3", "http://127.0.0.1:5000/api"), "/api");
  assert.equal(apiBaseURL("localhost", "http://localhost:5000"), "/api");
  assert.equal(apiBaseURL("localhost", "https://test.example/api/"), "https://test.example/api");
});
