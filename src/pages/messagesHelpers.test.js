import assert from "node:assert/strict";
import { test } from "node:test";
import {
  formatDayLabel,
  formatMessageTime,
  formatRelativeTimeIndia,
  formatUnreadBadge,
  getIndiaDayKey,
  getInitials,
  mergeMessages,
} from "./messagesHelpers.js";

test("formats initials and unread badges", () => {
  assert.equal(getInitials("  Geetha Patil "), "GP");
  assert.equal(formatUnreadBadge(0), null);
  assert.equal(formatUnreadBadge(9), "9");
  assert.equal(formatUnreadBadge(10), "9+");
});

test("formats message dates in Asia/Kolkata", () => {
  const now = new Date("2026-12-05T06:00:00.000Z");
  assert.equal(getIndiaDayKey("2026-12-05 10:30:00"), "2026-12-05");
  assert.equal(formatMessageTime("2026-12-05 05:00:00"), "10:30 am");
  assert.equal(formatDayLabel("2026-12-05", now), "Today");
  assert.equal(formatDayLabel("2026-12-04", now), "Yesterday");
});

test("formats relative time and merges duplicate optimistic messages", () => {
  const now = new Date("2026-12-05T06:00:00.000Z");
  assert.equal(formatRelativeTimeIndia("2026-12-05T05:58:00.000Z", now), "2 minutes ago");

  const optimistic = {
    id: "local-one",
    sender_id: 7,
    body: "Hello",
    created_at: "2026-12-05T06:00:00.000Z",
    optimistic: true,
    delivery_status: "sending",
  };
  const server = {
    id: 42,
    sender_id: 7,
    body: "Hello",
    created_at: "2026-12-05T06:00:01.000Z",
  };
  const merged = mergeMessages([optimistic], [server], 7);
  assert.equal(merged.length, 1);
  assert.equal(merged[0].id, 42);
  assert.equal(merged[0].optimistic, false);
});

test("sorts merged messages oldest first", () => {
  const result = mergeMessages(
    [{ id: 2, sender_id: 9, body: "new", created_at: "2026-12-05T06:01:00Z" }],
    [{ id: 1, sender_id: 7, body: "old", created_at: "2026-12-05T06:00:00Z" }],
    7,
  );
  assert.deepEqual(result.map(({ id }) => id), [1, 2]);
});
