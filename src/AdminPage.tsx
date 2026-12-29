import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { formatEtDateTime } from "./format";

type AdminSubscriber = {
  id: number;
  email: string;
  active: number;
  created_at: string;
  verified_at: string | null;
  sent_count: number;
  failed_count: number;
  last_sent_at: string | null;
};

type Summary = {
  total: number;
  active: number;
  pending: number;
  unsubscribed: number;
  totalSent: number;
};

type FilterMode = "all" | "active" | "pending" | "inactive";

export function AdminPage() {
  const [checkingSession, setCheckingSession] = useState(true);
  const [configured, setConfigured] = useState(true);
  const [authenticated, setAuthenticated] = useState(false);

  const [password, setPassword] = useState("");
  const [authError, setAuthError] = useState("");
  const [authLoading, setAuthLoading] = useState(false);

  const [subscribers, setSubscribers] = useState<AdminSubscriber[]>([]);
  const [summary, setSummary] = useState<Summary>({
    total: 0,
    active: 0,
    pending: 0,
    unsubscribed: 0,
    totalSent: 0,
  });
  const [loadingList, setLoadingList] = useState(false);
  const [notice, setNotice] = useState("");
  const [noticeIsError, setNoticeIsError] = useState(false);

  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<FilterMode>("all");
  const [newEmail, setNewEmail] = useState("");
  const [addingEmail, setAddingEmail] = useState(false);
  const [runningBriefing, setRunningBriefing] = useState(false);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);

  const loadSubscribers = useCallback(async () => {
    setLoadingList(true);
    try {
      const res = await fetch("/api/admin/subscribers", {
        credentials: "same-origin",
      });
      if (res.status === 401) {
        setAuthenticated(false);
        return;
      }
      if (!res.ok) {
        throw new Error("Could not load subscribers.");
      }
      const data = (await res.json()) as {
        subscribers: AdminSubscriber[];
        summary: Summary;
      };
      setSubscribers(data.subscribers);
      setSummary(data.summary);
    } catch (err) {
      setNoticeIsError(true);
      setNotice(err instanceof Error ? err.message : "Failed to load list.");
    } finally {
      setLoadingList(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    async function checkSession() {
      try {
        const res = await fetch("/api/admin/session", {
          credentials: "same-origin",
        });
        if (!res.ok) throw new Error("Session check failed");
        const data = (await res.json()) as {
          authenticated: boolean;
          configured: boolean;
        };
        if (!active) return;
        setConfigured(data.configured);
        setAuthenticated(data.authenticated);
        if (data.authenticated) {
          void loadSubscribers();
        }
      } catch {
        if (active) setAuthenticated(false);
      } finally {
        if (active) setCheckingSession(false);
      }
    }
    void checkSession();
    return () => {
      active = false;
    };
  }, [loadSubscribers]);

  async function handleLogin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!password.trim()) return;
    setAuthLoading(true);
    setAuthError("");
    try {
      const res = await fetch("/api/admin/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ password }),
      });
      const data = (await res.json()) as {
        authenticated?: boolean;
        error?: string;
      };
      if (!res.ok) {
        throw new Error(data.error ?? "Login failed.");
      }
      setPassword("");
      setAuthenticated(true);
      setNotice("");
      await loadSubscribers();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : "Login failed.");
    } finally {
      setAuthLoading(false);
    }
  }

  async function handleLogout() {
    await fetch("/api/admin/logout", {
      method: "POST",
      credentials: "same-origin",
    });
    setAuthenticated(false);
    setSubscribers([]);
    setNotice("");
  }

  async function handleAddSubscriber(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!newEmail.trim()) return;
    setAddingEmail(true);
    setNotice("");
    setNoticeIsError(false);
    try {
      const res = await fetch("/api/admin/subscribers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ email: newEmail }),
      });
      const data = (await res.json()) as { message?: string; error?: string };
      if (!res.ok) throw new Error(data.error ?? "Could not add subscriber.");
      setNewEmail("");
      setNotice(data.message ?? "Subscriber added.");
      await loadSubscribers();
    } catch (err) {
      setNoticeIsError(true);
      setNotice(err instanceof Error ? err.message : "Could not add subscriber.");
    } finally {
      setAddingEmail(false);
    }
  }

  async function handleToggleActive(
    id: number,
    action: "activate" | "deactivate",
  ) {
    setBusyId(id);
    setNotice("");
    setNoticeIsError(false);
    try {
      const res = await fetch("/api/admin/subscribers", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ id, action }),
      });
      const data = (await res.json()) as { message?: string; error?: string };
      if (!res.ok) throw new Error(data.error ?? "Update failed.");
      setNotice(data.message ?? "Updated.");
      await loadSubscribers();
    } catch (err) {
      setNoticeIsError(true);
      setNotice(err instanceof Error ? err.message : "Update failed.");
    } finally {
      setBusyId(null);
    }
  }

  async function handleDelete(id: number) {
    setBusyId(id);
    setNotice("");
    setNoticeIsError(false);
    try {
      const res = await fetch("/api/admin/subscribers", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ id }),
      });
      const data = (await res.json()) as { message?: string; error?: string };
      if (!res.ok) throw new Error(data.error ?? "Delete failed.");
      setConfirmDeleteId(null);
      setNotice(data.message ?? "Subscriber removed.");
      await loadSubscribers();
    } catch (err) {
      setNoticeIsError(true);
      setNotice(err instanceof Error ? err.message : "Delete failed.");
    } finally {
      setBusyId(null);
    }
  }

  async function handleRunBriefing() {
    setRunningBriefing(true);
    setNotice("");
    setNoticeIsError(false);
    try {
      const res = await fetch("/api/admin/run", {
        method: "POST",
        credentials: "same-origin",
      });
      const data = (await res.json()) as {
        briefing?: { picks?: unknown[] };
        delivery?: { sent: number; failed: number };
        error?: string;
      };
      if (!res.ok) throw new Error(data.error ?? "Briefing run failed.");
      const picks = data.briefing?.picks?.length ?? 0;
      const sent = data.delivery?.sent ?? 0;
      const failed = data.delivery?.failed ?? 0;
      setNotice(
        `Briefing generated (${picks} ideas) · ${sent} email${sent === 1 ? "" : "s"} sent${failed > 0 ? `, ${failed} failed` : ""}.`,
      );
      await loadSubscribers();
    } catch (err) {
      setNoticeIsError(true);
      setNotice(err instanceof Error ? err.message : "Briefing run failed.");
    } finally {
      setRunningBriefing(false);
    }
  }

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return subscribers.filter((sub) => {
      if (filter === "active" && sub.active !== 1) return false;
      if (filter === "pending" && (sub.active === 1 || Boolean(sub.verified_at)))
        return false;
      if (filter === "inactive" && (sub.active === 1 || !sub.verified_at))
        return false;
      if (q && !sub.email.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [subscribers, search, filter]);

  if (checkingSession) {
    return (
      <div className="page-wrap secondary-page">
        <div className="history-empty">Checking admin session…</div>
      </div>
    );
  }

  if (!authenticated) {
    return (
      <div className="page-wrap secondary-page">
        <div className="eyebrow">
          <span className="eyebrow-line" />
          RESTRICTED ACCESS
        </div>
        <section className="welcome-row">
          <div>
            <h1>Admin sign in</h1>
            <p className="welcome-subtitle">
              Manage Marketbrief subscribers and trigger briefing runs.
            </p>
          </div>
        </section>
        <div className="admin-login-card">
          {!configured ? (
            <p className="form-notice error" role="status">
              Admin access is not configured. Set <code>ADMIN_PASSWORD</code> or{" "}
              <code>ADMIN_API_KEY</code> in your server environment variables.
            </p>
          ) : (
            <form className="admin-login-form" onSubmit={handleLogin}>
              <label htmlFor="admin-password">Admin password / API key</label>
              <input
                autoComplete="current-password"
                id="admin-password"
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter your ADMIN_API_KEY or ADMIN_PASSWORD"
                required
                type="password"
                value={password}
              />
              <button
                className="button-primary"
                disabled={authLoading}
                type="submit"
              >
                {authLoading ? "Signing in…" : "Sign in"}
              </button>
              {authError && (
                <p className="form-notice error" role="status">
                  {authError}
                </p>
              )}
              <span className="admin-login-hint">
                Uses your server&apos;s <code>ADMIN_PASSWORD</code> (or{" "}
                <code>ADMIN_API_KEY</code> if not set). Session stays active for
                24 hours via an HTTP-only cookie.
              </span>
            </form>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="page-wrap secondary-page">
      <div className="eyebrow">
        <span className="eyebrow-line" />
        SUBSCRIBER MANAGEMENT
      </div>
      <section className="welcome-row">
        <div>
          <h1>Admin dashboard</h1>
          <p className="welcome-subtitle">
            Review subscribed emails, delivery stats, and briefing runs.
          </p>
        </div>
        <div className="admin-head-actions">
          <button
            className="button-secondary admin-btn-flat"
            disabled={runningBriefing}
            onClick={handleRunBriefing}
            type="button"
          >
            {runningBriefing ? "Running…" : "Run briefing now"}
          </button>
          <button
            className="button-secondary admin-btn-flat"
            onClick={handleLogout}
            type="button"
          >
            Sign out
          </button>
        </div>
      </section>

      {notice && (
        <p
          className={`form-notice history-error ${noticeIsError ? "error" : ""}`}
          role="status"
        >
          {notice}
        </p>
      )}

      <div className="history-kpi-grid admin-kpis">
        <div className="history-kpi-card">
          <span>Total subscribers</span>
          <strong>{summary.total}</strong>
        </div>
        <div className="history-kpi-card">
          <span>Active</span>
          <strong className="value-up">{summary.active}</strong>
        </div>
        <div className="history-kpi-card">
          <span>Pending / Paused</span>
          <strong>{summary.pending + summary.unsubscribed}</strong>
        </div>
        <div className="history-kpi-card">
          <span>Emails sent</span>
          <strong>{summary.totalSent}</strong>
        </div>
      </div>

      <section className="method-table-card admin-panel">
        <div className="admin-toolbar">
          <form className="admin-add-form" onSubmit={handleAddSubscriber}>
            <label className="sr-only" htmlFor="admin-add-email">
              Add subscriber email
            </label>
            <input
              id="admin-add-email"
              onChange={(e) => setNewEmail(e.target.value)}
              placeholder="friend@example.com (adds as active)"
              required
              type="email"
              value={newEmail}
            />
            <button
              className="button-primary"
              disabled={addingEmail}
              type="submit"
            >
              {addingEmail ? "Adding…" : "Add subscriber"}
            </button>
          </form>
          <button
            className="button-secondary admin-btn-flat"
            disabled={loadingList}
            onClick={() => void loadSubscribers()}
            type="button"
          >
            {loadingList ? "Refreshing…" : "Refresh"}
          </button>
        </div>

        <div className="filter-row admin-filters">
          <div className="filter-pills" role="group" aria-label="Filter subscribers">
            {(
              [
                ["all", `All (${summary.total})`],
                ["active", `Active (${summary.active})`],
                ["pending", `Pending (${summary.pending})`],
                ["inactive", `Paused (${summary.unsubscribed})`],
              ] as Array<[FilterMode, string]>
            ).map(([mode, label]) => (
              <button
                className={`filter-pill ${filter === mode ? "active" : ""}`}
                key={mode}
                onClick={() => setFilter(mode)}
                type="button"
              >
                {label}
              </button>
            ))}
          </div>
          <div className="search-field admin-search">
            <label className="sr-only" htmlFor="admin-search-email">
              Search emails
            </label>
            <input
              id="admin-search-email"
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search email…"
              type="search"
              value={search}
            />
          </div>
        </div>

        <div className="universe-table-wrap admin-table-wrap">
          <table className="universe-table">
            <thead>
              <tr>
                <th>Email</th>
                <th>Status</th>
                <th>Joined</th>
                <th>Deliveries</th>
                <th>Last sent</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 ? (
                <tr>
                  <td className="admin-empty-cell" colSpan={6}>
                    {loadingList
                      ? "Loading subscribers…"
                      : "No subscribers match your filter."}
                  </td>
                </tr>
              ) : (
                filtered.map((sub) => {
                  const statusLabel =
                    sub.active === 1
                      ? "Active"
                      : sub.verified_at
                        ? "Paused"
                        : "Pending";
                  const statusClass =
                    sub.active === 1
                      ? "status-top-10"
                      : sub.verified_at
                        ? "status-screened"
                        : "status-unranked";
                  const isBusy = busyId === sub.id;
                  return (
                    <tr key={sub.id}>
                      <td>
                        <strong>{sub.email}</strong>
                      </td>
                      <td>
                        <span className={`status-pill ${statusClass}`}>
                          {statusLabel}
                        </span>
                      </td>
                      <td>{formatEtDateTime(sub.created_at)}</td>
                      <td>
                        <span className="value-up">{sub.sent_count} sent</span>
                        {sub.failed_count > 0 && (
                          <span className="value-down">
                            {" "}
                            · {sub.failed_count} failed
                          </span>
                        )}
                      </td>
                      <td>
                        {sub.last_sent_at
                          ? formatEtDateTime(sub.last_sent_at)
                          : "—"}
                      </td>
                      <td>
                        <div className="admin-row-actions">
                          <button
                            className="admin-action-btn"
                            disabled={isBusy}
                            onClick={() =>
                              void handleToggleActive(
                                sub.id,
                                sub.active === 1 ? "deactivate" : "activate",
                              )
                            }
                            type="button"
                          >
                            {sub.active === 1 ? "Pause" : "Activate"}
                          </button>
                          {confirmDeleteId === sub.id ? (
                            <>
                              <button
                                className="admin-action-btn admin-danger"
                                disabled={isBusy}
                                onClick={() => void handleDelete(sub.id)}
                                type="button"
                              >
                                Confirm
                              </button>
                              <button
                                className="admin-action-btn"
                                onClick={() => setConfirmDeleteId(null)}
                                type="button"
                              >
                                Cancel
                              </button>
                            </>
                          ) : (
                            <button
                              className="admin-action-btn admin-danger"
                              disabled={isBusy}
                              onClick={() => setConfirmDeleteId(sub.id)}
                              type="button"
                            >
                              Remove
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
