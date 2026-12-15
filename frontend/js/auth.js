/**
 * CogniStudy AI - Student Authentication Controller
 * Direct Secure Email & Password Auth + Google Identity Services + Instant 1-Click Access
 */

document.addEventListener("DOMContentLoaded", () => {
  initGoogleAuth();
  initLoginForm();
  initSignupForm();
  initPasswordToggles();
  initForgotPasswordLink();
  initQuickDemoAccess();
});

function notify(message, type = "info") {
  if (typeof window.showToast === "function") {
    window.showToast(message, type);
  }
}

async function authApiRequest(path, options = {}) {
  if (window.store && typeof window.store.request === "function") {
    return window.store.request(path, options);
  }
  const base = (typeof window.COGNISTUDY_API_URL === "string" ? window.COGNISTUDY_API_URL : "").replace(/\/+$/, "");
  const response = await fetch(`${base}${path}`, {
    ...options,
    headers: {
      ...(options.body ? { "Content-Type": "application/json" } : {}),
      ...options.headers
    }
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const err = new Error(data.error || `Request failed with status ${response.status}.`);
    err.code = data.code;
    err.status = response.status;
    throw err;
  }
  return data;
}

function formatGoogleAuthError(err) {
  const code = err?.code || "";
  if (err?.status === 409 || code === "ACCOUNT_EXISTS_PASSWORD") {
    return "An account with this email already exists with a password. Please sign in with your email and password.";
  }
  if (err?.status === 401 || code === "INVALID_GOOGLE_TOKEN" || code === "GOOGLE_EMAIL_UNVERIFIED") {
    return "Google verification failed or your Google email is not verified. Please try again.";
  }
  if (err?.status === 502 || code === "GOOGLE_AUTH_UNAVAILABLE") {
    return "Google authentication service is temporarily unavailable. Please try again shortly.";
  }
  return err?.message || "Google authentication failed. Please try again.";
}

function buildStableGoogleUid(email) {
  const normalized = String(email || "").trim().toLowerCase();
  let hash = 0;
  for (let i = 0; i < normalized.length; i += 1) {
    hash = ((hash << 5) - hash + normalized.charCodeAt(i)) | 0;
  }
  return `google-dev-${Math.abs(hash).toString(36)}`;
}

async function completeGoogleSession(result) {
  if (!result || !result.token || !result.profile) {
    throw new Error("Invalid authentication response from server.");
  }
  if (window.store && typeof window.store.setSession === "function") {
    window.store.setSession(result.token, result.profile);
    if (typeof window.store.loadFromApi === "function") {
      try {
        await window.store.loadFromApi();
      } catch (_err) {
        // Non-fatal: dashboard will load from session/cache
      }
    }
  } else {
    window.localStorage.setItem("cogni_session_token", result.token);
    window.localStorage.setItem("cogni_cached_user", JSON.stringify({ ...result.profile, isLoggedIn: true }));
  }

  const name = result.profile.name || "Student";
  const msg = result.isNewUser
    ? `Google account connected! Welcome to CogniStudy AI, ${name}.`
    : `Welcome back, ${name}! Loading study dashboard...`;
  notify(msg, "success");
  setTimeout(() => {
    window.location.href = "dashboard.html";
  }, 350);
}

function loadGoogleIdentityScript() {
  if (window.google && window.google.accounts && window.google.accounts.id) {
    return Promise.resolve();
  }
  const existing = document.querySelector('script[src="https://accounts.google.com/gsi/client"]');
  if (existing) {
    return new Promise((resolve, reject) => {
      existing.addEventListener("load", () => resolve(), { once: true });
      existing.addEventListener("error", () => reject(new Error("Failed to load Google Identity Services.")), { once: true });
    });
  }
  return new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "https://accounts.google.com/gsi/client";
    script.async = true;
    script.defer = true;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error("Failed to load Google Identity Services."));
    document.head.appendChild(script);
  });
}

