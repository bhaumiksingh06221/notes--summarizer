/**
 * CogniStudy AI - Study Planner & Pomodoro Focus Timer
 */

function plannerApiBase() {
  return window.COGNISTUDY_API_URL || "";
}

function plannerAuthHeaders() {
  try {
    const token = window.localStorage.getItem("cogni_session_token");
    return token ? { Authorization: `Bearer ${token}`, "Content-Type": "application/json" } : null;
  } catch {
    return null;
  }
}

async function fetchPlannerState() {
  const headers = plannerAuthHeaders();
  if (!headers) return null;
  try {
    const response = await fetch(`${plannerApiBase()}/api/planner`, { headers, credentials: "include" });
    if (!response.ok) return null;
    return await response.json();
  } catch (error) {
    console.warn("Unable to load planner data; showing local data.", error);
    return null;
  }
}

function syncPlannerRequest(path, options) {
  const headers = plannerAuthHeaders();
  if (!headers) return Promise.resolve(null);
  return fetch(`${plannerApiBase()}${path}`, {
    ...options,
    headers,
    credentials: "include",
  }).then((response) => {
    if (!response.ok) throw new Error(`Planner sync failed (${response.status}).`);
    return response;
  });
}

function reportPlannerSyncError(error) {
  console.warn("Unable to sync planner changes.", error);
  window.showToast("Planner changes were saved on this device but could not sync.", "error");
}

document.addEventListener("DOMContentLoaded", () => {
  initPomodoroTimer();
  initStudyTasks();
});

