"use client";
import { useState, useCallback } from "react";
import {
  Database,
  LayoutList,
  ShieldAlert,
  Activity,
  Clock,
  FileText,
  ChevronRight,
  ArrowRight,
  CheckCircle2,
  Info,
} from "lucide-react";
// Legacy API projections combine different row shapes; keep this compatibility boundary explicit.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type R = Record<string, any>;

type Api = (action: string, fields?: R, refresh?: boolean) => Promise<R>;

export function GuardianDashboard({ api }: { api: Api }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [tab, setTab] = useState("overview");
  const [health, setHealth] = useState<R | null>(null);
  const [inventory, setInventory] = useState<R[]>([]);
  const [history, setHistory] = useState<R[]>([]);
  const [audit, setAudit] = useState<R[]>([]);

  const run = useCallback(
    async (fn: () => Promise<unknown>) => {
      setBusy(true);
      setError("");
      try {
        await fn();
      } catch (e) {
        setError((e as Error).message);
      } finally {
        setBusy(false);
      }
    },
    []
  );

  const runHealthCheck = useCallback(async () => {
    await run(async () => {
      const r = (await api("db-guardian-run", {}, false)) as R;
      if (r.ok && r.run) {
        setHealth(r.run);
        setNotice(
          `Health check complete: ${r.run.problems_found} problem(s) found across ${r.run.checks_performed} check(s).`
        );
      }
    });
  }, [api, run]);

  const loadInventory = useCallback(async () => {
    await run(async () => {
      const r = (await api("db-guardian-inventory", {}, false)) as R;
      if (r.ok && r.inventory) setInventory(r.inventory);
    });
  }, [api, run]);

  const loadHistory = useCallback(async () => {
    await run(async () => {
      const r = (await api("db-guardian-history", { limit: 20 }, false)) as R;
      if (r.ok && r.history) setHistory(r.history);
    });
  }, [api, run]);

  const loadAudit = useCallback(async () => {
    await run(async () => {
      const r = (await api("db-guardian-audit", { limit: 50 }, false)) as R;
      if (r.ok && r.audit) setAudit(r.audit);
    });
  }, [api, run]);

  const severityColor = (severity: string) => {
    switch (severity) {
      case "high":
        return "bg-red-50 text-red-700 border-red-100";
      case "medium":
        return "bg-amber-50 text-amber-700 border-amber-100";
      case "low":
        return "bg-blue-50 text-blue-700 border-blue-100";
      default:
        return "bg-slate-50 text-slate-700 border-slate-100";
    }
  };

  return (
    <section className="guardian-dashboard">
      <div className="page-heading">
        <div>
          <div className="eyebrow">DATABASE GUARDIAN</div>
          <h1>Database Health &amp; Audit</h1>
          <p>
            Read-only diagnostics for LearnProof&rsquo;s database. Guardian
            identifies problems but never modifies or deletes application data.
          </p>
        </div>
      </div>

      {error && (
        <p role="alert" className="alert error">{error}</p>
      )}
      {notice && (
        <p role="status" className="alert success">{notice}</p>
      )}

      <nav className="guardian-tabs">
        {[
          { id: "overview", label: "Overview", icon: <ShieldAlert size={18} /> },
          { id: "inventory", label: "Schema Inventory", icon: <LayoutList size={18} /> },
          { id: "history", label: "Health History", icon: <Activity size={18} /> },
          { id: "audit", label: "Audit Events", icon: <FileText size={18} /> },
        ].map((t) => (
          <button
            key={t.id}
            className={`guardian-tab ${tab === t.id ? "active" : ""}`}
            onClick={() => setTab(t.id)}
          >
            {t.icon}
            {t.label}
          </button>
        ))}
      </nav>

      {tab === "overview" && (
        <>
          <div className="guardian-metrics">
            <article className="metric-card">
              <Database size={20} />
              <div>
                <span>Database status</span>
                <strong>
                  {health?.status === "completed_clean"
                    ? "Healthy"
                    : health?.status === "completed_with_findings"
                      ? "Findings detected"
                      : "Not yet checked"}
                </strong>
              </div>
            </article>
            <article className="metric-card">
              <ShieldAlert size={20} />
              <div>
                <span>Problems detected</span>
                <strong>{health?.problems_found ?? "—"}</strong>
              </div>
            </article>
            <article className="metric-card">
              <CheckCircle2 size={20} />
              <div>
                <span>Checks performed</span>
                <strong>{health?.checks_performed ?? "—"}</strong>
              </div>
            </article>
            <article className="metric-card">
              <Clock size={20} />
              <div>
                <span>Last check</span>
                <strong>
                  {health?.completed_at
                    ? new Date(health.completed_at).toLocaleString()
                    : "—"}
                </strong>
              </div>
            </article>
          </div>

          <div className="guardian-actions">
            <button
              className="button"
              disabled={busy}
              onClick={runHealthCheck}
            >
              {busy ? "Running check…" : <><ArrowRight size={16} /> Run health check now</>}
            </button>
            <button
              className="button secondary"
              onClick={() => {
                void loadInventory();
                void loadHistory();
                void loadAudit();
              }}
            >
              <Info size={16} /> Refresh all views
            </button>
            <p className="fine">
              All checks are read-only. No application data is modified or
              deleted by Database Guardian.
            </p>
          </div>

          {health && health.findings && health.findings.length > 0 && (
            <section className="card">
              <div className="card-header">
                <h2>Findings from last check</h2>
              </div>
              <div className="table-scroll">
                <table>
                  <thead>
                    <tr>
                      <th>Severity</th>
                      <th>Table</th>
                      <th>Type</th>
                      <th>Description</th>
                      <th>Suggested action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {health.findings.map((f: R) => (
                      <tr key={f.id}>
                        <td>
                          <span className={`finding-badge ${severityColor(f.severity)}`}>
                            {f.severity}
                          </span>
                        </td>
                        <td>{f.table_name}</td>
                        <td>{f.finding_type}</td>
                        <td>{f.description}</td>
                        <td>{f.suggested_action}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {health && health.status === "completed_clean" && (
            <section className="card">
              <div className="card-header">
                <CheckCircle2 size={18} />
                <div>
                  <h2>No problems detected</h2>
                  <p>
                    The last health check found no invalid relationships or
                    data-quality issues in the monitored tables.
                  </p>
                </div>
              </div>
            </section>
          )}
        </>
      )}

      {tab === "inventory" && (
        <section className="card">
          <div className="card-header">
            <h2>Schema inventory</h2>
            <p>Database tables and column structure.</p>
          </div>
          <div className="guardian-actions" style={{ marginBottom: 12 }}>
            <button className="button secondary" onClick={loadInventory}>
              {busy ? "Loading…" : <><ArrowRight size={16} /> Refresh inventory</>}
            </button>
          </div>
          {inventory.length === 0 && !busy && (
            <p>No tables found. Run the inventory to discover the schema.</p>
          )}
          {inventory.map((t: R) => (
            <article key={t.table_name} className="guardian-table-card">
              <div>
                <strong>{t.table_name}</strong>
                <span className="fine">{t.column_count} columns</span>
              </div>
              <details>
                <summary>Columns</summary>
                <ul className="guardian-columns">
                  {(t.columns as R[]).map((c: R) => (
                    <li key={c.name}>
                      {c.name}{" "}
                      <span className="fine">({c.type}{c.notnull ? " · NOT NULL" : ""}{c.pk ? " · PK" : ""})</span>
                    </li>
                  ))}
                </ul>
              </details>
            </article>
          ))}
        </section>
      )}

      {tab === "history" && (
        <section className="card">
          <div className="card-header">
            <h2>Health-check history</h2>
            <p>Previous Guardian runs and their outcomes.</p>
          </div>
          <div className="guardian-actions" style={{ marginBottom: 12 }}>
            <button className="button secondary" onClick={loadHistory}>
              {busy ? "Loading…" : <><ArrowRight size={16} /> Refresh history</>}
            </button>
          </div>
          {history.length === 0 && !busy && (
            <p>No health-check runs recorded yet. Run a check to get started.</p>
          )}
          {history.map((h: R) => (
            <article key={h.id} className="guardian-history-row">
              <div>
                <strong>{h.checker_type}</strong>
                <span className="fine">
                  {new Date(h.started_at).toLocaleString()}
                </span>
              </div>
              <div className="guardian-history-metrics">
                <span>
                  {h.checks_performed} checks
                </span>
                <span>
                  {h.problems_found} problems
                </span>
                <span
                  className={`status-badge ${
                    h.status === "completed_clean"
                      ? "status-clean"
                      : h.status === "completed_with_findings"
                        ? "status-findings"
                        : "status-unknown"
                  }`}
                >
                  {h.status.replaceAll("_", " ")}
                </span>
              </div>
              <ChevronRight size={14} />
            </article>
          ))}
        </section>
      )}

      {tab === "audit" && (
        <section className="card">
          <div className="card-header">
            <h2>Audit events</h2>
            <p>Database Guardian activity log.</p>
          </div>
          <div className="guardian-actions" style={{ marginBottom: 12 }}>
            <button className="button secondary" onClick={loadAudit}>
              {busy ? "Loading…" : <><ArrowRight size={16} /> Refresh audit</>}
            </button>
          </div>
          {audit.length === 0 && !busy && (
            <p>No audit events recorded yet.</p>
          )}
          {audit.map((e: R) => (
            <article key={e.id} className="guardian-audit-row">
              <div>
                <strong>{e.action}</strong>
                <span className="fine">
                  {e.target_table} · {new Date(e.created_at).toLocaleString()}
                </span>
              </div>
              <div className="guardian-audit-details">
                {e.details ? (
                  <pre className="guardian-audit-json">{e.details}</pre>
                ) : (
                  <span className="fine">—</span>
                )}
              </div>
            </article>
          ))}
        </section>
      )}
    </section>
  );
}
