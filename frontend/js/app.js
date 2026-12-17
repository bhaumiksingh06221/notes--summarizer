/**
 * CogniStudy AI - Core Application Logic
 * Initializes global navbar, dropdowns, notifications, modal system, toasts, and mobile drawer.
 */

// Global safe Assistant openers
window.openAiAssistant = function(prefillPrompt) {
  let panel = document.getElementById("ai-assistant-panel");
  if (!panel) {
    initAiAssistantWidget();
    panel = document.getElementById("ai-assistant-panel");
  }
  const backdrop = document.getElementById("ai-assistant-backdrop");
  if (panel) {
    panel.classList.add("active");
    if (backdrop) backdrop.classList.add("active");
    if (window.innerWidth <= 640) {
      document.body.classList.add("ai-sheet-open");
    }
    if (typeof window.refreshAiContextBanner === "function") {
      window.refreshAiContextBanner();
    }
    const input = document.getElementById("ai-user-input");
    if (input) {
      if (typeof prefillPrompt === "string" && prefillPrompt.trim()) {
        input.value = prefillPrompt;
      }
      setTimeout(() => input.focus(), 60);
    }
  }
};

window.closeAiAssistant = function() {
  const panel = document.getElementById("ai-assistant-panel");
  const backdrop = document.getElementById("ai-assistant-backdrop");
  if (panel) panel.classList.remove("active");
  if (backdrop) backdrop.classList.remove("active");
  document.body.classList.remove("ai-sheet-open");
};

window.toggleAiAssistant = function() {
  const panel = document.getElementById("ai-assistant-panel");
  if (panel && panel.classList.contains("active")) {
    window.closeAiAssistant();
  } else {
    window.openAiAssistant();
  }
};

function bootApp() {
  initAppModeUI();
  initNavbar();
  initDropdowns();
  initModals();
  initSidebar();
  initOfflineState();
  initPwaApp();
  initMobileBottomNav();
  syncUserProfileUI();
  initAiAssistantWidget();
  initCommandPalette();
  if (window.location.hash === "#assistant") {
    setTimeout(() => window.openAiAssistant(), 250);
  }
  if (window.store && window.store.ready) {
    window.store.ready.then(() => {
      syncUserProfileUI();
      renderNotifications();
    });
  }
}

function initCommandPalette() {
  if (document.getElementById("obsidian-cmdk-overlay")) return;

  const commands = [
    { label: "Dashboard", hint: "Overview", href: "dashboard.html" },
    { label: "AI Notes Summarizer", hint: "Summarize", href: "notes.html" },
    { label: "Active Recall Flashcards", hint: "Study", href: "flashcards.html" },
    { label: "Comprehensive Quiz", hint: "Test", href: "quiz.html" },
    { label: "AI Mind Map", hint: "Visualize", href: "mindmap.html" },
    { label: "Study Planner & Timer", hint: "Focus", href: "planner.html" },
    { label: "Study Analytics", hint: "Insights", href: "analytics.html" },
    { label: "Full Study Library", hint: "Vault", href: "library.html" },
    { label: "Student Profile & Settings", hint: "Account", href: "profile.html" },
    { label: "Help & Documentation", hint: "FAQ", href: "help.html" },
    { label: "Open AI Study Assistant", hint: "Tutor", action: () => window.openAiAssistant && window.openAiAssistant() },
  ];

  const navActions = document.querySelector(".app-navbar .nav-actions");
  if (navActions && !navActions.querySelector(".cmdk-trigger-btn")) {
    const trigger = document.createElement("button");
    trigger.type = "button";
    trigger.className = "cmdk-trigger-btn nav-hide-xs";
    trigger.setAttribute("aria-label", "Open quick command palette");
    trigger.innerHTML = `<span>Search</span><kbd class="cmdk-kbd">⌘K</kbd>`;
    trigger.addEventListener("click", () => openPalette());
    navActions.prepend(trigger);
  }

  const overlay = document.createElement("div");
  overlay.id = "obsidian-cmdk-overlay";
  overlay.className = "cmdk-overlay";
  overlay.innerHTML = `
    <div class="cmdk-modal" role="dialog" aria-modal="true" aria-label="Quick navigation">
      <div class="cmdk-input-wrap">
        <span style="color: var(--text-faint);">⌘</span>
        <input id="obsidian-cmdk-input" class="cmdk-input" type="text" placeholder="Jump to notes, flashcards, quiz, mind map..." autocomplete="off" />
        <kbd class="cmdk-kbd">ESC</kbd>
      </div>
      <div id="obsidian-cmdk-list" class="cmdk-list"></div>
    </div>
  `;
  document.body.appendChild(overlay);

  const input = document.getElementById("obsidian-cmdk-input");
  const list = document.getElementById("obsidian-cmdk-list");

  function renderList(filter = "") {
    const q = filter.trim().toLowerCase();
    const matched = commands.filter((c) => c.label.toLowerCase().includes(q) || c.hint.toLowerCase().includes(q));
    list.innerHTML = "";
    if (!matched.length) {
      list.innerHTML = `<div style="padding:16px;text-align:center;color:var(--text-faint);font-size:0.85rem;">No matching commands</div>`;
      return;
    }
    matched.forEach((cmd, idx) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = idx === 0 ? "cmdk-item active" : "cmdk-item";
      btn.innerHTML = `<span>${cmd.label}</span><span class="cmdk-item-hint">${cmd.hint}</span>`;
      btn.addEventListener("click", () => {
        closePalette();
        if (cmd.action) cmd.action();
        else if (cmd.href) window.location.href = cmd.href;
      });
      list.appendChild(btn);
    });
  }

  function openPalette() {
    renderList("");
    overlay.classList.add("open");
    input.value = "";
    setTimeout(() => input.focus(), 20);
  }

  function closePalette() {
    overlay.classList.remove("open");
  }

  input.addEventListener("input", () => renderList(input.value));
  input.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      const first = list.querySelector(".cmdk-item");
      if (first) first.click();
    } else if (e.key === "Escape") {
      closePalette();
    }
  });
  overlay.addEventListener("click", (e) => {
    if (e.target === overlay) closePalette();
  });
  document.addEventListener("keydown", (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
      e.preventDefault();
      if (overlay.classList.contains("open")) closePalette();
      else openPalette();
    } else if (e.key === "Escape" && overlay.classList.contains("open")) {
      closePalette();
    }
  });
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", bootApp);
} else {
  bootApp();
}

