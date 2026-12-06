import assert from "node:assert/strict";
import { test } from "node:test";
import {
  assistantErrorMessage,
  assistantToolLabel,
  buildAssistantHistory,
  inputToIso,
  isAssistantRateLimit,
} from "./assistantChat.js";

test("history includes only completed user and assistant entries, capped at ten and 1000 chars", () => {
  const history = buildAssistantHistory([
    { role: "system", content: "ignore" },
    { role: "user", content: "failed request", error: true },
    ...Array.from({ length: 12 }, (_, index) => ({
      role: index % 2 ? "assistant" : "user",
      content: String(index).repeat(index === 11 ? 1100 : 10),
      toolsUsed: ["searchFaculty"],
    })),
  ]);

  assert.equal(history.length, 10);
  assert.equal(history.some(({ content }) => content === "failed request"), false);
  assert.equal(history.at(-1).content.length, 1000);
  assert.deepEqual(Object.keys(history[0]), ["role", "content"]);
});

test("assistant tool labels use friendly names and preserve unknown tool names", () => {
  assert.equal(assistantToolLabel("searchFaculty"), "Faculty search");
  assert.equal(assistantToolLabel("getUpcomingEvents"), "Events");
  assert.equal(assistantToolLabel("searchCollegeInfo"), "College info");
  assert.equal(assistantToolLabel("getAcademicCalendar"), "Academic calendar");
  assert.equal(assistantToolLabel("newTool"), "newTool");
});

test("assistant errors map API and network errors to clear inline copy", () => {
  assert.equal(assistantErrorMessage(new Error("AI assistant is not configured")), "The assistant isn't set up yet. Ask your admin to add the API key.");
  assert.equal(assistantErrorMessage(new Error("The assistant is busy. Please try again shortly.")), "The assistant is busy. Please try again shortly.");
  assert.equal(assistantErrorMessage(new Error("The assistant request timed out. Please try again.")), "The assistant request timed out. Please try again.");
  assert.equal(assistantErrorMessage(new TypeError("Failed to fetch")), "Couldn't reach the server.");
  assert.equal(assistantErrorMessage(new Error("Invalid or expired token")), null);
  assert.equal(isAssistantRateLimit(new Error("Too many assistant requests. Please try again shortly.")), true);
});

test("simulated datetime-local values use the Asia/Kolkata offset", () => {
  assert.equal(inputToIso("2026-08-31T09:30"), "2026-08-31T09:30:00+05:30");
  assert.equal(inputToIso(""), "");
});