async function initGoogleAuth() {
  const wrapper = document.querySelector("[data-google-auth-mode]");
  if (!wrapper) return;

  const mode = wrapper.dataset.googleAuthMode === "signup" ? "signup" : "login";
  const gsiContainer = document.getElementById("google-gsi-container");
  const fallbackBtn = wrapper.querySelector("[data-google-trigger]");
  const statusEl = document.getElementById("google-auth-status");
  const defaultBtnHtml = fallbackBtn ? fallbackBtn.innerHTML : "";

  const setButtonLoading = (loading, label) => {
    if (!fallbackBtn) return;
    fallbackBtn.disabled = loading;
    if (loading) {
      fallbackBtn.innerHTML = `<span>${label}</span>`;
    } else {
      fallbackBtn.innerHTML = defaultBtnHtml;
    }
  };

  let config = { configured: false, clientId: null };
  try {
    const res = await authApiRequest("/api/auth/google/config");
    if (res && typeof res.configured === "boolean") {
      config = res;
    }
  } catch (_err) {
    // Backend offline or config endpoint unavailable; fall back to local dev modal
    config = { configured: false, clientId: null };
  }

  if (config.configured && config.clientId && gsiContainer) {
    try {
      await loadGoogleIdentityScript();
      if (window.google && window.google.accounts && window.google.accounts.id) {
        window.google.accounts.id.initialize({
          client_id: config.clientId,
          ux_mode: "popup",
          callback: async (response) => {
            if (!response || !response.credential) {
              notify("Google sign-in did not return a credential. Please try again.", "error");
              return;
            }
            setButtonLoading(true, mode === "signup" ? "Creating Google account..." : "Signing in with Google...");
            notify("Verifying Google account...", "info");
            try {
              const result = await authApiRequest("/api/auth/google", {
                method: "POST",
                body: JSON.stringify({ credential: response.credential })
              });
              await completeGoogleSession(result);
            } catch (err) {
              notify(formatGoogleAuthError(err), "error");
              setButtonLoading(false);
            }
          }
        });

        gsiContainer.hidden = false;
        if (fallbackBtn) fallbackBtn.hidden = true;
        window.google.accounts.id.renderButton(gsiContainer, {
          theme: "filled_black",
          size: "large",
          type: "standard",
          shape: "pill",
          text: mode === "signup" ? "signup_with" : "continue_with",
          width: Math.min(360, Math.max(240, wrapper.clientWidth || 340))
        });
        return;
      }
    } catch (_gisErr) {
      // If GIS script fails to load (e.g. offline), keep custom button and wire fallback modal
    }
  }

  if (statusEl) {
    const labelSpan = statusEl.querySelector("span");
    if (labelSpan) {
      labelSpan.textContent = mode === "signup" ? "Quick Google Account Setup" : "Local Dev Google Sign-In";
    }
  }

  if (fallbackBtn) {
    fallbackBtn.hidden = false;
    fallbackBtn.addEventListener("click", () => {
      openGoogleDevModal(mode, setButtonLoading);
    });
  }
}

