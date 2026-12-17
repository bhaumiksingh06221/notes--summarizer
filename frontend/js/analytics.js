/**
 * CogniStudy AI - Study Analytics & Mastery Insights
 */

document.addEventListener("DOMContentLoaded", async () => {
  await window.store.ready;
  let remoteAnalytics = null;
  try {
    const token = window.localStorage.getItem("cogni_session_token");
    if (token) {
      const apiBase = window.COGNISTUDY_API_URL || "";
      const response = await fetch(`${apiBase}/api/analytics`, {
        headers: { Authorization: `Bearer ${token}` },
        credentials: "include",
      });
      if (response.ok) remoteAnalytics = await response.json();
    }
  } catch (error) {
    console.warn("Unable to load remote analytics; showing local data.", error);
  }
  renderAnalytics(remoteAnalytics);
});

function renderAnalytics(remoteAnalytics = null) {
  const stats = window.store.getStats();
  const items = window.store.getItems();
  const activities = remoteAnalytics?.recentActivities ?? (window.store.getActivities ? window.store.getActivities() : []);

  let focusMins = remoteAnalytics?.focusMinutes ?? 0;
  if (!focusMins) {
    try {
      const pomo = JSON.parse(localStorage.getItem("cognistudy_pomodoro_stats") || "null");
      if (pomo && typeof pomo.minutes === "number") focusMins = pomo.minutes;
    } catch {}
  }

  const masteryEl = document.getElementById("analytics-mastery");
  const totalEl = document.getElementById("analytics-total-items");
  const favEl = document.getElementById("analytics-favorites");
  const focusEl = document.getElementById("analytics-focus-mins");

  const masteryPct = remoteAnalytics?.masteryProgress ?? stats.studyProgress;
  const totalItems = remoteAnalytics?.totalItems ?? items.length;
  const favoritesCount = remoteAnalytics?.favoritesCount ?? items.filter((item) => item.isFavorite).length;

  if (masteryEl) masteryEl.textContent = `${masteryPct}%`;
  if (totalEl) totalEl.textContent = String(totalItems);
  if (favEl) favEl.textContent = String(favoritesCount);
  if (focusEl) focusEl.textContent = `${focusMins}m`;

  const breakdownEl = document.getElementById("analytics-breakdown");
  if (breakdownEl) {
    const total = Math.max(1, totalItems);
    const breakdown = remoteAnalytics?.breakdown;
    const rows = [
      { label: "AI Notes", count: breakdown?.notes ?? stats.notesCount, color: "var(--accent-cyan)", href: "notes.html" },
      { label: "Flashcard Decks", count: breakdown?.flashcards ?? stats.flashcardsCount, color: "var(--accent-purple)", href: "flashcards.html" },
      { label: "Practice Quizzes", count: breakdown?.quizzes ?? stats.quizzesCount, color: "var(--accent-emerald)", href: "quiz.html" },
      { label: "Mind Maps", count: breakdown?.mindmaps ?? stats.mindmapsCount, color: "#f59e0b", href: "mindmap.html" }
    ];

    breakdownEl.innerHTML = "";
    rows.forEach((row) => {
      const pct = Math.round((row.count / total) * 100);
      const wrap = document.createElement("div");
      wrap.innerHTML = `
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:6px;">
          <a href="${row.href}" style="color:var(--text-main); font-weight:600; font-size:0.92rem; text-decoration:none;">${row.label}</a>
          <span class="tabular-nums" style="color:var(--text-muted); font-size:0.85rem;">${row.count} (${pct}%)</span>
        </div>
        <div style="height:8px; background:rgba(255,255,255,0.06); border-radius:999px; overflow:hidden;">
          <div style="height:100%; width:${pct}%; background:${row.color}; border-radius:999px; transition:width 0.3s ease;"></div>
        </div>
      `;
      breakdownEl.appendChild(wrap);
    });
  }

  const activityEl = document.getElementById("analytics-activity-list");
  if (activityEl) {
    if (!activities || activities.length === 0) {
      activityEl.innerHTML = `<div style="padding:24px; text-align:center; color:var(--text-faint);">No recent activity yet. Generate notes, flashcards, or a quiz to see your progress!</div>`;
      return;
    }
    activityEl.innerHTML = "";
    activities.slice(0, 8).forEach((act) => {
      const row = document.createElement("div");
      row.style.cssText = "display:flex; align-items:center; justify-content:space-between; gap:12px; padding:12px 14px; border-radius:10px; background:rgba(255,255,255,0.03); border:1px solid var(--border-subtle);";
      row.innerHTML = `
        <div style="display:flex; align-items:center; gap:10px;">
          <span class="analytics-activity-icon" style="font-size:1.2rem;"></span>
          <div>
            <div style="color:var(--text-main); font-weight:600; font-size:0.9rem;"></div>
            <div style="color:var(--text-faint); font-size:0.78rem;"></div>
          </div>
        </div>
        <span class="badge badge-cyan"></span>
      `;
      row.querySelector(".analytics-activity-icon").textContent = act.icon || "📘";
      row.querySelector("div > div > div:nth-child(1)").textContent = act.title || "Study Session";
      row.querySelector("div > div > div:nth-child(2)").textContent = `${act.type || "Activity"} • ${act.date || "Recent"}`;
      row.querySelector(".badge").textContent = act.score || "Done";
      activityEl.appendChild(row);
    });
  }
}
