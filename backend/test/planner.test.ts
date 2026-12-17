import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { authHeaders, json, signup, startTestServer } from "./helpers.js";

let baseUrl: string;
let close: () => Promise<void>;

before(async () => {
  ({ baseUrl, close } = await startTestServer());
});

after(async () => close());

test("planner tasks and focus stats are authenticated and private to each student", async () => {
  const first = await signup(baseUrl, "Riya Sharma", "riya-planner@college.edu");
  const second = await signup(baseUrl, "Aman Patel", "aman-planner@college.edu");

  assert.equal((await json(baseUrl, "/api/planner")).status, 401);
  const initial = await json(baseUrl, "/api/planner", { headers: authHeaders(first.data.token) });
  assert.deepEqual(initial.data, { tasks: [], pomodoro: { sessions: 0, minutes: 0 } });

  const invalidTask = await json(baseUrl, "/api/planner/tasks", {
    method: "POST",
    headers: authHeaders(first.data.token, true),
    body: JSON.stringify({ id: "bad id", title: "   " }),
  });
  assert.equal(invalidTask.status, 400);

  const created = await json(baseUrl, "/api/planner/tasks", {
    method: "POST",
    headers: authHeaders(first.data.token, true),
    body: JSON.stringify({ id: "task-1", title: "  Review notes  ", tag: "Notes" }),
  });
  assert.equal(created.status, 201);
  assert.equal(created.data.task.title, "Review notes");
  assert.equal(created.data.task.done, false);

  const updated = await json(baseUrl, "/api/planner/tasks/task-1", {
    method: "PATCH",
    headers: authHeaders(first.data.token, true),
    body: JSON.stringify({ done: true }),
  });
  assert.equal(updated.status, 200);
  assert.equal(updated.data.task.done, true);

  const note = await json(baseUrl, "/api/items", {
    method: "POST",
    headers: authHeaders(first.data.token, true),
    body: JSON.stringify({
      id: "note-1",
      type: "note",
      title: "Study notes",
      category: "Biology",
      date: "Today",
      progress: 80,
      isFavorite: true,
      content: "Study concepts and review the key terms.",
    }),
  });
  assert.equal(note.status, 201);

  assert.equal((await json(baseUrl, "/api/planner/tasks/task-1", {
    method: "PATCH",
    headers: authHeaders(second.data.token, true),
    body: JSON.stringify({ done: false }),
  })).status, 404);
  assert.equal((await json(baseUrl, "/api/planner/tasks/task-1", {
    method: "DELETE",
    headers: authHeaders(second.data.token),
  })).status, 404);

  const invalidPomodoro = await json(baseUrl, "/api/planner/pomodoro", {
    method: "POST",
    headers: authHeaders(first.data.token, true),
    body: JSON.stringify({ minutes: 181 }),
  });
  assert.equal(invalidPomodoro.status, 400);

  const focus = await json(baseUrl, "/api/planner/pomodoro", {
    method: "POST",
    headers: authHeaders(first.data.token, true),
    body: JSON.stringify({ minutes: 25 }),
  });
  assert.equal(focus.data.pomodoro.sessions, 1);
  assert.equal(focus.data.pomodoro.minutes, 25);

  const analytics = await json(baseUrl, "/api/analytics", { headers: authHeaders(first.data.token) });
  assert.equal(analytics.status, 200);
  assert.equal(analytics.data.totalItems, 1);
  assert.equal(analytics.data.masteryProgress, 80);
  assert.equal(analytics.data.favoritesCount, 1);
  assert.equal(analytics.data.breakdown.notes, 1);
  assert.equal(analytics.data.plannerStats.totalTasks, 1);
  assert.equal(analytics.data.plannerStats.completedTasks, 1);
  assert.equal(analytics.data.focusSessions, 1);

  const otherStudentState = await json(baseUrl, "/api/planner", { headers: authHeaders(second.data.token) });
  assert.deepEqual(otherStudentState.data, { tasks: [], pomodoro: { sessions: 0, minutes: 0 } });

  assert.equal((await json(baseUrl, "/api/planner/tasks/task-1", {
    method: "DELETE",
    headers: authHeaders(first.data.token),
  })).status, 204);
  assert.equal((await json(baseUrl, "/api/planner/tasks/task-1", {
    method: "DELETE",
    headers: authHeaders(first.data.token),
  })).status, 404);
});
