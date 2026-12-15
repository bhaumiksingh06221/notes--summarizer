import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { authHeaders, json, signup, startTestServer } from "./helpers.js";

let baseUrl: string;
let close: () => Promise<void>;

before(async () => {
  ({ baseUrl, close } = await startTestServer());
});

after(async () => close());

test("health is public and protected endpoints require a session", async () => {
  const health = await json(baseUrl, "/api/health");
  assert.equal(health.status, 200);
  assert.equal(health.data.storage, "in-memory-per-student");
  assert.equal((await json(baseUrl, "/api/bootstrap")).status, 401);
});

test("students can sign up, log in, and log out", async () => {
  const created = await signup(baseUrl, "Riya Sharma", "riya@college.edu");
  assert.equal(created.status, 201);
  assert.equal(created.data.profile.name, "Riya Sharma");
  assert.equal(created.data.profile.college, "City Engineering College");

  const duplicate = await signup(baseUrl, "Riya Sharma", "riya@college.edu");
  assert.equal(duplicate.status, 409);

  const badLogin = await json(baseUrl, "/api/login", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email: "riya@college.edu", password: "wrongpass" }),
  });
  assert.equal(badLogin.status, 401);

  const login = await json(baseUrl, "/api/login", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email: "RIYA@COLLEGE.EDU", password: "student12" }),
  });
  assert.equal(login.status, 200);
  assert.equal((await json(baseUrl, "/api/bootstrap", { headers: authHeaders(login.data.token) })).status, 200);

  const logout = await json(baseUrl, "/api/logout", {
    method: "POST",
    headers: authHeaders(login.data.token),
  });
  assert.equal(logout.status, 204);
  assert.equal((await json(baseUrl, "/api/bootstrap", { headers: authHeaders(login.data.token) })).status, 401);
});

test("google authentication creates student account and returns valid session token", async () => {
  const googleAuth = await json(baseUrl, "/api/auth/google", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      email: "sam@google.com",
      name: "Sam Altman",
      uid: "google-uid-12345",
    }),
  });
  assert.equal(googleAuth.status, 200);
  assert.ok(googleAuth.data.token);
  assert.equal(googleAuth.data.profile.email, "sam@google.com");

  // Verify access with the generated session token
  const bootstrap = await json(baseUrl, "/api/bootstrap", {
    headers: authHeaders(googleAuth.data.token),
  });
  assert.equal(bootstrap.status, 200);
  assert.equal(bootstrap.data.profile.name, "Sam Altman");
});

test("google authentication protects password-authenticated accounts from takeover", async () => {
  // riya@college.edu was created with password 'student12' earlier
  const takeoverAttempt = await json(baseUrl, "/api/auth/google", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      email: "riya@college.edu",
      name: "Attacker Impersonator",
      uid: "attacker-fake-uid",
    }),
  });
  assert.equal(takeoverAttempt.status, 409);
  assert.equal(takeoverAttempt.data.code, "ACCOUNT_EXISTS_PASSWORD");
});

test("google auth config endpoint reflects GOOGLE_CLIENT_ID", async () => {
  const previous = process.env.GOOGLE_CLIENT_ID;
  try {
    delete process.env.GOOGLE_CLIENT_ID;
    const unconfigured = await json(baseUrl, "/api/auth/google/config");
    assert.equal(unconfigured.status, 200);
    assert.deepEqual(unconfigured.data, { configured: false, clientId: null });

    process.env.GOOGLE_CLIENT_ID = "test-client-id.apps.googleusercontent.com";
    const configured = await json(baseUrl, "/api/auth/google/config");
    assert.equal(configured.status, 200);
    assert.deepEqual(configured.data, {
      configured: true,
      clientId: "test-client-id.apps.googleusercontent.com",
    });
  } finally {
    if (previous === undefined) {
      delete process.env.GOOGLE_CLIENT_ID;
    } else {
      process.env.GOOGLE_CLIENT_ID = previous;
    }
  }
});