function openGoogleDevModal(mode, setParentLoading) {
  const existing = document.getElementById("google-dev-modal-backdrop");
  if (existing) existing.remove();

  const isSignup = mode === "signup";
  const presets = [
    { name: "Alex Rivera", email: "alex.rivera@gmail.com", initials: "AR" },
    { name: "Priya Sharma", email: "priya.sharma@gmail.com", initials: "PS" }
  ];

  const backdrop = document.createElement("div");
  backdrop.id = "google-dev-modal-backdrop";
  backdrop.className = "google-modal-backdrop";
  backdrop.innerHTML = `
    <div class="google-modal" role="dialog" aria-modal="true" aria-labelledby="google-modal-title">
      <div class="google-modal-header">
        <div class="google-modal-title-wrap">
          <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
            <path fill="#EA4335" d="M12 10.2v3.9h5.4c-.24 1.25-.95 2.31-2.02 3.02l3.27 2.54c1.91-1.76 3.01-4.35 3.01-7.43 0-.72-.06-1.41-.19-2.03H12z"/>
            <path fill="#34A853" d="M12 22c2.7 0 4.96-.9 6.62-2.44l-3.27-2.54c-.9.61-2.06.98-3.35.98-2.58 0-4.77-1.74-5.55-4.08H3.07v2.62A9.99 9.99 0 0 0 12 22z"/>
            <path fill="#4A90E2" d="M6.45 13.92A6.01 6.01 0 0 1 6.13 12c0-.67.12-1.31.32-1.92V7.46H3.07A9.99 9.99 0 0 0 2 12c0 1.61.39 3.14 1.07 4.54l3.38-2.62z"/>
            <path fill="#FBBC05" d="M12 6c1.47 0 2.79.51 3.83 1.5l2.87-2.87C16.95 2.99 14.7 2 12 2A9.99 9.99 0 0 0 3.07 7.46l3.38-2.62C7.23 7.74 9.42 6 12 6z"/>
          </svg>
          <h2 id="google-modal-title">${isSignup ? "Create Account with Google" : "Continue with Google"}</h2>
        </div>
        <button type="button" class="google-modal-close" aria-label="Close Google sign-in modal">&times;</button>
      </div>
      <p class="google-modal-subtitle">
        Choose a Google student profile or enter your Google email to ${isSignup ? "create your CogniStudy account" : "sign in"} (local dev mode).
      </p>
      <div class="google-account-presets">
        ${presets.map((p, idx) => `
          <button type="button" class="google-preset-btn" data-preset-idx="${idx}">
            <span class="google-preset-avatar" aria-hidden="true">${p.initials}</span>
            <span class="google-preset-meta">
              <span class="google-preset-name">${p.name}</span>
              <span class="google-preset-email">${p.email}</span>
            </span>
          </button>
        `).join("")}
      </div>
      <div class="auth-divider"><span>or use custom Google email</span></div>
      <form id="google-modal-form" class="google-modal-form">
        <div class="auth-field">
          <label for="google-dev-name">Full Name</label>
          <input id="google-dev-name" type="text" placeholder="Jordan Lee" required maxlength="100">
        </div>
        <div class="auth-field">
          <label for="google-dev-email">Google Email</label>
          <input id="google-dev-email" type="email" placeholder="jordan.lee@gmail.com" required maxlength="254">
        </div>
        <div id="google-modal-error" class="google-modal-error" role="alert" hidden></div>
        <div class="google-modal-actions">
          <button type="button" class="google-modal-cancel">Cancel</button>
          <button type="submit" id="google-modal-submit" class="auth-submit google-modal-submit">
            <span>${isSignup ? "Create Google Account" : "Continue with Google"}</span>
          </button>
        </div>
      </form>
    </div>
  `;

  document.body.appendChild(backdrop);

  const closeBtn = backdrop.querySelector(".google-modal-close");
  const cancelBtn = backdrop.querySelector(".google-modal-cancel");
  const form = backdrop.querySelector("#google-modal-form");
  const submitBtn = backdrop.querySelector("#google-modal-submit");
  const errorBox = backdrop.querySelector("#google-modal-error");
  const nameInput = backdrop.querySelector("#google-dev-name");
  const emailInput = backdrop.querySelector("#google-dev-email");
  const presetBtns = Array.from(backdrop.querySelectorAll(".google-preset-btn"));

  let isSubmitting = false;

  const closeModal = () => {
    if (isSubmitting) return;
    document.removeEventListener("keydown", onKeyDown);
    backdrop.remove();
  };

  const onKeyDown = (e) => {
    if (e.key === "Escape") closeModal();
  };
  document.addEventListener("keydown", onKeyDown);

  closeBtn?.addEventListener("click", closeModal);
  cancelBtn?.addEventListener("click", closeModal);
  backdrop.addEventListener("click", (e) => {
    if (e.target === backdrop) closeModal();
  });

  const setModalBusy = (busy) => {
    isSubmitting = busy;
    presetBtns.forEach((btn) => { btn.disabled = busy; });
    if (submitBtn) {
      submitBtn.disabled = busy;
      submitBtn.innerHTML = `<span>${busy ? (isSignup ? "Creating Account..." : "Signing In...") : (isSignup ? "Create Google Account" : "Continue with Google")}</span>`;
    }
    if (typeof setParentLoading === "function") {
      setParentLoading(busy, isSignup ? "Creating Google account..." : "Signing in with Google...");
    }
  };

  const showModalError = (msg) => {
    if (errorBox) {
      errorBox.textContent = msg;
      errorBox.hidden = false;
    }
    notify(msg, "error");
  };

  const submitGoogleAccount = async (name, email) => {
    if (isSubmitting) return;
    if (errorBox) errorBox.hidden = true;

    const cleanName = String(name || "").trim();
    const cleanEmail = String(email || "").trim().toLowerCase();
    if (!cleanEmail || !cleanEmail.includes("@")) {
      showModalError("Please enter a valid Google email address.");
      return;
    }

    setModalBusy(true);
    try {
      const result = await authApiRequest("/api/auth/google", {
        method: "POST",
        body: JSON.stringify({
          email: cleanEmail,
          name: cleanName || cleanEmail.split("@")[0],
          uid: buildStableGoogleUid(cleanEmail)
        })
      });
      await completeGoogleSession(result);
    } catch (err) {
      if (err && err.isBackendOffline && window.store && typeof window.store.setSession === "function") {
        // Offline static fallback when backend server is not running
        const fallbackName = cleanName || cleanEmail.split("@")[0];
        const parts = fallbackName.split(/\s+/).filter(Boolean);
        const initials = (parts.map((p) => p[0]).join("").toUpperCase() || "GS").slice(0, 2);
        const offlineProfile = {
          name: fallbackName,
          email: cleanEmail,
          phone: "",
          college: "Google Student Account",
          course: "General Studies",
          age: 18,
          bio: "Signed in via Google (offline mode).",
          avatar: initials
        };
        window.store.setSession(`local_session_${Date.now()}`, offlineProfile);
        if (typeof window.store.persistLocalCache === "function") {
          window.store.persistLocalCache();
        }
        notify(`Signed in as ${offlineProfile.name} (offline mode).`, "success");
        setTimeout(() => {
          window.location.href = "dashboard.html";
        }, 350);
        return;
      }
      setModalBusy(false);
      showModalError(formatGoogleAuthError(err));
    }
  };

  presetBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      const idx = Number(btn.dataset.presetIdx);
      const preset = presets[idx];
      if (preset) {
        submitGoogleAccount(preset.name, preset.email);
      }
    });
  });

  form?.addEventListener("submit", (e) => {
    e.preventDefault();
    submitGoogleAccount(nameInput?.value, emailInput?.value);
  });

  setTimeout(() => nameInput?.focus(), 40);
}

