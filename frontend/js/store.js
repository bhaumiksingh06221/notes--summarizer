/**
 * CogniStudy AI - Student session, persistent study cache, and API store
 */

const TOKEN_KEY = "cogni_session_token";
const USER_CACHE_KEY = "cogni_cached_user";
const ITEMS_CACHE_KEY = "cogni_cached_items";
const ACTIVITIES_CACHE_KEY = "cogni_cached_activities";
const NOTIFS_CACHE_KEY = "cogni_cached_notifications";
const LOCAL_REGISTRY_KEY = "cogni_local_registry";
const SYNC_QUEUE_KEY = "cogni_sync_queue";

const memoryStorage = new Map();

function safeGet(key) {
  try {
    return window.localStorage.getItem(key);
  } catch (_e) {
    return memoryStorage.get(key) ?? null;
  }
}

function safeSet(key, value) {
  try {
    window.localStorage.setItem(key, value);
  } catch (_e) {
    memoryStorage.set(key, String(value));
  }
}

function safeRemove(key) {
  try {
    window.localStorage.removeItem(key);
  } catch (_e) {
    memoryStorage.delete(key);
  }
}

function safeReadJson(key, fallback) {
  const raw = safeGet(key);
  if (!raw) return fallback;
  try {
    return JSON.parse(raw);
  } catch (_e) {
    return fallback;
  }
}

const EMPTY_USER = {
  name: "Student",
  email: "",
  phone: "",
  college: "",
  course: "",
  age: 18,
  bio: "",
  avatar: "ST",
  isLoggedIn: false
};

// Clear stale legacy Render URL override if saved from older builds
(function cleanupLegacyApiUrl() {
  const saved = safeGet("cogni_api_url");
  if (saved && saved.includes("notes-summarizer-tpa1.onrender.com")) {
    safeRemove("cogni_api_url");
  }
})();

function currentPage() {
  if (typeof window === "undefined" || !window.location) return "index";
  const clean = window.location.pathname.replace(/\/+$/, "");
  const segment = (clean.split("/").pop() || "index").toLowerCase();
  return segment.replace(/\.html$/i, "");
}

function getApiBaseUrl() {
  const customSaved = safeGet("cogni_api_url");
  if (customSaved && customSaved.trim()) {
    return customSaved.trim().replace(/\/+$/, "");
  }
  if (typeof window !== "undefined" && window.COGNISTUDY_API_URL && window.COGNISTUDY_API_URL.trim()) {
    return window.COGNISTUDY_API_URL.trim().replace(/\/+$/, "");
  }
  if (typeof window !== "undefined" && window.location) {
    const port = window.location.port;
    // Automatically bridge VS Code Live Server (5500/5501/5502) to local Express dev server on 3000
    if (port === "5500" || port === "5501" || port === "5502") {
      const host = window.location.hostname || "localhost";
      return `http://${host}:3000`;
    }
  }
  return "";
}

const PROTECTED_PAGES = new Set(["dashboard", "profile"]);

if (typeof window !== "undefined") {
  const current = currentPage();
  if (PROTECTED_PAGES.has(current) && !safeGet(TOKEN_KEY)) {
    window.location.replace("login.html");
  }
}

function computeInitials(name) {
  const parts = String(name || "").trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "ST";
  return parts.map((p) => p[0]).join("").toUpperCase().slice(0, 2);
}

class StudyStore {
  constructor() {
    const cachedUser = safeReadJson(USER_CACHE_KEY, null);
    const hasToken = Boolean(safeGet(TOKEN_KEY));

    this.user = cachedUser && hasToken
      ? { ...EMPTY_USER, ...cachedUser, isLoggedIn: true }
      : { ...EMPTY_USER };
    this.items = safeReadJson(ITEMS_CACHE_KEY, []);
    this.notifications = safeReadJson(NOTIFS_CACHE_KEY, []);
    this.activities = safeReadJson(ACTIVITIES_CACHE_KEY, []);
    this.isOnline = typeof navigator !== "undefined" ? navigator.onLine : true;

    this.ready = this.loadFromApi();

    if (typeof window !== "undefined") {
      window.addEventListener("online", async () => {
        this.isOnline = true;
        document.querySelector(".offline-banner")?.classList.remove("active");
        const syncedCount = await this.flushSyncQueue();
        if (typeof window.showToast === "function") {
          window.showToast(
            syncedCount > 0 ? `Connection restored. Synced ${syncedCount} offline change(s).` : "Connection restored.",
            "success"
          );
        }
        this.loadFromApi();
      });

      window.addEventListener("offline", () => {
        this.isOnline = false;
        const banner = document.querySelector(".offline-banner");
        if (banner) {
          banner.classList.add("active");
          this.updateOfflineBannerText(banner);
        }
        if (typeof window.showToast === "function") {
          window.showToast("You are currently offline. Local study cache is active.", "info");
        }
      });

      window.addEventListener("storage", (event) => {
        if (event.key === TOKEN_KEY) {
          if (!event.newValue) {
            this.user = { ...EMPTY_USER };
            if (PROTECTED_PAGES.has(currentPage())) window.location.replace("login.html");
          } else {
            this.loadFromApi();
          }
        }
      });
    }
  }

  persistLocalCache() {
    safeSet(ITEMS_CACHE_KEY, JSON.stringify(this.items));
    safeSet(ACTIVITIES_CACHE_KEY, JSON.stringify(this.activities));
    safeSet(NOTIFS_CACHE_KEY, JSON.stringify(this.notifications));
    if (this.user && this.user.isLoggedIn) {
      safeSet(USER_CACHE_KEY, JSON.stringify(this.user));
    }
  }

  getToken() {
    return safeGet(TOKEN_KEY);
  }

  setSession(token, profile) {
    safeSet(TOKEN_KEY, token);
    safeRemove("cogni_demo_session");
    this.user = { ...EMPTY_USER, ...profile, isLoggedIn: true };
    safeSet(USER_CACHE_KEY, JSON.stringify(this.user));
  }

  isLocalToken(token) {
    return typeof token === "string" && token.startsWith("local_session_");
  }

  stripClientMeta(item) {
    const copy = { ...item };
    delete copy._synced;
    return copy;
  }