// Safe Link Opener without window.open
// Universal Clipboard Copy with Fallback
window.copyToClipboard = function(text, successMsg = "Copied to clipboard!") {
  if (!text) return;
  if (navigator.clipboard && window.isSecureContext) {
    navigator.clipboard.writeText(text)
      .then(() => window.showToast(successMsg, "success"))
      .catch(() => fallbackCopy(text, successMsg));
  } else {
    fallbackCopy(text, successMsg);
  }

  function fallbackCopy(str, msg) {
    try {
      const el = document.createElement("textarea");
      el.value = str;
      el.style.position = "fixed";
      el.style.left = "-9999px";
      el.style.top = "0";
      document.body.appendChild(el);
      el.select();
      const ok = document.execCommand("copy");
      document.body.removeChild(el);
      if (ok) {
        window.showToast(msg, "success");
      } else {
        window.showToast("Could not copy text automatically. Please select and copy.", "error");
      }
    } catch (_e) {
      window.showToast("Clipboard copy failed.", "error");
    }
  }
};

window.openSafeExternalLink = function(url) {
  const link = document.createElement("a");
  link.href = url;
  link.target = "_blank";
  link.rel = "noopener noreferrer";
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
};

// Toast Notification Manager
window.showToast = function(message, type = "info") {
  let container = document.getElementById("toast-container");
  if (!container) {
    container = document.createElement("div");
    container.id = "toast-container";
    container.className = "toast-container";
    document.body.appendChild(container);
  }

  const toast = document.createElement("div");
  toast.className = `toast toast-${type}`;
  
  let icon = "✦";
  if (type === "success") icon = "✓";
  if (type === "error") icon = "✕";

  const iconEl = document.createElement("span");
  iconEl.style.fontWeight = "700";
  iconEl.style.fontSize = "1.1rem";
  iconEl.textContent = icon;
  const messageEl = document.createElement("div");
  messageEl.style.flex = "1";
  messageEl.textContent = message;
  toast.append(iconEl, messageEl);

  container.appendChild(toast);

  setTimeout(() => {
    toast.style.animation = "toastOut 0.3s cubic-bezier(0.16, 1, 0.3, 1) forwards";
    setTimeout(() => {
      if (toast.parentNode) {
        toast.parentNode.removeChild(toast);
      }
    }, 300);
  }, 3200);
};

// Modal Manager
window.openModal = function(modalId) {
  const modal = document.getElementById(modalId);
  if (modal) {
    modal.classList.add("active");
    document.body.style.overflow = "hidden";
  }
};

window.closeModal = function(modalId) {
  const modal = document.getElementById(modalId);
  if (modal) {
    modal.classList.remove("active");
    document.body.style.overflow = "";
  }
};

function initModals() {
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      document.querySelectorAll(".modal-overlay.active").forEach((m) => {
        m.classList.remove("active");
      });
      document.body.style.overflow = "";
    }
  });

  document.addEventListener("click", (e) => {
    if (e.target.classList.contains("modal-overlay")) {
      e.target.classList.remove("active");
      document.body.style.overflow = "";
    }
  });
}

