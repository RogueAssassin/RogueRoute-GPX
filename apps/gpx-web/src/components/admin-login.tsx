"use client";

import { useState } from "react";

export default function AdminLogin() {
  const [password, setPassword] = useState("");
  const [remember, setRemember] = useState(true);
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function login(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const response = await fetch("/api/admin/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ password, remember }),
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.error || "Login failed.");
      window.location.reload();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Login failed.");
      setBusy(false);
    }
  }

  return (
    <main className="maps admin admin-login">
      <form className="maps-card admin-login-card" onSubmit={login} method="post" action="/api/admin/login">
        <h1>Admin</h1>
        <p className="maps-muted">Map requests, the map queue, files and updates. Log in with the password set as ADMIN_PASSWORD in .env.</p>
        {/* Password managers save a login against a user name; there is one admin account. */}
        <input className="visually-hidden" type="text" name="username" autoComplete="username" value="admin" readOnly tabIndex={-1} aria-hidden="true" />
        <label>
          <span>Password</span>
          <span className="admin-password">
            <input
              type={showPassword ? "text" : "password"}
              name="password"
              autoComplete="current-password"
              autoCapitalize="off"
              autoCorrect="off"
              spellCheck={false}
              enterKeyHint="go"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              autoFocus
              required
            />
            <button type="button" className="maps-small" onClick={() => setShowPassword((shown) => !shown)} aria-pressed={showPassword}>
              {showPassword ? "Hide" : "Show"}
            </button>
          </span>
        </label>
        <label className="admin-remember">
          <input type="checkbox" checked={remember} onChange={(event) => setRemember(event.target.checked)} />
          <span>Keep me signed in on this device for 30 days</span>
        </label>
        <button type="submit" disabled={busy || !password}>
          {busy ? "Logging in…" : "Log in"}
        </button>
        {error && <div className="maps-alert">{error}</div>}
      </form>
    </main>
  );
}
