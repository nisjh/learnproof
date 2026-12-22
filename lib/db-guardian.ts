/**
 * Database Guardian — read-only database health-monitoring engine for LearnProof.
 *
 * Identifies data integrity problems without modifying or deleting application data.
 * All operations are parameterless, fixed read-only checks against the known schema.
 */
// Legacy SQL projections vary by query; concrete scalar types are narrowed at use sites.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row = Record<string, any>;

const id = () => crypto.randomUUID();
const now = () => Date.now();

// Configuration is server-only. Missing configuration never grants access.
export function isGuardianOwner(who: Row | null, ownerId?: string): boolean {
  const configured = typeof ownerId === "string" ? ownerId.trim() : "";
  return Boolean(
    configured && who?.uid === configured && who.user_id === configured &&
    who.role === "teacher" && who.synthetic === 0
  );
}

export class DbGuardian {
  constructor(public db: D1Database) {}

  /**
   * Run all database health checks.
   * Creates a health run record, saves findings, and returns a summary.
   * Read-only: never modifies application tables.
   */
  async runHealthCheck(actorUserId: string): Promise<Row> {
    const runId = id();
    const startedAt = now();

    const checks: Array<{
      name: string;
      run: () => Promise<Row[]>;
    }> = [
      { name: "orphaned_sessions", run: () => this.checkOrphanedSessions() },
      { name: "orphaned_participants", run: () => this.checkOrphanedParticipants() },
      { name: "orphaned_attempts", run: () => this.checkOrphanedAttempts() },
      { name: "orphaned_responses", run: () => this.checkOrphanedResponses() },
      { name: "orphaned_class_members", run: () => this.checkOrphanedClassMembers() },
      { name: "duplicate_participant_codes", run: () => this.checkDuplicateParticipantCodes() },
      { name: "sessions_without_participants", run: () => this.checkSessionsWithoutParticipants() },
    ];

    let checksPerformed = 0;
    let problemsFound = 0;
    const allFindings: Row[] = [];

    for (const check of checks) {
      checksPerformed += 1;
      const findings = await check.run();
      problemsFound += findings.reduce((count, finding) => count + Number(finding.affected_count), 0);
      for (const f of findings) {
        allFindings.push({
          id: id(),
          run_id: runId,
          table_name: f.table_name,
          finding_type: f.finding_type,
          severity: f.severity,
          description: f.description,
          suggested_action: f.suggested_action,
          created_at: now(),
        });
      }
    }

    const completedAt = now();
    const status = problemsFound > 0 ? "completed_with_findings" : "completed_clean";

    // Persist the health run (Guardian table only — never application tables).
    await this.db
      .prepare(
        "INSERT INTO dbm_health_runs(id, checker_type, status, started_at, completed_at, checks_performed, problems_found, created_by, created_at) VALUES(?,?,?,?,?,?,?,?,?)"
      )
      .bind(
        runId,
        "full",
        status,
        startedAt,
        completedAt,
        checksPerformed,
        problemsFound,
        actorUserId,
        startedAt
      )
      .run();

    // Persist findings (Guardian table only).
    for (const f of allFindings) {
      await this.db
        .prepare(
          "INSERT INTO dbm_health_findings(id, run_id, table_name, finding_type, severity, description, suggested_action, created_at) VALUES(?,?,?,?,?,?,?,?)"
        )
        .bind(
          f.id,
          f.run_id,
          f.table_name,
          f.finding_type,
          f.severity,
          f.description,
          f.suggested_action,
          f.created_at
        )
        .run();
    }

    // Record audit event.
    await this.recordAuditEvent(actorUserId, "db-guardian-run", "dbm_health_runs", runId, {
      checks_performed: checksPerformed,
      problems_found: problemsFound,
      status,
    });

    return {
      run_id: runId,
      status,
      checks_performed: checksPerformed,
      problems_found: problemsFound,
      started_at: startedAt,
      completed_at: completedAt,
      findings: allFindings,
    };
  }