function initNavbar() {
  ensureHeaderAssistantTrigger();

  const notifBtn = document.getElementById("btn-notification");
  const notifPanel = document.getElementById("panel-notification");
  if (notifBtn && notifPanel) {
    notifBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      closeAllDropdowns(notifPanel);
      notifPanel.classList.toggle("show");
      renderNotifications();
    });
  }

  const createBtn = document.getElementById("btn-create-nav");
  const createDropdown = document.getElementById("dropdown-create-menu");
  if (createBtn && createDropdown) {
    createBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      closeAllDropdowns(createDropdown);
      createDropdown.classList.toggle("show");
    });
  }

  const avatarBtn = document.getElementById("btn-avatar-nav");
  const profileDropdown = document.getElementById("dropdown-profile-menu");
  if (avatarBtn && profileDropdown) {
    avatarBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      closeAllDropdowns(profileDropdown);
      profileDropdown.classList.toggle("show");
    });
  }

  const markReadBtn = document.getElementById("btn-mark-all-read");
  if (markReadBtn) {
    markReadBtn.addEventListener("click", async () => {
      try {
        await window.store.markNotificationsRead();
        renderNotifications();
        showToast("All notifications marked as read", "info");
      } catch (error) {
        showToast(error.message || "Unable to update notifications.", "error");
      }
    });
  }

  const logoutBtn = document.getElementById("btn-logout");
  if (logoutBtn) {
    logoutBtn.addEventListener("click", (e) => {
      e.preventDefault();
      window.store.logout().finally(() => {
        showToast("Signed out.", "info");
        setTimeout(() => {
          window.location.href = "login.html";
        }, 400);
      });
    });
  }
}

function renderNotifications() {
  const list = document.getElementById("notification-list");
  if (!list) return;

  const notifs = window.store.getNotifications();
  const unreadCount = notifs.filter(notification => !notification.read).length;
  const badge = document.querySelector(".nav-badge");
  if (badge) {
    badge.textContent = unreadCount ? String(unreadCount) : "";
    badge.style.display = unreadCount ? "" : "none";
  }
  if (notifs.length === 0) {
    list.innerHTML = `<div style="text-align: center; color: var(--text-faint); padding: 18px;">No new notifications</div>`;
    return;
  }

  list.replaceChildren(...notifs.map(n => {
    const card = document.createElement("div");
    card.style.cssText = `padding: 10px 12px; border-radius: var(--radius-sm); margin-bottom: 6px; background: ${n.read ? "transparent" : "rgba(99, 102, 241, 0.08)"}; border-left: 3px solid ${n.read ? "transparent" : "var(--accent-cyan)"};`;
    const heading = document.createElement("div");
    heading.style.cssText = "display:flex; justify-content:space-between; font-size:.85rem; font-weight:600; color:#fff;";
    const title = document.createElement("span");
    title.textContent = n.title;
    const time = document.createElement("span");
    time.style.cssText = "font-size:.72rem; color:var(--text-faint);";
    time.textContent = n.time;
    const message = document.createElement("div");
    message.style.cssText = "font-size:.8rem; color:var(--text-muted); margin-top:3px;";
    message.textContent = n.message;
    heading.append(title, time);
    card.append(heading, message);
    return card;
  }));
}

function initDropdowns() {
  document.addEventListener("click", (e) => {
    if (!e.target.closest(".nav-dropdown") && !e.target.closest(".three-dot-wrapper")) {
      closeAllDropdowns();
    }
  });

  document.querySelectorAll("[data-dropdown-toggle]").forEach(btn => {
    btn.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      const targetId = btn.getAttribute("data-dropdown-toggle");
      const targetMenu = document.getElementById(targetId);
      if (targetMenu) {
        const isShown = targetMenu.classList.contains("show");
        closeAllDropdowns();
        if (!isShown) targetMenu.classList.add("show");
      }
    });
  });
}

function closeAllDropdowns(exceptElement = null) {
  document.querySelectorAll(".dropdown-menu, .three-dot-menu").forEach(el => {
    if (el !== exceptElement) {
      el.classList.remove("show");
    }
  });
}

function ensureHeaderAssistantTrigger() {
  const nav = document.querySelector(".app-navbar");
  if (!nav || nav.classList.contains("auth-navbar")) return;

  const actions = nav.querySelector(".nav-actions");
  const hasDesktopNavAssistant = Boolean(nav.querySelector(".nav-links .nav-link-assistant"));
  if (!hasDesktopNavAssistant) {
    nav.classList.add("has-header-assistant-always");
  }

  if (actions && !actions.querySelector("[data-open-assistant]")) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "btn btn-sm btn-assistant-header";
    btn.setAttribute("data-open-assistant", "true");
    btn.setAttribute("aria-label", "Open AI Assistant");
    btn.setAttribute("title", "Open AI Assistant");
    btn.innerHTML = `<span class="ai-header-sparkle" aria-hidden="true">✦</span><span class="ai-header-label-full">AI Assistant</span><span class="ai-header-label-short">AI</span>`;
    actions.insertBefore(btn, actions.firstChild);
  }
}