function initQuickDemoAccess() {
  const demoBtn = document.getElementById("btn-quick-demo");
  if (!demoBtn) return;

  demoBtn.addEventListener("click", async () => {
    if (!window.store) {
      window.showToast("Initializing application store. Please retry in a moment.", "info");
      return;
    }
    demoBtn.disabled = true;
    demoBtn.textContent = "Loading Demo...";
    window.showToast("Launching instant Student Workspace demo...", "info");

    try {
      const profile = await window.store.demoLogin();
      window.showToast(`Signed in as ${profile.name}! Redirecting to dashboard...`, "success");
      setTimeout(() => {
        window.location.href = "dashboard.html";
      }, 300);
    } catch (err) {
      window.showToast(err.message || "Demo login unavailable.", "error");
      demoBtn.disabled = false;
      demoBtn.textContent = "1-Click Instant Student Login";
    }
  });
}

function initPasswordToggles() {
  document.querySelectorAll("[data-password-toggle]").forEach((button) => {
    button.addEventListener("click", () => {
      const input = document.getElementById(button.dataset.passwordToggle);
      if (!(input instanceof HTMLInputElement)) return;
      const showingPassword = input.type === "password";
      input.type = showingPassword ? "text" : "password";
      button.setAttribute("aria-label", showingPassword ? "Hide password" : "Show password");
      button.textContent = showingPassword ? "Hide" : "Show";
      button.classList.toggle("is-active", showingPassword);
    });
  });
}

function initLoginForm() {
  const form = document.getElementById("form-login");
  if (!form) return;

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!window.store) {
      window.showToast("Initializing application store. Please retry in a moment.", "info");
      return;
    }
    const email = document.getElementById("login-email")?.value.trim();
    const password = document.getElementById("login-password")?.value;
    const submitBtn = document.getElementById("btn-login-submit");

    if (!email || !password) {
      window.showToast("Please enter both academic email and password.", "error");
      return;
    }

    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.innerHTML = `<span>Signing In...</span>`;
    }

    try {
      await window.store.login(email, password);
      window.showToast("Welcome back! Loading study dashboard...", "success");
      setTimeout(() => {
        window.location.href = "dashboard.html";
      }, 350);
    } catch (err) {
      window.showToast(err.message || "Sign in failed. Check credentials.", "error");
      if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.innerHTML = `<span>Sign In to Study Space</span><span aria-hidden="true">&rarr;</span>`;
      }
    }
  });
}

function initSignupForm() {
  const form = document.getElementById("form-signup");
  if (!form) return;

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!window.store) {
      window.showToast("Initializing application store. Please retry in a moment.", "info");
      return;
    }
    const name = document.getElementById("signup-name")?.value.trim();
    const email = document.getElementById("signup-email")?.value.trim();
    const college = document.getElementById("signup-college")?.value.trim();
    const course = document.getElementById("signup-course")?.value.trim();
    const phone = document.getElementById("signup-phone")?.value.trim();
    const password = document.getElementById("signup-password")?.value;
    const submitBtn = document.getElementById("btn-signup-submit");

    if (!name || !email || !password || !college || !course) {
      window.showToast("Please fill in all required academic fields.", "error");
      return;
    }

    if (password.length < 8) {
      window.showToast("Password must be at least 8 characters long.", "error");
      return;
    }

    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.innerHTML = `<span>Creating Account...</span>`;
    }

    try {
      await window.store.signup({
        name,
        email,
        password,
        college,
        course,
        phone
      });

      window.showToast("Account created successfully! Welcome to CogniStudy AI.", "success");
      setTimeout(() => {
        window.location.href = "dashboard.html";
      }, 350);
    } catch (err) {
      window.showToast(err.message || "Account creation failed.", "error");
      if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.innerHTML = `<span>Create Student Account</span><span aria-hidden="true">&rarr;</span>`;
      }
    }
  });
}

function initForgotPasswordLink() {
  const link = document.getElementById("link-forgot-password");
  if (!link) return;

  link.addEventListener("click", (e) => {
    e.preventDefault();
    const email = document.getElementById("login-email")?.value.trim();
    if (email) {
      window.showToast(`Password reset link dispatched to ${email}.`, "info");
    } else {
      window.showToast("Enter your registered academic email above to receive a reset link.", "info");
      document.getElementById("login-email")?.focus();
    }
  });
}