  /**
   * Get database schema inventory — lists all tables and their column counts.
   * Read-only.
   */
  async getInventory(): Promise<Row[]> {
    const tables = await this.db
      .prepare(
        "SELECT name, type FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name"
      )
      .all();

    const results: Row[] = [];
    for (const t of (tables.results as Row[]) ?? []) {
      const tableName = t.name;
      const pragma = await this.db
        .prepare(`PRAGMA table_info(${tableName})`)
        .all();
      const columns = (pragma.results as Row[]) ?? [];
      results.push({
        table_name: tableName,
        column_count: columns.length,
        columns: columns.map((c) => ({
          name: c.name,
          type: c.type,
          notnull: c.notnull,
          pk: c.pk,
        })),
      });
    }
    return results;
  }

  /**
   * Get previous health-check runs, most recent first.
   * Read-only.
   */
  async getHealthHistory(limit = 20): Promise<Row[]> {
    const runs = await this.db
      .prepare(
        "SELECT * FROM dbm_health_runs ORDER BY started_at DESC LIMIT ?"
      )
      .bind(limit)
      .all();
    return (runs.results as Row[]) ?? [];
  }

  /**
   * Get Guardian audit events, most recent first.
   * Read-only.
   */
  async getAuditHistory(limit = 50): Promise<Row[]> {
    const events = await this.db
      .prepare(
        "SELECT * FROM dbm_audit_events ORDER BY created_at DESC LIMIT ?"
      )
      .bind(limit)
      .all();
    return (events.results as Row[]) ?? [];
  }

  /**
   * Record an audit event in the Guardian audit table.
   * Read-only with respect to application data.
   */
  private async recordAuditEvent(
    actorUserId: string,
    action: string,
    targetTable: string,
    targetId: string | null,
    details: Row | null
  ): Promise<void> {
    await this.db
      .prepare(
        "INSERT INTO dbm_audit_events(id, actor_user_id, action, target_table, target_id, details, created_at) VALUES(?,?,?,?,?,?,?)"
      )
      .bind(
        id(),
        actorUserId,
        action,
        targetTable,
        targetId,
        details ? JSON.stringify(details) : null,
        now()
      )
      .run();
  }

  /* ------------------------------------------------------------------ */
  /* Individual relationship checks                                     */
  /* ------------------------------------------------------------------ */

  private async checkOrphanedSessions(): Promise<Row[]> {
    const rows = await this.db
      .prepare(
        "SELECT COUNT(*) AS total FROM sessions s LEFT JOIN users u ON u.id = s.owner WHERE u.id IS NULL"
      )
      .all();
    const results = (rows.results as Row[]) ?? [];
    return results.filter((r) => Number(r.total) > 0).map((r) => ({
      table_name: "sessions",
      finding_type: "orphaned_record",
      severity: "high",
      affected_count: Number(r.total),
      description: `${r.total} sessions without a valid owner.`,
      suggested_action: "Reassign the session to a valid teacher account or archive the session.",
    }));
  }

  private async checkOrphanedParticipants(): Promise<Row[]> {
    const rows = await this.db
      .prepare(
        "SELECT COUNT(*) AS total FROM participants p LEFT JOIN sessions s ON s.id = p.session_id WHERE s.id IS NULL"
      )
      .all();
    const results = (rows.results as Row[]) ?? [];
    return results.filter((r) => Number(r.total) > 0).map((r) => ({
      table_name: "participants",
      finding_type: "orphaned_record",
      severity: "high",
      affected_count: Number(r.total),
      description: `${r.total} participants without a valid session.`,
      suggested_action: "Remove the orphaned participant record or restore the referenced session.",
    }));
  }

  private async checkOrphanedAttempts(): Promise<Row[]> {
    const rows = await this.db
      .prepare(
        "SELECT COUNT(*) AS total FROM attempts a LEFT JOIN participants p ON p.id = a.participant_id WHERE p.id IS NULL"
      )
      .all();
    const results = (rows.results as Row[]) ?? [];
    return results.filter((r) => Number(r.total) > 0).map((r) => ({
      table_name: "attempts",
      finding_type: "orphaned_record",
      severity: "high",
      affected_count: Number(r.total),
      description: `${r.total} attempts without a valid participant.`,
      suggested_action: "Review the affected attempt record before making any changes.",
    }));
  }