function initSidebar() {
  const toggleBtn = document.getElementById("mobile-sidebar-toggle");
  const sidebar = document.getElementById("app-sidebar");
  if (!sidebar) return;

  const currentPage = window.location.pathname.split("/").pop() || "";
  const filterParam = new URLSearchParams(window.location.search).get("filter");
  if (currentPage === "library.html" && filterParam === "favorites") {
    const favoritesLink = sidebar.querySelector('a.sidebar-item[href="library.html?filter=favorites"]');
    if (favoritesLink) {
      sidebar.querySelectorAll(".sidebar-item.active").forEach((el) => el.classList.remove("active"));
      favoritesLink.classList.add("active");
    }
  }

  sidebar.querySelectorAll(".sidebar-item").forEach((item) => {
    const textParts = [];
    item.childNodes.forEach((node) => {
      if (node.nodeType === Node.TEXT_NODE && node.textContent.trim()) {
        textParts.push(node.textContent.trim());
        const labelSpan = document.createElement("span");
        labelSpan.className = "sidebar-label";
        labelSpan.textContent = node.textContent.trim();
        item.replaceChild(labelSpan, node);
      } else if (node.nodeType === Node.ELEMENT_NODE && node.classList.contains("sidebar-label")) {
        textParts.push(node.textContent.trim());
      }
    });
    const iconSpan = item.querySelector("span:first-child");
    if (iconSpan && !iconSpan.classList.contains("sidebar-label")) {
      iconSpan.classList.add("sidebar-icon");
    }
    const labelText = textParts.join(" ").trim();
    if (labelText && !item.getAttribute("title")) {
      item.setAttribute("title", labelText);
      item.setAttribute("aria-label", labelText);
    }
  });

  let backdrop = document.getElementById("sidebar-backdrop");
  if (!backdrop) {
    backdrop = document.createElement("div");
    backdrop.id = "sidebar-backdrop";
    backdrop.className = "sidebar-backdrop";
    sidebar.parentNode?.insertBefore(backdrop, sidebar.nextSibling);
  }

  function closeMobileSidebar() {
    sidebar.classList.remove("mobile-open");
    backdrop.classList.remove("active");
    if (toggleBtn) toggleBtn.setAttribute("aria-expanded", "false");
  }

  if (toggleBtn) {
    toggleBtn.setAttribute("aria-expanded", "false");
    toggleBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      const willOpen = !sidebar.classList.contains("mobile-open");
      sidebar.classList.toggle("mobile-open", willOpen);
      backdrop.classList.toggle("active", willOpen);
      toggleBtn.setAttribute("aria-expanded", String(willOpen));
    });
  }

  backdrop.addEventListener("click", closeMobileSidebar);

  sidebar.querySelectorAll(".sidebar-item").forEach((item) => {
    item.addEventListener("click", () => {
      if (window.innerWidth <= 768) {
        closeMobileSidebar();
      }
    });
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && sidebar.classList.contains("mobile-open")) {
      closeMobileSidebar();
    }
  });
}

function initOfflineState() {
  let banner = document.querySelector(".offline-banner");
  if (!banner) {
    banner = document.createElement("div");
    banner.className = "offline-banner";
    banner.textContent = "You are currently offline. Local study cache is active; server sync is paused.";
    banner.hidden = navigator.onLine;
    const nav = document.querySelector(".app-navbar");
    if (nav && nav.parentNode) {
      nav.parentNode.insertBefore(banner, nav.nextSibling);
    }
  }
  if (!navigator.onLine) {
    banner.hidden = false;
    banner.classList.add("active");
    if (window.store && typeof window.store.updateOfflineBannerText === "function") {
      window.store.updateOfflineBannerText(banner);
    }
  } else if (window.store && typeof window.store.getPendingSyncCount === "function" && window.store.getPendingSyncCount() > 0) {
    window.store.flushSyncQueue();
  }
}

function syncUserProfileUI() {
  const user = window.store.getUser();
  document.querySelectorAll(".user-name-display").forEach(el => el.textContent = user.name || "Student");
  document.querySelectorAll(".user-email-display").forEach(el => el.textContent = user.email || "");
  document.querySelectorAll(".user-college-display").forEach(el => el.textContent = user.college || "");
  document.querySelectorAll(".user-course-display").forEach(el => el.textContent = user.course || "");
  document.querySelectorAll(".user-avatar-display").forEach(el => el.textContent = user.avatar || "ST");
}