function initPomodoroTimer() {
  const displayEl = document.getElementById("pomodoro-display");
  const statusEl = document.getElementById("pomodoro-status");
  const startBtn = document.getElementById("btn-timer-start");
  const pauseBtn = document.getElementById("btn-timer-pause");
  const resetBtn = document.getElementById("btn-timer-reset");
  const sessionsEl = document.getElementById("pomodoro-sessions-count");
  const minutesEl = document.getElementById("pomodoro-minutes-count");
  const modeBtns = document.querySelectorAll("[data-timer-mode]");

  if (!displayEl || !startBtn) return;

  let currentMode = "focus";
  let totalSeconds = 25 * 60;
  let remainingSeconds = totalSeconds;
  let intervalId = null;

  const statsKey = "cognistudy_pomodoro_stats";
  let stats = { sessions: 0, minutes: 0 };
  try {
    const saved = JSON.parse(localStorage.getItem(statsKey) || "null");
    if (saved && typeof saved.sessions === "number") stats = saved;
  } catch {}

  const renderStats = () => {
    if (sessionsEl) sessionsEl.textContent = String(stats.sessions);
    if (minutesEl) minutesEl.textContent = `${stats.minutes}m`;
  };

  const renderTime = () => {
    const mins = Math.floor(remainingSeconds / 60);
    const secs = remainingSeconds % 60;
    displayEl.textContent = `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  };

  const stopTimer = () => {
    if (intervalId) {
      clearInterval(intervalId);
      intervalId = null;
    }
    startBtn.disabled = false;
    pauseBtn.disabled = true;
  };

  modeBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      stopTimer();
      currentMode = btn.getAttribute("data-timer-mode") || "focus";
      const mins = Number(btn.getAttribute("data-minutes")) || 25;
      totalSeconds = mins * 60;
      remainingSeconds = totalSeconds;
      modeBtns.forEach((b) => {
        const active = b === btn;
        b.classList.toggle("active", active);
        b.style.borderColor = active ? "var(--accent-cyan)" : "";
        b.style.color = active ? "var(--accent-cyan)" : "";
      });
      if (statusEl) {
        statusEl.textContent =
          currentMode === "focus"
            ? `Ready for a ${mins}-minute deep focus session`
            : `Ready for a ${mins}-minute break`;
      }
      renderTime();
    });
  });

  startBtn.addEventListener("click", () => {
    if (intervalId) return;
    startBtn.disabled = true;
    pauseBtn.disabled = false;
    if (statusEl) {
      statusEl.textContent = currentMode === "focus" ? "Focus session in progress..." : "Break timer running...";
    }
    intervalId = setInterval(() => {
      remainingSeconds -= 1;
      renderTime();
      if (remainingSeconds <= 0) {
        stopTimer();
        if (currentMode === "focus") {
          const completedMins = Math.round(totalSeconds / 60);
          stats.sessions += 1;
          stats.minutes += completedMins;
          localStorage.setItem(statsKey, JSON.stringify(stats));
          renderStats();
          syncPlannerRequest("/api/planner/pomodoro", {
            method: "POST",
            body: JSON.stringify({ minutes: completedMins }),
          }).catch(reportPlannerSyncError);
          window.showToast("Focus session complete! Great job!", "success");
        } else {
          window.showToast("Break finished! Ready to focus again.", "info");
        }
        remainingSeconds = totalSeconds;
        renderTime();
      }
    }, 1000);
  });

  pauseBtn.addEventListener("click", () => {
    stopTimer();
    if (statusEl) statusEl.textContent = "Timer paused";
  });

  resetBtn.addEventListener("click", () => {
    stopTimer();
    remainingSeconds = totalSeconds;
    renderTime();
    if (statusEl) statusEl.textContent = "Timer reset";
  });

  renderStats();
  renderTime();

  fetchPlannerState().then((remote) => {
    if (remote && remote.pomodoro) {
      stats = {
        sessions: Math.max(stats.sessions, Number(remote.pomodoro.sessions) || 0),
        minutes: Math.max(stats.minutes, Number(remote.pomodoro.minutes) || 0),
      };
      localStorage.setItem(statsKey, JSON.stringify(stats));
      renderStats();
    }
  });
}

function initStudyTasks() {
  const form = document.getElementById("planner-task-form");
  const input = document.getElementById("planner-task-input");
  const tagSelect = document.getElementById("planner-task-tag");
  const listEl = document.getElementById("planner-task-list");
  const progressEl = document.getElementById("planner-task-progress");
  if (!form || !listEl) return;

  const storageKey = "cognistudy_planner_tasks";
  let tasks = [];
  try {
    const parsed = JSON.parse(localStorage.getItem(storageKey) || "null");
    if (Array.isArray(parsed)) tasks = parsed;
  } catch {}

  if (tasks.length === 0) {
    tasks = [
      { id: "t1", title: "Summarize today's lecture notes", tag: "Notes", done: false },
      { id: "t2", title: "Review 10 active recall flashcards", tag: "Flashcards", done: false },
      { id: "t3", title: "Complete 1 self-test quiz", tag: "Quiz", done: false }
    ];
  }

  const saveTasks = () => localStorage.setItem(storageKey, JSON.stringify(tasks));

  const render = () => {
    const doneCount = tasks.filter((t) => t.done).length;
    if (progressEl) progressEl.textContent = `${doneCount} / ${tasks.length} done`;

    if (tasks.length === 0) {
      listEl.innerHTML = `<div style="text-align:center; padding:30px; color:var(--text-faint);">No study tasks yet. Add your first goal above!</div>`;
      return;
    }

    listEl.innerHTML = "";
    tasks.forEach((task) => {
      const row = document.createElement("div");
      row.style.cssText = "display:flex; align-items:center; justify-content:space-between; gap:10px; padding:12px 14px; border-radius:10px; background:rgba(255,255,255,0.03); border:1px solid var(--border-subtle);";

      const left = document.createElement("label");
      left.style.cssText = "display:flex; align-items:center; gap:10px; cursor:pointer; flex:1;";

      const checkbox = document.createElement("input");
      checkbox.type = "checkbox";
      checkbox.checked = Boolean(task.done);
      checkbox.style.accentColor = "var(--accent-cyan)";
      checkbox.addEventListener("change", () => {
        task.done = checkbox.checked;
        saveTasks();
        render();
        syncPlannerRequest(`/api/planner/tasks/${encodeURIComponent(task.id)}`, {
          method: "PATCH",
          body: JSON.stringify({ done: task.done }),
        }).catch(reportPlannerSyncError);
      });

      const titleSpan = document.createElement("span");
      titleSpan.textContent = task.title;
      titleSpan.style.cssText = task.done
        ? "text-decoration:line-through; color:var(--text-faint); font-size:0.92rem;"
        : "color:var(--text-main); font-weight:500; font-size:0.92rem;";

      const badge = document.createElement("span");
      badge.className = "badge badge-purple";
      badge.textContent = task.tag || "Notes";

      left.appendChild(checkbox);
      left.appendChild(titleSpan);

      const delBtn = document.createElement("button");
      delBtn.type = "button";
      delBtn.className = "btn btn-ghost btn-sm";
      delBtn.textContent = "✕";
      delBtn.style.color = "#fb7185";
      delBtn.addEventListener("click", () => {
        tasks = tasks.filter((t) => t.id !== task.id);
        saveTasks();
        render();
        syncPlannerRequest(`/api/planner/tasks/${encodeURIComponent(task.id)}`, {
          method: "DELETE",
        }).catch(reportPlannerSyncError);
      });

      row.appendChild(left);
      row.appendChild(badge);
      row.appendChild(delBtn);
      listEl.appendChild(row);
    });
  };

  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const title = input.value.trim();
    if (!title) return;
    const newTask = {
      id: `task_${Date.now()}`,
      title,
      tag: tagSelect?.value || "Notes",
      done: false
    };
    tasks.unshift(newTask);
    input.value = "";
    saveTasks();
    render();
    syncPlannerRequest("/api/planner/tasks", {
      method: "POST",
      body: JSON.stringify(newTask),
    }).catch(reportPlannerSyncError);
    window.showToast("Study task added!", "success");
  });

  render();

  fetchPlannerState().then((remote) => {
    if (remote && Array.isArray(remote.tasks)) {
      tasks = remote.tasks;
      saveTasks();
      render();
    }
  });
}