  private async checkOrphanedResponses(): Promise<Row[]> {
    const rows = await this.db
      .prepare(
        "SELECT COUNT(*) AS total FROM responses r LEFT JOIN attempts a ON a.id = r.attempt_id WHERE a.id IS NULL"
      )
      .all();
    const results = (rows.results as Row[]) ?? [];
    return results.filter((r) => Number(r.total) > 0).map((r) => ({
      table_name: "responses",
      finding_type: "orphaned_record",
      severity: "medium",
      affected_count: Number(r.total),
      description: `${r.total} responses without a valid attempt.`,
      suggested_action: "Review the affected response record before making any changes.",
    }));
  }

  private async checkOrphanedClassMembers(): Promise<Row[]> {
    const rows = await this.db
      .prepare(
        "SELECT COUNT(*) AS total FROM class_members cm LEFT JOIN classes c ON c.id = cm.class_id WHERE c.id IS NULL"
      )
      .all();
    const results = (rows.results as Row[]) ?? [];
    return results.filter((r) => Number(r.total) > 0).map((r) => ({
      table_name: "class_members",
      finding_type: "orphaned_record",
      severity: "medium",
      affected_count: Number(r.total),
      description: `${r.total} class memberships without a valid class.`,
      suggested_action: "Remove the orphaned class member record or restore the referenced class.",
    }));
  }

  private async checkDuplicateParticipantCodes(): Promise<Row[]> {
    const rows = await this.db
      .prepare(
        "SELECT COUNT(*) AS total FROM (SELECT 1 FROM participants GROUP BY session_id, code HAVING COUNT(*) > 1)"
      )
      .all();
    const results = (rows.results as Row[]) ?? [];
    return results.filter((r) => Number(r.total) > 0).map((r) => ({
      table_name: "participants",
      finding_type: "duplicate_record",
      severity: "medium",
      affected_count: Number(r.total),
      description: `${r.total} duplicate participant code groups.`,
      suggested_action: "Investigate duplicate registration and correct participant records.",
    }));
  }

  private async checkSessionsWithoutParticipants(): Promise<Row[]> {
    const rows = await this.db
      .prepare(
        "SELECT COUNT(*) AS total FROM sessions s WHERE NOT EXISTS (SELECT 1 FROM participants p WHERE p.session_id = s.id)"
      )
      .all();
    const results = (rows.results as Row[]) ?? [];
    return results.filter((r) => Number(r.total) > 0).map((r) => ({
      table_name: "sessions",
      finding_type: "empty_session",
      severity: "low",
      affected_count: Number(r.total),
      description: `${r.total} sessions without participants.`,
      suggested_action: "Enroll students or archive the empty session.",
    }));
  }

  /* ------------------------------------------------------------------ */
  /* API action handler                                                 */
  /* ------------------------------------------------------------------ */

  async handleAction(action: string, d: Row, actorUserId: string): Promise<Row> {

    if (action === "db-guardian-run") {
      const result = await this.runHealthCheck(actorUserId);
      return { ok: true, run: result };
    }

    if (action === "db-guardian-inventory") {
      const inventory = await this.getInventory();
      await this.recordAuditEvent(actorUserId, "db-guardian-inventory", "dbm_health_runs", null, {
        tables_returned: inventory.length,
      });
      return { ok: true, inventory };
    }

    if (action === "db-guardian-history") {
      const limit = Number.isInteger(d.limit) && d.limit >= 1 && d.limit <= 100 ? d.limit : 20;
      const history = await this.getHealthHistory(limit);
      await this.recordAuditEvent(actorUserId, "db-guardian-history", "dbm_health_runs", null, {
        runs_returned: history.length,
      });
      return { ok: true, history };
    }

    if (action === "db-guardian-audit") {
      const limit = Number.isInteger(d.limit) && d.limit >= 1 && d.limit <= 100 ? d.limit : 50;
      const audit = await this.getAuditHistory(limit);
      await this.recordAuditEvent(actorUserId, "db-guardian-audit", "dbm_audit_events", null, {
        events_returned: audit.length,
      });
      return { ok: true, audit };
    }

    throw new Error(`Unknown Database Guardian action: ${action}`);
  }
}