function initAiAssistantWidget() {
  if (document.getElementById("ai-assistant-root")) return;

  const root = document.createElement("div");
  root.id = "ai-assistant-root";
  root.innerHTML = `
    <div class="ai-assistant-backdrop" id="ai-assistant-backdrop" aria-hidden="true"></div>

    <div class="ai-assistant-panel" id="ai-assistant-panel" role="dialog" aria-modal="true" aria-labelledby="ai-panel-title">
      <div class="ai-panel-header">
        <div class="ai-panel-title-wrap">
          <div class="ai-panel-avatar">✦</div>
          <div>
            <div style="font-weight: 700; color: #fff; font-size: 0.95rem;" id="ai-panel-title">CogniStudy AI Tutor</div>
            <div style="font-size: 0.72rem; color: #34d399;">Gemini Study Assistant</div>
          </div>
        </div>
        <div class="ai-panel-header-actions">
          <button type="button" class="ai-icon-btn" id="ai-btn-clear" title="Clear chat history" aria-label="Clear chat history">🧹</button>
          <button type="button" class="ai-icon-btn" id="ai-btn-close" title="Close assistant" aria-label="Close assistant">✕</button>
        </div>
      </div>

      <div class="ai-panel-context-bar" id="ai-context-banner" style="display: none;">
        <span>📝 Connected to current study notes</span>
        <button type="button" class="ai-msg-action-btn" id="ai-btn-summarize-context" style="color: var(--accent-cyan);">⚡ Summarize Now</button>
      </div>

      <div class="ai-panel-quickchips">
        <button type="button" class="ai-chip" data-ai-prompt="Please summarize the key ideas and core takeaways into concise bullet points.">📝 Summarize Notes</button>
        <button type="button" class="ai-chip" data-ai-prompt="Explain this concept in simple, intuitive terms with a real-world analogy (ELI5).">💡 Explain Simply</button>
        <button type="button" class="ai-chip" data-ai-prompt="Create 3 high-yield active-recall quiz questions based on this material with answers.">🧠 3 Practice Questions</button>
        <button type="button" class="ai-chip" data-ai-prompt="Highlight the most crucial definitions, high-yield formulas, and exam tips.">🎯 Exam Key Points</button>
      </div>

      <div class="ai-messages-container" id="ai-messages-box">
        <div class="ai-message assistant">
          <p><strong>Hi there! 🎓</strong></p>
          <p>I'm your embedded CogniStudy AI Tutor. I can help you:</p>
          <ul>
            <li><strong>Summarize lengthy notes</strong> and lecture transcripts</li>
            <li><strong>Clarify complex terms</strong> and difficult concepts</li>
            <li><strong>Generate instant flashcard questions</strong> and test your knowledge</li>
          </ul>
          <p style="font-size: 0.8rem; color: var(--text-faint); margin-top: 4px;">Type below or tap a quick action chip to start!</p>
        </div>
      </div>

      <form class="ai-input-area" id="ai-chat-form">
        <div style="display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap;">
          <label class="ai-context-toggle">
            <input type="checkbox" id="ai-check-attach-context" checked>
            <span>Attach notes context</span>
          </label>
          <span class="ai-shortcut-hint" style="font-size: 0.72rem; color: var(--text-faint);">Shift+Enter for newline</span>
        </div>
        <div class="ai-input-row">
          <textarea
            id="ai-user-input"
            class="ai-input-field"
            placeholder="Ask AI tutor anything..."
            rows="1"
          ></textarea>
          <button type="submit" class="ai-send-btn" id="ai-btn-send" title="Send question" aria-label="Send message">
            ➤
          </button>
        </div>
      </form>
    </div>
  `;
  document.body.appendChild(root);

  const backdrop = document.getElementById("ai-assistant-backdrop");
  const panel = document.getElementById("ai-assistant-panel");
  const closeBtn = document.getElementById("ai-btn-close");
  const clearBtn = document.getElementById("ai-btn-clear");
  const form = document.getElementById("ai-chat-form");
  const input = document.getElementById("ai-user-input");
  const sendBtn = document.getElementById("ai-btn-send");
  const messagesBox = document.getElementById("ai-messages-box");
  const contextBanner = document.getElementById("ai-context-banner");
  const summarizeContextBtn = document.getElementById("ai-btn-summarize-context");
  const attachContextCheck = document.getElementById("ai-check-attach-context");

  let conversationHistory = [];

  function getAvailableNotesText() {
    if (typeof window.getCurrentNoteContent === "function") {
      const text = window.getCurrentNoteContent();
      if (text && text.length > 10) return text;
    }
    const editor = document.getElementById("notes-editor-content");
    if (editor && editor.innerText.trim().length > 10) {
      return editor.innerText.trim();
    }
    const candidates = [
      document.getElementById("notes-source-input"),
      document.getElementById("mm-source-text"),
      document.getElementById("demo-notes-input")
    ];
    for (const el of candidates) {
      if (el && el.value && el.value.trim().length > 10) {
        return el.value.trim();
      }
    }
    if (window.mindMapApp && window.mindMapApp.rootData) {
      return `Mind Map Topic: ${window.mindMapApp.rootData.title}\nStructure: ${JSON.stringify(window.mindMapApp.rootData).slice(0, 6000)}`;
    }
    const topicEl =
      document.getElementById("fc-topic-input") ||
      document.getElementById("quiz-topic-input") ||
      document.getElementById("mm-topic-input");
    if (topicEl && topicEl.value && topicEl.value.trim().length > 1) {
      return `Current Study Topic: ${topicEl.value.trim()}`;
    }
    return "";
  }

  function checkContextAvailability() {
    const notes = getAvailableNotesText();
    if (notes) {
      contextBanner.style.display = "flex";
    } else {
      contextBanner.style.display = "none";
    }
  }

  window.refreshAiContextBanner = checkContextAvailability;

  document.querySelectorAll(".nav-link-assistant, .sidebar-item-assistant, [data-open-assistant]").forEach(el => {
    el.addEventListener("click", (e) => {
      e.preventDefault();
      window.openAiAssistant();
    });
  });

  backdrop.addEventListener("click", () => {
    window.closeAiAssistant();
  });

  closeBtn.addEventListener("click", () => {
    window.closeAiAssistant();
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && panel.classList.contains("active")) {
      window.closeAiAssistant();
    }
  });

  clearBtn.addEventListener("click", () => {
    conversationHistory = [];
    messagesBox.innerHTML = `
      <div class="ai-message assistant">
        <p>Chat cleared! Ready for your next study questions or notes to summarize.</p>
      </div>
    `;
    if (typeof window.showToast === "function") {
      window.showToast("Chat history cleared.", "info");
    }
  });

  document.querySelectorAll(".ai-chip").forEach(chip => {
    chip.addEventListener("click", () => {
      const prompt = chip.getAttribute("data-ai-prompt");
      if (prompt) {
        input.value = prompt;
        sendMessage();
      }
    });
  });

  summarizeContextBtn.addEventListener("click", () => {
    input.value = "Please summarize these notes thoroughly with main definitions, core principles, and bullet points.";
    sendMessage();
  });

  input.addEventListener("input", () => {
    input.style.height = "auto";
    input.style.height = `${Math.min(input.scrollHeight, 120)}px`;
  });

  input.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  });

  form.addEventListener("submit", (e) => {
    e.preventDefault();
    sendMessage();
  });

  async function sendMessage(overrideText) {
    const text = typeof overrideText === "string" ? overrideText.trim() : input.value.trim();
    if (!text) return;

    if (typeof overrideText !== "string") {
      input.value = "";
      input.style.height = "auto";
    }
    appendUserMessage(text);

    const isCasualGreeting = /^(hi+|hello+|hey+|hlo+|yo|namaste|good\s*(morning|afternoon|evening|night)|how\s+are\s+you|kaise\s+ho|what'?s\s+up|thanks|thank\s+you)[!?. ]*$/i.test(text);
    let context = "";
    if (attachContextCheck.checked && !isCasualGreeting) {
      context = getAvailableNotesText();
    }

    const typingEl = showTypingIndicator();
    sendBtn.disabled = true;

    try {
      const reply = await window.store.askAssistant(text, context, conversationHistory);
      removeTypingIndicator(typingEl);
      appendAssistantMessage(reply);

      conversationHistory.push({ role: "user", content: text });
      conversationHistory.push({ role: "assistant", content: reply });
      if (conversationHistory.length > 20) {
        conversationHistory = conversationHistory.slice(-20);
      }
    } catch (error) {
      removeTypingIndicator(typingEl);
      appendAssistantMessage(
        error.message || "Failed to contact AI service. Please try again.",
        { isError: true, retryPrompt: text }
      );
    } finally {
      sendBtn.disabled = false;
      input.focus();
    }
  }

  function appendUserMessage(text) {
    const msg = document.createElement("div");
    msg.className = "ai-message user";
    msg.textContent = text;
    messagesBox.appendChild(msg);
    messagesBox.scrollTop = messagesBox.scrollHeight;
  }

  function appendAssistantMessage(text, options = {}) {
    const msg = document.createElement("div");
    msg.className = options.isError ? "ai-message assistant ai-message-error" : "ai-message assistant";
    if (options.isError) {
      const errHeader = document.createElement("div");
      errHeader.style.cssText = "font-weight:700; color:#fda4af; margin-bottom:4px; display:flex; align-items:center; gap:6px;";
      errHeader.textContent = "Unable to get AI reply";
      const errBody = document.createElement("div");
      errBody.style.cssText = "color:#e2e8f0;";
      errBody.textContent = text;
      msg.append(errHeader, errBody);
    } else {
      msg.innerHTML = formatMarkdown(text);
    }

    const footer = document.createElement("div");
    footer.className = "ai-message-footer";

    if (options.isError && options.retryPrompt) {
      const retryBtn = document.createElement("button");
      retryBtn.type = "button";
      retryBtn.className = "ai-msg-action-btn";
      retryBtn.style.color = "var(--accent-cyan)";
      retryBtn.textContent = "↻ Retry";
      retryBtn.onclick = () => sendMessage(options.retryPrompt);
      footer.appendChild(retryBtn);
    }

    const copyBtn = document.createElement("button");
    copyBtn.type = "button";
    copyBtn.className = "ai-msg-action-btn";
    copyBtn.innerHTML = "📋 Copy";
    copyBtn.onclick = () => {
      window.copyToClipboard(text, "AI response copied!");
      copyBtn.textContent = "✓ Copied!";
      setTimeout(() => { copyBtn.innerHTML = "📋 Copy"; }, 1800);
    };
    footer.appendChild(copyBtn);

    if (!options.isError && typeof window.insertIntoNoteEditor === "function") {
      const insertBtn = document.createElement("button");
      insertBtn.type = "button";
      insertBtn.className = "ai-msg-action-btn";
      insertBtn.style.color = "var(--accent-cyan)";
      insertBtn.innerHTML = "📝 Insert into Notes ↗";
      insertBtn.onclick = () => {
        window.insertIntoNoteEditor(text);
      };
      footer.appendChild(insertBtn);
    }

    msg.appendChild(footer);
    messagesBox.appendChild(msg);
    messagesBox.scrollTop = messagesBox.scrollHeight;
  }

  function showTypingIndicator() {
    const el = document.createElement("div");
    el.className = "ai-typing-indicator";
    el.innerHTML = '<span class="ai-dot"></span><span class="ai-dot"></span><span class="ai-dot"></span>';
    messagesBox.appendChild(el);
    messagesBox.scrollTop = messagesBox.scrollHeight;
    return el;
  }

  function removeTypingIndicator(el) {
    if (el && el.parentNode) {
      el.parentNode.removeChild(el);
    }
  }

  function formatMarkdown(raw) {
    const escaped = raw.replace(/[&<>"']/g, c => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    })[c]);

    return escaped
      .replace(/^### (.*$)/gim, '<h4 style="font-size:0.95rem; font-weight:700; color:#fff; margin:8px 0 4px;">$1</h4>')
      .replace(/^## (.*$)/gim, '<h3 style="font-size:1.02rem; font-weight:700; color:#fff; margin:10px 0 6px;">$1</h3>')
      .replace(/\*\*(.*?)\*\*/gim, '<strong style="color:#fff;">$1</strong>')
      .replace(/\*(.*?)\*/gim, '<em>$1</em>')
      .replace(/`([^`]+)`/gim, '<code style="background:rgba(255,255,255,0.12); padding:2px 6px; border-radius:4px; font-family:monospace; font-size:0.82rem;">$1</code>')
      .replace(/^\s*[-•*]\s+(.*)$/gim, '<li style="margin-left:14px;">$1</li>')
      .replace(/(<li>.*<\/li>)/gims, '<ul style="margin:6px 0;">$1</ul>')
      .replace(/\n\n+/g, '</p><p style="margin-top:6px;">')
      .replace(/\n/g, '<br>');
  }
}

/* ==========================================================================
   PWA Service Worker & Install Prompt
   ========================================================================== */
function initPwaApp() {
  const isNative = Boolean(window.Capacitor && typeof window.Capacitor.isNativePlatform === "function" && window.Capacitor.isNativePlatform());
  const isLocalhost = window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1";
  if (!isNative && "serviceWorker" in navigator) {
    window.addEventListener("load", () => {
      if (isLocalhost) {
        navigator.serviceWorker.getRegistrations().then((regs) => {
          regs.forEach((reg) => reg.unregister().catch(() => {}));
        }).catch(() => {});
        if ("caches" in window) {
          caches.keys().then((keys) => {
            keys.forEach((key) => caches.delete(key).catch(() => {}));
          }).catch(() => {});
        }
        return;
      }
      navigator.serviceWorker.register("/sw.js").catch(() => {});
    });
  }

  if (isNative) return;
  const isStandalone = window.matchMedia("(display-mode: standalone)").matches || window.navigator.standalone === true;
  if (isStandalone) return;

  let deferredPrompt = null;
  const dismissedKey = "cogni_pwa_install_dismissed";

  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    deferredPrompt = event;
    if (localStorage.getItem(dismissedKey) === "1") return;
    renderInstallBanner();
  });

  window.addEventListener("appinstalled", () => {
    deferredPrompt = null;
    const banner = document.getElementById("pwa-install-banner");
    if (banner) banner.remove();
    if (typeof window.showToast === "function") {
      window.showToast("CogniStudy AI installed on your device!", "success");
    }
  });

  function renderInstallBanner() {
    if (document.getElementById("pwa-install-banner")) return;
    const banner = document.createElement("div");
    banner.id = "pwa-install-banner";
    banner.className = "pwa-install-banner";
    banner.innerHTML = `
      <div class="pwa-install-info">
        <img src="icons/icon-192.png" alt="CogniStudy AI" class="pwa-install-icon" />
        <div>
          <div class="pwa-install-title">Install CogniStudy AI</div>
          <div class="pwa-install-sub">Study offline & launch like a native app</div>
        </div>
      </div>
      <div class="pwa-install-actions">
        <button type="button" class="btn btn-primary btn-sm" id="pwa-install-btn">Install</button>
        <button type="button" class="pwa-install-close" id="pwa-install-dismiss" aria-label="Dismiss install prompt">✕</button>
      </div>
    `;
    document.body.appendChild(banner);

    document.getElementById("pwa-install-btn")?.addEventListener("click", async () => {
      if (!deferredPrompt) return;
      deferredPrompt.prompt();
      await deferredPrompt.userChoice;
      deferredPrompt = null;
      banner.remove();
    });

    document.getElementById("pwa-install-dismiss")?.addEventListener("click", () => {
      localStorage.setItem(dismissedKey, "1");
      banner.remove();
    });
  }
}

/* ==========================================================================
   Mobile Bottom Tab Navigation (<= 768px)
   ========================================================================== */
function initMobileBottomNav() {
  const pathName = (window.location.pathname.split("/").pop() || "index.html").toLowerCase();
  const appPages = new Set([
    "dashboard.html",
    "notes.html",
    "flashcards.html",
    "quiz.html",
    "mindmap.html",
    "library.html",
    "profile.html"
  ]);
  if (!appPages.has(pathName) || document.getElementById("mobile-bottom-nav")) return;

  const tabs = [
    { href: "dashboard.html", icon: "📊", label: "Home" },
    { href: "notes.html", icon: "📝", label: "Notes" },
    { href: "flashcards.html", icon: "🃏", label: "Cards" },
    { href: "quiz.html", icon: "🧠", label: "Quiz" },
    { href: "library.html", icon: "📚", label: "Vault" }
  ];

  const nav = document.createElement("nav");
  nav.id = "mobile-bottom-nav";
  nav.className = "mobile-bottom-nav";
  nav.setAttribute("aria-label", "Mobile navigation");
  nav.innerHTML = tabs.map((tab) => {
    const isActive = pathName === tab.href;
    return `<a href="${tab.href}" class="mobile-bottom-nav-item${isActive ? " active" : ""}"${isActive ? ' aria-current="page"' : ""}>
      <span class="nav-tab-icon" aria-hidden="true">${tab.icon}</span>
      <span>${tab.label}</span>
    </a>`;
  }).join("");

  document.body.classList.add("has-mobile-bottom-nav");
  document.body.appendChild(nav);
}


/* ==========================================================================
   Native Web Share Helper (PWA + Capacitor + Mobile Browsers)
   ========================================================================== */
window.shareStudyContent = async function({ title = "CogniStudy AI Notes", text = "", url = window.location.href } = {}) {
  if (navigator.share) {
    try {
      await navigator.share({ title, text, url });
      return true;
    } catch (err) {
      if (err && err.name === "AbortError") return false;
    }
  }
  const fallbackText = text ? `${title}\n\n${text}` : url;
  if (typeof window.copyToClipboard === "function") {
    window.copyToClipboard(fallbackText, "Copied study content to clipboard!");
  } else if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(fallbackText);
  }
  return true;
};

/* ==========================================================================
   App-Only UI Mode (Capacitor Native + Installed PWA Standalone)
   ========================================================================== */
function initAppModeUI() {
  const isNative = Boolean(window.Capacitor && typeof window.Capacitor.isNativePlatform === "function" && window.Capacitor.isNativePlatform());
  const isStandalone = window.matchMedia("(display-mode: standalone)").matches || window.navigator.standalone === true;
  const isFlutterApp = window.navigator.userAgent.includes("CogniStudyFlutter");
  if (!isNative && !isStandalone && !isFlutterApp) return;

  document.body.classList.add("app-mode");
  if (isNative) {
    document.body.classList.add("capacitor-app");
  } else if (isFlutterApp) {
    document.body.classList.add("flutter-app");
  } else {
    document.body.classList.add("pwa-standalone");
  }

  // If native app lands on marketing index.html, route directly to dashboard or login
  const page = (window.location.pathname.split("/").pop() || "index.html").toLowerCase();
  if ((isNative || isFlutterApp) && (page === "" || page === "index.html")) {
    const hasToken = Boolean(localStorage.getItem("cogni_session_token"));
    window.location.replace(hasToken ? "dashboard.html" : "login.html");
  }
}