test("google authentication logs in an existing Google student", async () => {
  const existingLogin = await json(baseUrl, "/api/auth/google", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      email: "sam@google.com",
      name: "Sam Altman",
      uid: "google-uid-12345",
    }),
  });
  assert.equal(existingLogin.status, 200);
  assert.equal(existingLogin.data.isNewUser, false);
  assert.ok(existingLogin.data.token);
  assert.equal(existingLogin.data.profile.email, "sam@google.com");
});

test("google authentication verifies idToken/credential via tokeninfo", async () => {
  const realFetch = globalThis.fetch;
  const previousClientId = process.env.GOOGLE_CLIENT_ID;
  process.env.GOOGLE_CLIENT_ID = "my-client-id.apps.googleusercontent.com";

  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    if (url.startsWith("https://oauth2.googleapis.com/tokeninfo")) {
      const parsed = new URL(url);
      const token = parsed.searchParams.get("id_token");
      if (token === "valid-new-user-token") {
        return new Response(
          JSON.stringify({
            sub: "google-sub-999",
            email: "maya.lin@gmail.com",
            email_verified: "true",
            name: "Maya Lin",
            aud: "my-client-id.apps.googleusercontent.com",
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }
      if (token === "valid-existing-password-user-token") {
        return new Response(
          JSON.stringify({
            sub: "google-sub-riya",
            email: "riya@college.edu",
            email_verified: true,
            name: "Riya Sharma",
            aud: "my-client-id.apps.googleusercontent.com",
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }
      if (token === "wrong-aud-token") {
        return new Response(
          JSON.stringify({
            sub: "google-sub-other",
            email: "other@gmail.com",
            email_verified: "true",
            aud: "other-client-id.apps.googleusercontent.com",
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }
      if (token === "unverified-email-token") {
        return new Response(
          JSON.stringify({
            sub: "google-sub-unverified",
            email: "unverified@gmail.com",
            email_verified: "false",
            aud: "my-client-id.apps.googleusercontent.com",
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }
      return new Response(JSON.stringify({ error_description: "Invalid Value" }), { status: 400 });
    }
    return realFetch(input, init);
  }) as typeof fetch;

  try {
    const created = await json(baseUrl, "/api/auth/google", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ credential: "valid-new-user-token" }),
    });
    assert.equal(created.status, 200);
    assert.equal(created.data.isNewUser, true);
    assert.equal(created.data.profile.email, "maya.lin@gmail.com");
    assert.equal(created.data.profile.name, "Maya Lin");
    assert.ok(created.data.token);

    const existingPasswordUser = await json(baseUrl, "/api/auth/google", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ idToken: "valid-existing-password-user-token" }),
    });
    assert.equal(existingPasswordUser.status, 200);
    assert.equal(existingPasswordUser.data.isNewUser, false);
    assert.equal(existingPasswordUser.data.profile.email, "riya@college.edu");

    const wrongAud = await json(baseUrl, "/api/auth/google", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ credential: "wrong-aud-token" }),
    });
    assert.equal(wrongAud.status, 401);
    assert.equal(wrongAud.data.code, "INVALID_GOOGLE_TOKEN");

    const unverified = await json(baseUrl, "/api/auth/google", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ credential: "unverified-email-token" }),
    });
    assert.equal(unverified.status, 401);
    assert.equal(unverified.data.code, "GOOGLE_EMAIL_UNVERIFIED");

    const invalid = await json(baseUrl, "/api/auth/google", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ credential: "expired-or-bad-token" }),
    });
    assert.equal(invalid.status, 401);
    assert.equal(invalid.data.code, "INVALID_GOOGLE_TOKEN");
  } finally {
    globalThis.fetch = realFetch;
    if (previousClientId === undefined) {
      delete process.env.GOOGLE_CLIENT_ID;
    } else {
      process.env.GOOGLE_CLIENT_ID = previousClientId;
    }
  }
});