  async ensureBackendSession() {
    const existing = this.getToken();
    if (existing && !this.isLocalToken(existing)) {
      return existing;
    }

    let guestUid = safeGet("cogni_guest_uid");
    if (!guestUid) {
      guestUid = `workspace-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      safeSet("cogni_guest_uid", guestUid);
    }

    const email = (this.user && this.user.email && this.user.email.includes("@"))
      ? this.user.email.trim().toLowerCase()
      : `${guestUid}@workspace.cognistudy.edu`;
    const name = (this.user && this.user.name && this.user.name !== "Student")
      ? this.user.name.trim()
      : "Workspace Student";

    try {
      const auth = await this.request("/api/auth/google", {
        method: "POST",
        body: JSON.stringify({
          email,
          name,
          uid: guestUid
        })
      });
      if (auth && auth.token) {
        this.setSession(auth.token, auth.profile);
        return auth.token;
      }
    } catch (_err) {
      // Backend is unreachable or email belongs to a password account; keep existing state
    }
    return null;
  }

  async syncPendingLocalItems(serverIds = new Set()) {
    const token = this.getToken();
    if (!token || this.isLocalToken(token)) return;

    const unsynced = this.items.filter((i) => i && i.id && (!i._synced || !serverIds.has(i.id)));
    for (const localItem of unsynced) {
      try {
        const cleanPayload = this.stripClientMeta({
          ...localItem,
          date: localItem.date || new Date().toLocaleDateString(),
          isFavorite: Boolean(localItem.isFavorite)
        });
        const result = await this.request("/api/items", {
          method: "POST",
          body: JSON.stringify(cleanPayload)
        });
        if (result && result.item) {
          this.items = this.items.map((existing) =>
            existing.id === localItem.id ? { ...result.item, _synced: true } : existing
          );
        }
      } catch (err) {
        if (err && err.status === 409) {
          this.items = this.items.map((existing) =>
            existing.id === localItem.id ? { ...existing, _synced: true } : existing
          );
        }
      }
    }
  }

  async loadFromApi() {
    let token = this.getToken();
    if (token && this.isLocalToken(token)) {
      token = await this.ensureBackendSession();
    }
    if (!token || this.isLocalToken(token)) return;

    try {
      const data = await this.request("/api/bootstrap");
      this.user = { ...EMPTY_USER, ...data.profile, isLoggedIn: true };

      const serverItems = (Array.isArray(data.items) ? data.items : []).map((item) => ({
        ...item,
        _synced: true
      }));
      const serverIds = new Set(serverItems.map((i) => i.id));
      const unsyncedLocal = this.items.filter((i) => i && i.id && !serverIds.has(i.id));
      this.items = [...serverItems, ...unsyncedLocal];

      if (unsyncedLocal.length > 0) {
        await this.syncPendingLocalItems(serverIds);
      }

      if (Array.isArray(data.notifications)) this.notifications = data.notifications;
      if (Array.isArray(data.activities)) {
        this.activities = data.activities;
      }
      this.persistLocalCache();
    } catch (error) {
      const msg = String(error?.message || "");
      if (msg.includes("Sign in") || msg.includes("UNAUTHENTICATED")) {
        safeRemove(TOKEN_KEY);
        safeRemove(USER_CACHE_KEY);
        this.user = { ...EMPTY_USER };
        if (PROTECTED_PAGES.has(currentPage())) window.location.replace("login.html");
        return;
      }
      console.warn("Using cached local workspace data:", error);
    }
  }

  async request(path, options = {}) {
    const token = this.getToken();
    const base = getApiBaseUrl();
    const url = path.startsWith("http") ? path : `${base}${path}`;
    const customGeminiKey = (safeGet("cognistudy_gemini_key") || "").trim();
    const headers = {
      ...(options.body ? { "Content-Type": "application/json" } : {}),
      ...(token && !this.isLocalToken(token) ? { Authorization: `Bearer ${token}` } : {}),
      ...(customGeminiKey && path.startsWith("/api/") ? { "x-gemini-api-key": customGeminiKey } : {}),
      ...options.headers
    };

    let response;
    try {
      response = await fetch(url, { ...options, headers });
      if (
        base &&
        !path.startsWith("http") &&
        safeGet("cogni_api_url") &&
        (response.status === 404 || response.status === 405 || response.status >= 500 ||
          !(response.headers.get("content-type") || "").toLowerCase().includes("application/json"))
      ) {
        try {
          const sameOriginRes = await fetch(path, { ...options, headers });
          if (sameOriginRes.ok && (sameOriginRes.headers.get("content-type") || "").toLowerCase().includes("application/json")) {
            safeRemove("cogni_api_url");
            response = sameOriginRes;
          }
        } catch (_retryErr) {}
      }
    } catch (networkErr) {
      // If a stale custom cogni_api_url in localStorage failed, retry against integrated same-origin /api/*
      if (base && !path.startsWith("http") && safeGet("cogni_api_url")) {
        try {
          const sameOriginRes = await fetch(path, { ...options, headers });
          if (sameOriginRes.ok || (sameOriginRes.headers.get("content-type") || "").toLowerCase().includes("application/json")) {
            safeRemove("cogni_api_url");
            response = sameOriginRes;
          }
        } catch (_retryErr) {}
      }
      if (!response) {
        const isAbort = networkErr && networkErr.name === "AbortError";
        const err = new Error(
          isAbort
            ? "Request timed out while waiting for the server. Please try again."
            : `Backend API unreachable (${networkErr.message || "network error"}).`
        );
        err.isBackendOffline = !isAbort;
        throw err;
      }
    }

    if (response.status === 204) return null;
    const contentType = (response.headers.get("content-type") || "").toLowerCase();
    let isJson = contentType.includes("application/json");
    let data = {};
    if (isJson) {
      data = await response.json().catch(() => null);
      if (data === null || typeof data !== "object") {
        isJson = false;
        data = {};
      }
    } else {
      const rawText = await response.text().catch(() => "");
      const trimmed = rawText.trim();
      if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
        try {
          data = JSON.parse(trimmed);
          isJson = true;
        } catch (_e) {
          isJson = false;
        }
      }
    }

    if (response.status === 401 && PROTECTED_PAGES.has(currentPage()) && !this.isLocalToken(token)) {
      safeRemove(TOKEN_KEY);
      safeRemove(USER_CACHE_KEY);
      window.location.replace("login.html");
    }

    if ((response.status === 404 || response.status === 405) && !isJson) {
      const err = new Error("Static server detected without backend API.");
      err.isBackendOffline = true;
      throw err;
    }

    if (response.status === 405) {
      const err = new Error("Static server detected without backend API.");
      err.isBackendOffline = true;
      throw err;
    }

    if (response.ok && !isJson && path.startsWith("/api/")) {
      const err = new Error("Received an invalid non-JSON response from the API endpoint. Ensure the full-stack server is active.");
      err.isBackendOffline = true;
      throw err;
    }

    if (!response.ok) {
      const err = new Error(data.error || `Request failed with status ${response.status}.`);
      err.code = data.code;
      err.status = response.status;
      if (response.status === 404 && data.code !== "ITEM_NOT_FOUND" && data.code !== "PROFILE_NOT_FOUND" && data.code !== "ACTIVITY_NOT_FOUND") {
        err.isBackendOffline = true;
      }
      throw err;
    }
    return data;
  }

  async signup(fields) {
    try {
      const result = await this.request("/api/signup", {
        method: "POST",
        body: JSON.stringify(fields)
      });
      this.setSession(result.token, result.profile);
      await this.loadFromApi();
      return result.profile;
    } catch (err) {
      if (!err.isBackendOffline) throw err;
      // Seamless local account fallback for static-only hosting
      const registry = safeReadJson(LOCAL_REGISTRY_KEY, {});
      const cleanEmail = String(fields.email || "").trim().toLowerCase();
      if (registry[cleanEmail]) {
        throw new Error("An account with this email already exists.");
      }
      const profile = {
        name: String(fields.name || "Student").trim(),
        email: cleanEmail,
        phone: String(fields.phone || "").trim(),
        college: String(fields.college || "").trim(),
        course: String(fields.course || "").trim(),
        age: 18,
        bio: `Student at ${String(fields.college || "University").trim()}.`,
        avatar: computeInitials(fields.name)
      };
      registry[cleanEmail] = { password: fields.password, profile };
      safeSet(LOCAL_REGISTRY_KEY, JSON.stringify(registry));
      const token = `local_session_${Date.now()}`;
      this.notifications = [{
        id: `notif_${Date.now()}`,
        title: "Welcome to CogniStudy AI",
        message: `Hi ${profile.name}! Your study workspace is ready.`,
        time: "Just now",
        read: false
      }];
      this.setSession(token, profile);
      this.persistLocalCache();
      return profile;
    }
  }

  async login(email, password) {
    try {
      const result = await this.request("/api/login", {
        method: "POST",
        body: JSON.stringify({ email, password })
      });
      this.setSession(result.token, result.profile);
      await this.loadFromApi();
      return result.profile;
    } catch (err) {
      if (!err.isBackendOffline) throw err;
      const registry = safeReadJson(LOCAL_REGISTRY_KEY, {});
      const cleanEmail = String(email || "").trim().toLowerCase();
      const account = registry[cleanEmail];
      if (!account || account.password !== password) {
        throw new Error("Email or password is incorrect.");
      }
      const token = `local_session_${Date.now()}`;
      this.setSession(token, account.profile);
      this.persistLocalCache();
      return account.profile;
    }
  }

  async demoLogin() {
    try {
      const demoAuth = await this.request("/api/auth/google", {
        method: "POST",
        body: JSON.stringify({
          email: "evaluator.student@college.edu",
          name: "Guest Student",
          uid: "demo-evaluator-id-2026"
        })
      });
      if (demoAuth && demoAuth.token) {
        this.setSession(demoAuth.token, demoAuth.profile);
        await this.loadFromApi();
        await this.seedDemoContentIfEmpty();
        return demoAuth.profile;
      }
    } catch (err) {
      if (!err.isBackendOffline) throw err;
    }
    const demoProfile = {
      name: "Guest Student",
      email: "evaluator.student@college.edu",
      phone: "",
      college: "Academic Demo Workspace",
      course: "Computer Science",
      age: 20,
      bio: "Instant demo student profile.",
      avatar: "GS"
    };
    this.setSession(`local_session_${Date.now()}`, demoProfile);
    this.persistLocalCache();
    await this.seedDemoContentIfEmpty();
    return demoProfile;
  }

  async seedDemoContentIfEmpty() {
    if (this.items.length > 0) return;

    const demoItems = [
      {
        id: "demo-note-photosynthesis",
        type: "note",
        title: "Photosynthesis & Cellular Respiration",
        category: "Biology",
        date: "Today",
        progress: 100,
        isFavorite: true,
        tags: ["Biology", "AI Notes", "Demo"],
        content: `
          <h2>Photosynthesis &amp; Cellular Respiration</h2>
          <p><strong>Core Concept:</strong> Photosynthesis converts light energy into chemical energy (glucose), while cellular respiration breaks down glucose to produce usable cellular energy (<strong>ATP</strong>).</p>
          <h3>1. Photosynthesis (Chloroplasts)</h3>
          <ul>
            <li><strong>Light-Dependent Reactions (Thylakoid Membrane):</strong> Splits H<sub>2</sub>O, releases O<sub>2</sub>, and produces ATP and NADPH.</li>
            <li><strong>Calvin Cycle (Stroma):</strong> Uses ATP, NADPH, and CO<sub>2</sub> to synthesize G3P / glucose.</li>
          </ul>
          <h3>2. Cellular Respiration (Mitochondria)</h3>
          <ul>
            <li><strong>Glycolysis (Cytoplasm):</strong> Splits glucose into 2 pyruvate molecules, yielding 2 net ATP and 2 NADH.</li>
            <li><strong>Krebs Cycle &amp; Oxidative Phosphorylation:</strong> Generates the majority of ATP (~30–32 ATP per glucose) via the electron transport chain with O<sub>2</sub> as final electron acceptor.</li>
          </ul>
        `.trim()
      },
      {
        id: "demo-fc-photosynthesis",
        type: "flashcards",
        title: "Photosynthesis & Cellular Respiration",
        category: "Biology",
        date: "Today",
        progress: 0,
        isFavorite: false,
        cardCount: 5,
        cards: [
          {
            question: "Where do the light-dependent reactions of photosynthesis take place?",
            answer: "In the thylakoid membranes of the chloroplast, producing ATP, NADPH, and O2."
          },
          {
            question: "What is the primary role of the Calvin Cycle?",
            answer: "Fixing atmospheric CO2 into organic sugars (G3P/glucose) in the stroma using ATP and NADPH."
          },
          {
            question: "What is the net ATP yield of glycolysis per molecule of glucose?",
            answer: "2 net ATP (along with 2 NADH and 2 pyruvate molecules) in the cytoplasm."
          },
          {
            question: "Which molecule acts as the final electron acceptor in aerobic cellular respiration?",
            answer: "Oxygen (O2), which combines with electrons and protons to form water (H2O)."
          },
          {
            question: "How are photosynthesis and cellular respiration complementary?",
            answer: "The products of photosynthesis (glucose and O2) are the reactants for cellular respiration, and vice versa (CO2 and H2O)."
          }
        ]
      },
      {
        id: "demo-mm-operating-systems",
        type: "mindmap",
        title: "Operating Systems Architecture",
        category: "Computer Science",
        date: "Today",
        progress: 100,
        isFavorite: true,
        nodeCount: 11,
        tags: ["Mind Map", "Computer Science"],
        rootNode: {
          title: "Operating Systems",
          notes: "Core OS architecture & resource management",
          children: [
            {
              title: "Process Management",
              children: [
                { title: "CPU Scheduling (FCFS, RR)", children: [] },
                { title: "Context Switching & Threads", children: [] }
              ]
            },
            {
              title: "Memory Management",
              children: [
                { title: "Virtual Memory & Paging", children: [] },
                { title: "Page Replacement (LRU)", children: [] }
              ]
            },
            {
              title: "Concurrency & Sync",
              children: [
                { title: "Mutexes & Semaphores", children: [] },
                { title: "Deadlock Prevention", children: [] }
              ]
            },
            {
              title: "Storage & I/O",
              children: [
                { title: "File Systems & Inodes", children: [] },
                { title: "Disk Scheduling & Buffering", children: [] }
              ]
            }
          ]
        }
      },
      {
        id: "demo-quiz-digital-logic",
        type: "quiz",
        title: "Digital Logic & Computer Architecture",
        category: "Computer Science",
        date: "Today",
        progress: 100,
        isFavorite: false,
        score: "Not attempted",
        questions: [
          {
            question: "Which logic gate outputs HIGH (1) only when all of its inputs are HIGH (1)?",
            options: ["OR gate", "AND gate", "XOR gate", "NAND gate"],
            correct: 1,
            explanation: "An AND gate produces a 1 output if and only if every input is 1."
          },
          {
            question: "What is the two's complement 8-bit binary representation of -5?",
            options: ["11111011", "10000101", "11111010", "00000101"],
            correct: 0,
            explanation: "+5 is 00000101; inverting bits gives 11111010 and adding 1 yields 11111011."
          },
          {
            question: "Which component holds the memory address of the next instruction to be fetched?",
            options: ["Accumulator (AC)", "Program Counter (PC)", "Instruction Register (IR)", "Arithmetic Logic Unit (ALU)"],
            correct: 1,
            explanation: "The Program Counter (PC) tracks the address of the next instruction in the fetch-decode-execute cycle."
          },
          {
            question: "Why is SRAM typically used for CPU caches instead of DRAM?",
            options: ["SRAM is cheaper per gigabyte", "SRAM is faster and needs no periodic refresh", "SRAM has higher storage density", "SRAM is non-volatile"],
            correct: 1,
            explanation: "SRAM uses flip-flops, making it much faster than capacitor-based DRAM and eliminating refresh cycles."
          }
        ]
      }
    ];

    for (const item of demoItems) {
      try {
        await this.saveItem(item);
      } catch (err) {
        console.warn("Unable to pre-seed demo item:", item.id, err);
      }
    }
  }

  async logout() {
    try {
      if (window.firebaseService) {
        await window.firebaseService.signOut();
      }
    } catch (_e) {}
    const token = this.getToken();
    if (token && !this.isLocalToken(token)) {
      try {
        await this.request("/api/logout", { method: "POST" });
      } catch (_error) {}
    }
    safeRemove(TOKEN_KEY);
    safeRemove(USER_CACHE_KEY);
    this.user = { ...EMPTY_USER };
  }

  getUser() {
    return { ...this.user };
  }

  getItems(type = "all") {
    if (type === "all") return [...this.items];
    if (type === "favorites") return this.items.filter((i) => i.isFavorite);
    return this.items.filter((i) => i.type === type);
  }

  getSyncQueue() {
    const queue = safeReadJson(SYNC_QUEUE_KEY, []);
    return Array.isArray(queue) ? queue : [];
  }

  getPendingSyncCount() {
    return this.getSyncQueue().length;
  }

  updateOfflineBannerText(bannerEl) {
    const banner = bannerEl || document.querySelector(".offline-banner");
    if (!banner) return;
    const pending = this.getPendingSyncCount();
    banner.textContent = pending > 0
      ? `You are offline (${pending} pending change${pending === 1 ? "" : "s"} will sync automatically when back online).`
      : "You are currently offline. Local study cache is active; server sync is paused.";
  }

  enqueueSyncOp(op) {
    const queue = this.getSyncQueue().filter((entry) => entry.id !== op.id);
    queue.push({ ...op, queuedAt: Date.now() });
    safeSet(SYNC_QUEUE_KEY, JSON.stringify(queue));
    this.updateOfflineBannerText();
  }

  async flushSyncQueue() {
    const queue = this.getSyncQueue();
    if (!queue.length || !this.isOnline) return 0;
    const token = await this.ensureBackendSession();
    if (!token || this.isLocalToken(token)) return 0;

    const remaining = [];
    let syncedCount = 0;

    for (const op of queue) {
      try {
        if (op.type === "save" && op.item) {
          const payload = this.stripClientMeta(op.item);
          const method = op.existsOnServer ? "PUT" : "POST";
          const url = op.existsOnServer ? `/api/items/${encodeURIComponent(op.id)}` : "/api/items";
          try {
            const result = await this.request(url, { method, body: JSON.stringify(payload) });
            if (result?.item) {
              this.items = [{ ...result.item, _synced: true }, ...this.items.filter((i) => i.id !== op.id)];
            }
          } catch (err) {
            if (err.status === 409) {
              const retry = await this.request(`/api/items/${encodeURIComponent(op.id)}`, {
                method: "PUT",
                body: JSON.stringify(payload)
              });
              if (retry?.item) {
                this.items = [{ ...retry.item, _synced: true }, ...this.items.filter((i) => i.id !== op.id)];
              }
            } else {
              throw err;
            }
          }
          syncedCount += 1;
        } else if (op.type === "delete") {
          try {
            await this.request(`/api/items/${encodeURIComponent(op.id)}`, { method: "DELETE" });
          } catch (err) {
            if (err.status !== 404) throw err;
          }
          syncedCount += 1;
        } else if (op.type === "favorite") {
          await this.request(`/api/items/${encodeURIComponent(op.id)}/favorite`, {
            method: "PATCH",
            body: JSON.stringify({ isFavorite: Boolean(op.isFavorite) })
          });
          syncedCount += 1;
        }
      } catch (_err) {
        remaining.push(op);
      }
    }

    safeSet(SYNC_QUEUE_KEY, JSON.stringify(remaining));
    this.persistLocalCache();
    this.updateOfflineBannerText();
    return syncedCount;
  }

  getItemById(id) {
    return this.items.find((i) => i.id === id);
  }

  async saveItem(item) {
    const cleanId = String(item.id || `${item.type || "item"}-${Date.now()}`).replace(/[^A-Za-z0-9_-]/g, "-");
    const prepared = this.stripClientMeta({
      ...item,
      id: cleanId,
      date: item.date || new Date().toLocaleDateString(),
      isFavorite: Boolean(item.isFavorite)
    });
    const existsOnServer = this.items.some((existing) => existing.id === cleanId && existing._synced);
    let saved = { ...prepared, _synced: false };

    const token = await this.ensureBackendSession();
    if (token && !this.isLocalToken(token) && this.isOnline) {
      try {
        const result = await this.request(existsOnServer ? `/api/items/${encodeURIComponent(cleanId)}` : "/api/items", {
          method: existsOnServer ? "PUT" : "POST",
          body: JSON.stringify(prepared)
        });
        saved = { ...result.item, _synced: true };
      } catch (err) {
        if (err.status === 409) {
          try {
            const retry = await this.request(`/api/items/${encodeURIComponent(cleanId)}`, {
              method: "PUT",
              body: JSON.stringify(prepared)
            });
            saved = { ...retry.item, _synced: true };
          } catch (_retryErr) {
            this.enqueueSyncOp({ type: "save", id: cleanId, item: prepared, existsOnServer });
          }
        } else {
          console.warn("Saved item in offline sync queue:", err);
          this.enqueueSyncOp({ type: "save", id: cleanId, item: prepared, existsOnServer });
        }
      }
    } else if (token && !this.isLocalToken(token)) {
      this.enqueueSyncOp({ type: "save", id: cleanId, item: prepared, existsOnServer });
    }

    this.items = [saved, ...this.items.filter((existing) => existing.id !== saved.id)];
    this.persistLocalCache();
    return saved;
  }

  async deleteItem(id) {
    const token = await this.ensureBackendSession();
    if (token && !this.isLocalToken(token) && this.isOnline) {
      try {
        await this.request(`/api/items/${encodeURIComponent(id)}`, { method: "DELETE" });
      } catch (err) {
        console.warn("Backend delete queued for sync:", err);
        this.enqueueSyncOp({ type: "delete", id });
      }
    } else if (token && !this.isLocalToken(token)) {
      this.enqueueSyncOp({ type: "delete", id });
    }
    this.items = this.items.filter((item) => item.id !== id);
    this.persistLocalCache();
  }

  async toggleFavorite(id) {
    const item = this.getItemById(id);
    if (!item) throw new Error("Study item was not found.");
    const newStatus = !item.isFavorite;
    const token = await this.ensureBackendSession();
    if (token && !this.isLocalToken(token) && this.isOnline) {
      try {
        const result = await this.request(`/api/items/${encodeURIComponent(id)}/favorite`, {
          method: "PATCH",
          body: JSON.stringify({ isFavorite: newStatus })
        });
        if (result && result.item) {
          item.isFavorite = result.item.isFavorite;
        }
      } catch (err) {
        console.warn("Backend favorite update queued for sync:", err);
        this.enqueueSyncOp({ type: "favorite", id, isFavorite: newStatus });
      }
    } else if (token && !this.isLocalToken(token)) {
      this.enqueueSyncOp({ type: "favorite", id, isFavorite: newStatus });
    }
    this.items = this.items.map((existing) => existing.id === id ? { ...existing, isFavorite: newStatus } : existing);
    this.persistLocalCache();
    return newStatus;
  }

  async renameItem(id, newTitle) {
    const item = this.getItemById(id);
    if (!item) throw new Error("Study item was not found.");
    return this.saveItem({ ...item, title: newTitle });
  }

  async duplicateItem(id) {
    const item = this.getItemById(id);
    if (item) {
      const copy = {
        ...item,
        id: `${item.type}-${Date.now()}`,
        title: `${item.title} (Copy)`,
        date: new Date().toLocaleDateString(),
        _synced: false
      };
      return this.saveItem(copy);
    }
    return null;
  }

  getNotifications() {
    return [...this.notifications];
  }

  async markNotificationsRead() {
    const token = await this.ensureBackendSession();
    if (token && !this.isLocalToken(token)) {
      try {
        const result = await this.request("/api/notifications/read", { method: "PATCH" });
        this.notifications = result.notifications;
        this.persistLocalCache();
        return;
      } catch (_err) {}
    }
    this.notifications = this.notifications.map((n) => ({ ...n, read: true }));
    this.persistLocalCache();
  }

  getActivities() {
    return [...this.activities];
  }

  async addActivity(activity) {
    let saved = {
      ...activity,
      id: activity.id || `act-${Date.now()}`,
      date: activity.date || new Date().toLocaleDateString()
    };
    const token = await this.ensureBackendSession();
    if (token && !this.isLocalToken(token)) {
      try {
        const result = await this.request("/api/activities", {
          method: "POST",
          body: JSON.stringify(activity)
        });
        saved = result.activity;
      } catch (_err) {}
    }

    this.activities = [saved, ...this.activities].slice(0, 50);
    this.persistLocalCache();
    return saved;
  }

  async deleteActivity(id) {
    const token = await this.ensureBackendSession();
    if (token && !this.isLocalToken(token)) {
      try {
        await this.request(`/api/activities/${encodeURIComponent(id)}`, { method: "DELETE" });
      } catch (_err) {}
    }
    this.activities = this.activities.filter((activity) => activity.id !== id);
    this.persistLocalCache();
  }

  async saveProfile(profile) {
    const token = await this.ensureBackendSession();
    if (token && !this.isLocalToken(token)) {
      try {
        const result = await this.request("/api/profile", {
          method: "PUT",
          body: JSON.stringify(profile)
        });
        this.user = { ...this.user, ...result.profile, isLoggedIn: true };
        this.persistLocalCache();
        return this.getUser();
      } catch (_err) {}
    }
    this.user = { ...this.user, ...profile };
    this.persistLocalCache();
    return this.getUser();
  }

  shouldFallbackToLocalAi(err) {
    if (!err) return true;
    if (err.isBackendOffline) return true;
    const fallbackCodes = new Set([
      "GEMINI_NOT_CONFIGURED",
      "GEMINI_PERMISSION_DENIED",
      "GEMINI_PROVIDER_ERROR",
      "GEMINI_EMPTY_RESPONSE",
      "RATE_LIMITED",
    ]);
    if (err.code && fallbackCodes.has(err.code)) return true;
    if (err.status === 403 || err.status === 429 || (err.status && err.status >= 500)) return true;
    const msg = String(err.message || "");
    if (/PERMISSION_DENIED|GEMINI_NOT_CONFIGURED|free tier is not available|quota|403/i.test(msg)) return true;
    return false;
  }

  async summarizeNotes(text, options = {}) {
    const trimmed = String(text || "").trim();
    if (trimmed.length < 20) {
      throw new Error("Please enter at least 20 characters of study material to summarize.");
    }
    try {
      const result = await this.request("/api/summarize", {
        method: "POST",
        body: JSON.stringify({
          text: trimmed.slice(0, 25000),
          length: options.length || "medium",
          difficulty: options.difficulty || "intermediate",
          style: options.style || "detailed",
          focus: options.focus || "standard",
          language: options.language || "standard",
          includeQuestions: Boolean(options.includeQuestions)
        })
      });
      if (result && result.summary) {
        this.lastAiProvider = "gemini";
        return result.summary;
      }
    } catch (err) {
      if (!this.shouldFallbackToLocalAi(err)) throw err;
      console.warn("Backend summarize fallback:", err);
    }
    this.lastAiProvider = "local";
    return this.synthesizeClientSummary(trimmed, options);
  }

  synthesizeClientSummary(text, options = {}) {
    const clean = text.replace(/\[\d+\]/g, "").replace(/\s+/g, " ").trim();
    const sentences = clean.match(/[^.!?]+[.!?]+/g)?.map((s) => s.trim()).filter((s) => s.length > 25) || [clean];
    const limit = options.length === "short" ? 4 : options.length === "comprehensive" ? 10 : 6;
    const selected = sentences.slice(0, limit);
    const words = clean.match(/\b[A-Z][a-zA-Z-]{3,}\b/g) || [];
    const keyTerms = [...new Set(words)].slice(0, 8);
    const questionBlock = options.includeQuestions
      ? `\n\n### Self-Check Practice Questions\n` +
        `1. What is the primary mechanism or thesis described in "${selected[0]?.slice(0, 70) || "this topic"}"?\n` +
        `2. How do **${keyTerms[0] || "the core concepts"}** and **${keyTerms[1] || "supporting details"}** relate to each other?\n` +
        `3. Summarize the main takeaway in your own words without looking at your notes.`
      : "";

    if (options.focus === "cornell") {
      const cues = selected.slice(0, 4).map((s, idx) => `- **Cue ${idx + 1}:** What explains *${s.split(" ").slice(0, 5).join(" ")}...*?`);
      return `## Cornell Study Notes\n\n` +
        `### Cue Questions\n` + cues.join("\n") +
        `\n\n### Detailed Notes\n` + selected.map((s) => `- ${s}`).join("\n") +
        `\n\n### Bottom-Line Summary\n${selected.slice(0, 2).join(" ")}` +
        questionBlock;
    }

    if (options.focus === "qa") {
      const qaPairs = selected.slice(0, 5).map((s, idx) => {
        const term = keyTerms[idx] || `Concept ${idx + 1}`;
        return `**Q${idx + 1}: What should you know about ${term}?**\n- ${s}`;
      });
      return `## Question & Answer Study Guide\n\n` + qaPairs.join("\n\n") + questionBlock;
    }

    if (options.focus === "terms") {
      const termLines = keyTerms.length
        ? keyTerms.map((t, i) => `- **${t}**: ${selected[i % selected.length] || "Key concept highlighted in the study material."}`)
        : selected.slice(0, 5).map((s, i) => `- **Key Point ${i + 1}**: ${s}`);
      return `## Key Terms & Definitions\n\n` + termLines.join("\n") + questionBlock;
    }

    if (options.focus === "steps") {
      return `## Step-by-Step Breakdown\n\n` +
        selected.map((s, idx) => `${idx + 1}. ${s}`).join("\n") +
        (keyTerms.length ? `\n\n### Key Terms\n- **${keyTerms.join("** • **")}**` : "") +
        questionBlock;
    }

    if (options.style === "bulleted") {
      return `## Key Study Summary\n\n` +
        selected.map((s) => `- ${s}`).join("\n") +
        (keyTerms.length ? `\n\n### Core Terms\n- **${keyTerms.join("** • **")}**` : "") +
        questionBlock;
    }
    if (options.style === "cheatsheet") {
      return `## Rapid-Recall Exam Cheatsheet\n\n` +
        `### Core Takeaways\n` +
        selected.slice(0, 5).map((s) => `- ${s}`).join("\n") +
        (keyTerms.length ? `\n\n### High-Yield Vocabulary\n` + keyTerms.map((t) => `- **${t}**: Essential concept from source text.`).join("\n") : "") +
        questionBlock;
    }
    return `## Executive Overview\n\n${selected.slice(0, 2).join(" ")}\n\n` +
      `### Key Concepts & Points\n` +
      selected.slice(2).map((s) => `- ${s}`).join("\n") +
      (keyTerms.length ? `\n\n### Essential Terminology\n- **${keyTerms.join("**, **")}**` : "") +
      questionBlock;
  }

  async generateFlashcards(topic, count, difficulty, sourceText) {
    const cardCount = Math.min(Math.max(Number(count) || 6, 1), 10);
    try {
      const result = await this.request("/api/flashcards/generate", {
        method: "POST",
        body: JSON.stringify({
          topic: String(topic || "Study Topic").trim(),
          count: cardCount,
          difficulty: difficulty || "medium",
          sourceText: sourceText ? String(sourceText).slice(0, 25000) : undefined
        })
      });
      if (result && Array.isArray(result.cards) && result.cards.length > 0) {
        this.lastAiProvider = "gemini";
        return result.cards.map((c, idx) => ({
          id: c.id || `card_${Date.now()}_${idx}`,
          question: String(c.question || c.front || `Concept ${idx + 1}: ${topic}`),
          answer: String(c.answer || c.back || "Review study notes for details.")
        }));
      }
    } catch (err) {
      if (!this.shouldFallbackToLocalAi(err)) throw err;
      console.warn("Flashcard generation fallback active:", err);
    }
    this.lastAiProvider = "local";
    return this.synthesizeClientFlashcards(topic, cardCount, difficulty, sourceText);
  }

  async generateQuiz(topic, count, difficulty = "medium", sourceText = "") {
    const qCount = Math.min(Math.max(Number(count) || 5, 1), 20);
    try {
      const result = await this.request("/api/quiz/generate", {
        method: "POST",
        body: JSON.stringify({
          topic: String(topic || "General Knowledge").trim(),
          count: qCount,
          difficulty: difficulty || "medium",
          sourceText: sourceText ? String(sourceText).slice(0, 25000) : undefined
        })
      });
      if (result && Array.isArray(result.questions) && result.questions.length > 0) {
        this.lastAiProvider = "gemini";
        return result.questions.map((q, idx) => ({
          id: q.id || `q_${Date.now()}_${idx}`,
          question: String(q.question || ""),
          options: Array.isArray(q.options) ? q.options.map(String) : ["Option A", "Option B", "Option C", "Option D"],
          correct: typeof q.correct === "number" ? q.correct : (typeof q.answer === "number" ? q.answer : 0),
          explanation: String(q.explanation || "Review the core principles for this topic.")
        }));
      }
    } catch (err) {
      if (!this.shouldFallbackToLocalAi(err)) throw err;
      console.warn("Quiz generation fallback active:", err);
    }
    this.lastAiProvider = "local";
    return this.synthesizeClientQuiz(topic, qCount, difficulty, sourceText);
  }

  async transformNotes(text, action) {
    try {
      const result = await this.request("/api/ai/transform", {
        method: "POST",
        body: JSON.stringify({ text: String(text || "").slice(0, 25000), action })
      });
      if (result && result.transformed) {
        this.lastAiProvider = "gemini";
        return result.transformed;
      }
    } catch (err) {
      if (!this.shouldFallbackToLocalAi(err)) throw err;
      console.warn("Transform fallback active:", err);
    }
    this.lastAiProvider = "local";
    return this.synthesizeClientTransform(text, action);
  }

  async generateMindMap(topic, text = "", depth = 3) {
    try {
      const result = await this.request("/api/mindmap/generate", {
        method: "POST",
        body: JSON.stringify({
          topic: topic ? String(topic).trim() : undefined,
          text: text ? String(text).slice(0, 35000) : undefined,
          depth: Number(depth) || 3
        })
      });
      if (result && result.mindmap) {
        this.lastAiProvider = "gemini";
        return result.mindmap;
      }
    } catch (err) {
      if (!this.shouldFallbackToLocalAi(err)) throw err;
      console.warn("Mind map fallback active:", err);
    }
    this.lastAiProvider = "local";
    return this.synthesizeClientMindMap(topic, text, depth);
  }

  synthesizeClientMindMap(topic, text = "", depth = 3) {
    const mainTitle = (topic?.trim() || "Concept Architecture").slice(0, 60);
    const content = (text || "").trim();

    if (!content) {
      return {
        title: mainTitle,
        notes: `Structured conceptual hierarchy for ${mainTitle}`,
        children: [
          {
            title: "Core Fundamentals",
            children: [
              { title: `Definition of ${mainTitle}`, children: [{ title: "Primary principles", children: [] }] },
              { title: "Key Terminology", children: [{ title: "Essential vocabulary", children: [] }] }
            ]
          },
          {
            title: "Structure & Mechanisms",
            children: [
              { title: "Primary Components", children: [{ title: "Core building blocks", children: [] }] },
              { title: "Key Processes", children: [{ title: "Cause & effect flow", children: [] }] }
            ]
          },
          {
            title: "Context & Significance",
            children: [
              { title: "Practical Applications", children: [{ title: "Real-world impact", children: [] }] },
              { title: "Exam Takeaways", children: [{ title: "High-yield facts", children: [] }] }
            ]
          }
        ]
      };
    }

    const lines = content.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    const sections = [];
    let currentSection = null;

    for (const line of lines) {
      const isHeader = /^(\d+[\.\)]\s*|#{1,4}\s+|[A-Z\s]{4,}:|[A-Z][a-zA-Z\s]{2,25}:)/.test(line);
      const isBullet = /^[-*•–]\s*/.test(line);

      if (isHeader) {
        const cleanTitle = line.replace(/^(\d+[\.\)]\s*|#{1,4}\s+|:\s*)/g, "").replace(/:$/, "").trim();
        if (cleanTitle.length > 1) {
          currentSection = { title: cleanTitle.slice(0, 45), items: [] };
          sections.push(currentSection);
        }
      } else if (currentSection && isBullet) {
        const cleanItem = line.replace(/^[-*•–]\s*/, "").trim();
        if (cleanItem) currentSection.items.push(cleanItem.slice(0, 50));
      } else if (!currentSection) {
        currentSection = { title: line.slice(0, 40), items: [] };
        sections.push(currentSection);
      } else if (currentSection.items.length < 5) {
        currentSection.items.push(line.slice(0, 50));
      }
    }

    const primaryBranches = (sections.length > 0 ? sections : [{ title: "Core Concepts", items: [content.slice(0, 50)] }])
      .slice(0, 6)
      .map((sec) => ({
        title: sec.title,
        children: (sec.items.length > 0 ? sec.items.slice(0, 4) : ["High-yield takeaway", "Key concept"])
          .map((item) => ({
            title: item,
            children: depth > 3 ? [{ title: "Detail & application", children: [] }] : []
          }))
      }));

    return {
      title: mainTitle,
      notes: `Extracted mind map structure synthesized from notes`,
      children: primaryBranches
    };
  }

  async askAssistant(message, context = "", history = []) {
    const cleanHistory = Array.isArray(history)
      ? history
          .filter((m) => m && typeof m.content === "string" && m.content.trim().length > 0)
          .slice(-20)
          .map((m) => ({
            role: m.role === "user" ? "user" : "assistant",
            content: m.content.slice(0, 10000)
          }))
      : [];

    const payload = JSON.stringify({
      message: String(message || "").trim(),
      context: context ? String(context).slice(0, 35000) : undefined,
      history: cleanHistory.length ? cleanHistory : undefined
    });

    let lastError = null;
    for (let attempt = 0; attempt < 2; attempt++) {
      const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
      const timer = controller ? setTimeout(() => controller.abort(), 25_000) : null;
      try {
        const result = await this.request("/api/ai/chat", {
          method: "POST",
          body: payload,
          ...(controller ? { signal: controller.signal } : {})
        });
        if (result && typeof result.reply === "string" && result.reply.trim()) {
          this.lastAiProvider = "gemini";
          return result.reply.trim();
        }
        lastError = new Error("The AI assistant returned an empty reply. Please try asking again.");
      } catch (err) {
        lastError = err;
        if (this.shouldFallbackToLocalAi(err)) {
          console.warn("AI chat fallback active:", err);
          this.lastAiProvider = "local";
          return this.synthesizeTutorResponse(message, context);
        }
        if (err.status && err.status >= 400 && err.status < 500 && !err.isBackendOffline) {
          throw err;
        }
        if (attempt === 0 && !err.isBackendOffline) {
          await new Promise((r) => setTimeout(r, 400));
          continue;
        }
        break;
      } finally {
        if (timer) clearTimeout(timer);
      }
    }

    if (this.shouldFallbackToLocalAi(lastError)) {
      this.lastAiProvider = "local";
      return this.synthesizeTutorResponse(message, context);
    }
    throw lastError || new Error("Unable to receive a response from the AI assistant. Please try again.");
  }

  synthesizeTutorResponse(message, context = "") {
    const q = String(message || "").trim();
    const lowerQ = q.toLowerCase();
    const notes = String(context || "").trim();
    const cleanedTopic = q
      .replace(/^(what is|what are|explain|summarize|tell me about|how does|how do|why is|define|please|create|generate|give me)\s+/i, "")
      .replace(/[?!.]+$/, "")
      .trim() || "your study topic";

    if (lowerQ.includes("practice question") || lowerQ.includes("quiz")) {
      const subject = notes ? notes.split(/\n/)[0].replace(/^Current Study Topic:\s*/i, "").slice(0, 60) : cleanedTopic;
      const sampleQuiz = this.synthesizeClientQuiz(subject, 3, "medium", notes);
      return `### 🧠 3 Active-Recall Practice Questions\n\n` +
        sampleQuiz.map((item, idx) =>
          `**Q${idx + 1}. ${item.question}**\n` +
          item.options.map((opt, oIdx) => `- ${String.fromCharCode(65 + oIdx)}) ${opt}`).join("\n") +
          `\n- **Answer:** ${String.fromCharCode(65 + item.correct)} — *${item.explanation}*`
        ).join("\n\n");
    }

    if (lowerQ.includes("eli5") || lowerQ.includes("simple") || lowerQ.includes("analogy")) {
      if (notes && notes.length > 40) {
        const simplified = this.synthesizeClientTransform(notes, "simplify");
        return `${simplified}\n\n💡 **Intuitive Analogy:** Think of these concepts like building blocks—mastering the core definition first makes every connected branch fit into place naturally.`;
      }
      return `### 💡 Simple Explanation: ${cleanedTopic}\n\n` +
        `- **In plain words:** **${cleanedTopic}** is best understood by breaking it down into *what it is*, *why it matters*, and *how it works in everyday life*.\n` +
        `- **Real-world analogy:** Imagine organizing a library—instead of memorizing every page randomly, **${cleanedTopic}** gives you clear categories and rules so everything connects logically.\n` +
        `- **Quick check:** Try explaining **${cleanedTopic}** out loud in two sentences without looking at your notes!`;
    }

    if (lowerQ.includes("exam") || lowerQ.includes("high-yield") || lowerQ.includes("formula")) {
      if (notes && notes.length > 40) {
        const cheat = this.synthesizeClientSummary(notes, { length: "medium", style: "cheatsheet" });
        return `${cheat}\n\n🎯 **Exam Strategy:** Focus on contrasting definitions and cause-and-effect steps during rapid revision.`;
      }
      return `### 🎯 High-Yield Exam Key Points: ${cleanedTopic}\n\n` +
        `- **Must-Know Definitions:** Be ready to define **${cleanedTopic}** concisely in the first sentence of any written answer.\n` +
        `- **Core Comparisons:** Examiners frequently test how **${cleanedTopic}** differs from closely related concepts.\n` +
        `- **Common Pitfall:** Avoid vague statements—always anchor your explanation with at least one concrete example or mechanism.`;
    }

    if (notes && notes.length > 30) {
      const summary = this.synthesizeClientSummary(notes, { length: "medium", style: "bulleted" });
      return `🎓 **CogniStudy AI Tutor (Notes Analysis):**\n\n${summary}\n\n💡 **Next Step:** Click **Insert into Notes** or convert these points into **Flashcards** / **Quiz** for active recall!`;
    }

    return `🎓 **CogniStudy AI Tutor — ${cleanedTopic}**\n\n` +
      `- **Core Overview:** **${cleanedTopic}** centers on foundational principles, key terminology, and structured relationships within the subject.\n` +
      `- **How to Master It:** Break **${cleanedTopic}** into 3–4 main subtopics, connect cause-and-effect mechanisms, and anchor each with a concrete example.\n` +
      `- **Active Recall Prompt:** Can you list the top 3 takeaways of **${cleanedTopic}** from memory?\n\n` +
      `*Tip: Paste lecture notes on the page and keep "Attach notes context" checked for direct analysis of your material.*`;
  }

  synthesizeClientQuiz(topic, count = 5, difficulty = "medium", sourceText = "") {
    const t = String(topic || "Academic Studies").trim();
    const questions = [];
    const sentences = String(sourceText || "")
      .replace(/\[\d+\]/g, "")
      .match(/[^.!?]+[.!?]+/g)
      ?.map((s) => s.trim())
      .filter((s) => s.length > 35) || [];

    if (sentences.length >= 2) {
      for (let i = 0; i < count; i++) {
        const fact = sentences[i % sentences.length];
        const correctIdx = i % 4;
        const distractors = [
          `It is completely unrelated to ${t} and never occurs in practice.`,
          `It reverses all primary assumptions described in the study text.`,
          `It applies exclusively outside the scope of ${t}.`
        ];
        const options = [...distractors];
        options.splice(correctIdx, 0, fact.slice(0, 140));
        questions.push({
          id: `q_${Date.now()}_${i}`,
          question: `Based on your study material on ${t}, which statement is accurate?`,
          options,
          correct: correctIdx,
          explanation: `From your notes: ${fact}`
        });
      }
      return questions;
    }

    const templates = [
      {
        question: `Which study approach best establishes a comprehensive understanding of ${t}?`,
        options: [
          `Analyzing foundational definitions, core facts, historical/scientific context, and real-world examples of ${t}`,
          `Ignoring primary sources and skipping foundational terminology`,
          `Memorizing isolated words without understanding context`,
          `Focusing only on unrelated subjects`
        ],
        correct: 0,
        explanation: `Mastering ${t} starts with connecting core definitions, context, and concrete examples.`
      },
      {
        question: `When preparing for an examination on ${t}, what should be prioritized first?`,
        options: [
          `Unverified trivia with no connection to the syllabus`,
          `Primary themes, key classifications, timeline/mechanisms, and major takeaways of ${t}`,
          `Skipping review of core concepts`,
          `Avoiding practice questions altogether`
        ],
        correct: 1,
        explanation: `High-yield exam preparation on ${t} focuses on major themes, classifications, and verified facts.`
      },
      {
        question: `How can complex subtopics within ${t} be organized most effectively for revision?`,
        options: [
          `Into a structured hierarchy linking main branches to supporting facts and examples`,
          `As a single unformatted paragraph without headings`,
          `By discarding definitions and key dates/formulas`,
          `Without any logical grouping`
        ],
        correct: 0,
        explanation: `Hierarchical organization (such as mind maps and structured notes) boosts recall of ${t}.`
      },
      {
        question: `Which active recall method is most effective for retaining key facts about ${t}?`,
        options: [
          `Passively skimming headings once before the test`,
          `Self-testing with targeted questions, flashcards, and explaining ${t} in your own words`,
          `Reading without taking any notes or testing comprehension`,
          `Cramming without reviewing explanations`
        ],
        correct: 1,
        explanation: `Active retrieval practice and self-explanation significantly strengthen long-term memory of ${t}.`
      },
      {
        question: `When evaluating an analytical question about ${t}, what strengthens your answer most?`,
        options: [
          `Vague generalizations without supporting evidence`,
          `Repeating the question prompt word-for-word`,
          `Clear thesis statements backed by accurate terminology and specific examples from ${t}`,
          `Omitting key definitions`
        ],
        correct: 2,
        explanation: `Strong academic answers on ${t} combine precise terminology with concrete supporting evidence.`
      }
    ];

    for (let i = 0; i < count; i++) {
      const tpl = templates[i % templates.length];
      questions.push({
        id: `q_${Date.now()}_${i}`,
        question: tpl.question,
        options: [...tpl.options],
        correct: tpl.correct,
        explanation: tpl.explanation
      });
    }
    return questions;
  }

  synthesizeClientFlashcards(topic, count = 6, difficulty = "medium", sourceText = "") {
    const t = String(topic || "Academic Studies").trim();
    const cards = [];
    const sentences = String(sourceText || "")
      .replace(/\[\d+\]/g, "")
      .match(/[^.!?]+[.!?]+/g)
      ?.map((s) => s.trim())
      .filter((s) => s.length > 30) || [];

    if (sentences.length >= 2) {
      for (let i = 0; i < count; i++) {
        const s = sentences[i % sentences.length];
        cards.push({
          id: `card_${Date.now()}_${i}`,
          question: `Key Point ${i + 1} (${t}): What important takeaway is highlighted in this section?`,
          answer: s
        });
      }
      return cards;
    }

    const concepts = [
      { question: `Core Overview: What is the central focus of ${t}?`, answer: `${t} encompasses foundational principles, key terminology, and real-world applications essential for mastering the subject.` },
      { question: `Key Components: What are the primary building blocks studied in ${t}?`, answer: `Core definitions, classification frameworks, cause-and-effect relationships, and practical examples within ${t}.` },
      { question: `Analytical Focus: How do main concepts in ${t} connect to one another?`, answer: `Foundational principles establish the rules and context that govern advanced mechanisms and real-world outcomes in ${t}.` },
      { question: `Common Exam Pitfall: What should you watch out for when answering questions on ${t}?`, answer: `Distinguish closely related terms carefully and support claims with specific evidence or examples from ${t}.` },
      { question: `Practical Significance: Why is ${t} important in academic and real-world contexts?`, answer: `Understanding ${t} enables informed analysis, problem-solving, and application across related domains.` },
      { question: `Active Recall Check: How would you summarize ${t} in 2 concise sentences?`, answer: `State the core definition of ${t} first, then highlight its primary mechanism or significance with one concrete example.` }
    ];

    for (let i = 0; i < count; i++) {
      const c = concepts[i % concepts.length];
      cards.push({
        id: `card_${Date.now()}_${i}`,
        question: c.question,
        answer: c.answer
      });
    }
    return cards;
  }

  synthesizeClientTransform(text, action) {
    const raw = String(text || "").trim();
    if (!raw) return "";
    const sentences = raw.match(/[^.!?]+[.!?]+/g)?.map((s) => s.trim()).filter(Boolean) || [raw];

    if (action === "shorten") {
      return `### Concise Summary\n\n` + sentences.slice(0, Math.max(2, Math.ceil(sentences.length * 0.35))).map((s) => `- ${s}`).join("\n");
    }
    if (action === "expand") {
      return `### Detailed Study Breakdown\n\n${raw}\n\n### Study Context & Review Takeaways\n- Review how each concept above connects to foundational definitions.\n- Identify concrete examples and test recall using Flashcards or Quiz mode.`;
    }
    if (action === "bullets" || action === "bullet-points") {
      return sentences.map((s) => `- ${s.replace(/^[-•*]\s*/, "")}`).join("\n");
    }
    if (action === "simplify" || action === "eli5") {
      return `### Simplified Explanation\n\nIn simple terms:\n\n` + sentences.slice(0, 5).map((s) => `- ${s}`).join("\n");
    }
    if (action === "rephrase") {
      return `### Academic Revision Notes\n\n` + sentences.map((s) => s.trim()).join(" ");
    }
    if (action === "key-takeaways") {
      return this.synthesizeClientSummary(raw, { length: "short", style: "bulleted" });
    }
    if (action === "key-terms") {
      return this.synthesizeClientSummary(raw, { focus: "terms", length: "medium" });
    }
    if (action === "cornell-cues") {
      return this.synthesizeClientSummary(raw, { focus: "cornell", length: "medium" });
    }
    if (action === "checklist") {
      return `### Study Revision Checklist\n\n` + sentences.slice(0, 8).map((s) => `- [ ] Review: ${s}`).join("\n");
    }
    return raw;
  }

  getStats() {
    const items = this.getItems();
    const notesCount = items.filter((i) => i.type === "note").length;
    const flashcardsCount = items.filter((i) => i.type === "flashcards").length;
    const quizzesCount = items.filter((i) => i.type === "quiz").length;
    const mindmapsCount = items.filter((i) => i.type === "mindmap").length;
    return {
      notesCount,
      flashcardsCount,
      quizzesCount,
      mindmapsCount,
      studyProgress: Math.min(100, Math.round(notesCount * 25 + flashcardsCount * 20 + quizzesCount * 20 + mindmapsCount * 20))
    };
  }

  generateGoogleCalendarUrl(title, details, durationMinutes = 45) {
    const start = new Date(Date.now() + 60 * 60 * 1000);
    const end = new Date(start.getTime() + durationMinutes * 60 * 1000);
    const formatDate = (d) => d.toISOString().replace(/-|:|\.\d\d\d/g, "");
    const dates = `${formatDate(start)}/${formatDate(end)}`;
    const url = new URL("https://calendar.google.com/calendar/render");
    url.searchParams.set("action", "TEMPLATE");
    url.searchParams.set("text", `[Study Session] ${title}`);
    url.searchParams.set("details", `${details}\n\nPrepared with CogniStudy AI`);
    url.searchParams.set("dates", dates);
    return url.toString();
  }
}

window.store = new StudyStore();
