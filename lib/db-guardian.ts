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
      problemsFound += findings.length;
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
        "SELECT s.id AS session_id, s.name AS session_name, s.owner AS owner_user_id FROM sessions s LEFT JOIN users u ON u.id = s.owner WHERE u.id IS NULL"
      )
      .all();
    const results = (rows.results as Row[]) ?? [];
    return results.map((r) => ({
      table_name: "sessions",
      finding_type: "orphaned_record",
      severity: "high",
      description: `Session "${r.session_name}" (${r.session_id}) references owner user ${r.owner_user_id} that does not exist.`,
      suggested_action: "Reassign the session to a valid teacher account or archive the session.",
    }));
  }

  private async checkOrphanedParticipants(): Promise<Row[]> {
    const rows = await this.db
      .prepare(
        "SELECT p.id AS participant_id, p.code AS participant_code, p.session_id FROM participants p LEFT JOIN sessions s ON s.id = p.session_id WHERE s.id IS NULL"
      )
      .all();
    const results = (rows.results as Row[]) ?? [];
    return results.map((r) => ({
      table_name: "participants",
      finding_type: "orphaned_record",
      severity: "high",
      description: `Participant ${r.participant_code} (${r.participant_id}) references session ${r.session_id} that does not exist.`,
      suggested_action: "Remove the orphaned participant record or restore the referenced session.",
    }));
  }

  private async checkOrphanedAttempts(): Promise<Row[]> {
    const rows = await this.db
      .prepare(
        "SELECT a.id AS attempt_id, a.stage, a.participant_id FROM attempts a LEFT JOIN participants p ON p.id = a.participant_id WHERE p.id IS NULL"
      )
      .all();
    const results = (rows.results as Row[]) ?? [];
    return results.map((r) => ({
      table_name: "attempts",
      finding_type: "orphaned_record",
      severity: "high",
      description: `Attempt ${r.attempt_id} (stage ${r.stage}) references participant ${r.participant_id} that does not exist.`,
      suggested_action: "Review the affected attempt record before making any changes.",
    }));
  }

  private async checkOrphanedResponses(): Promise<Row[]> {
    const rows = await this.db
      .prepare(
        "SELECT r.id AS response_id, r.question_id, r.attempt_id FROM responses r LEFT JOIN attempts a ON a.id = r.attempt_id WHERE a.id IS NULL"
      )
      .all();
    const results = (rows.results as Row[]) ?? [];
    return results.map((r) => ({
      table_name: "responses",
      finding_type: "orphaned_record",
      severity: "medium",
      description: `Response ${r.response_id} (question ${r.question_id}) references attempt ${r.attempt_id} that does not exist.`,
      suggested_action: "Review the affected response record before making any changes.",
    }));
  }

  private async checkOrphanedClassMembers(): Promise<Row[]> {
    const rows = await this.db
      .prepare(
        "SELECT cm.id AS member_id, cm.alias, cm.class_id FROM class_members cm LEFT JOIN classes c ON c.id = cm.class_id WHERE c.id IS NULL"
      )
      .all();
    const results = (rows.results as Row[]) ?? [];
    return results.map((r) => ({
      table_name: "class_members",
      finding_type: "orphaned_record",
      severity: "medium",
      description: `Class member ${r.alias} (${r.member_id}) references class ${r.class_id} that does not exist.`,
      suggested_action: "Remove the orphaned class member record or restore the referenced class.",
    }));
  }

  private async checkDuplicateParticipantCodes(): Promise<Row[]> {
    const rows = await this.db
      .prepare(
        "SELECT session_id, code, COUNT(*) AS occurrences FROM participants GROUP BY session_id, code HAVING occurrences > 1"
      )
      .all();
    const results = (rows.results as Row[]) ?? [];
    return results.map((r) => ({
      table_name: "participants",
      finding_type: "duplicate_record",
      severity: "medium",
      description: `Session ${r.session_id} has ${r.occurrences} participants sharing code "${r.code}".`,
      suggested_action: "Investigate duplicate registration and correct participant records.",
    }));
  }

  private async checkSessionsWithoutParticipants(): Promise<Row[]> {
    const rows = await this.db
      .prepare(
        "SELECT s.id AS session_id, s.name AS session_name FROM sessions s LEFT JOIN participants p ON p.session_id = s.id WHERE p.id IS NULL"
      )
      .all();
    const results = (rows.results as Row[]) ?? [];
    return results.map((r) => ({
      table_name: "sessions",
      finding_type: "empty_session",
      severity: "low",
      description: `Session "${r.session_name}" (${r.session_id}) has no assigned participants.`,
      suggested_action: "Enroll students or archive the empty session.",
    }));
  }

  /* ------------------------------------------------------------------ */
  /* API action handler                                                 */
  /* ------------------------------------------------------------------ */

  async handleAction(action: string, d: Row, who: Row | null): Promise<Row> {
    // Only authenticated teachers or researchers may use Database Guardian.
    if (!who) {
      throw new Error("Please sign in to use Database Guardian.");
    }
    if (who.role !== "teacher" && who.role !== "researcher") {
      throw new Error("Database Guardian is restricted to staff accounts.");
    }

    if (action === "db-guardian-run") {
      const result = await this.runHealthCheck(who.user_id ?? who.id);
      return { ok: true, run: result };
    }

    if (action === "db-guardian-inventory") {
      const inventory = await this.getInventory();
      await this.recordAuditEvent(who.user_id ?? who.id, "db-guardian-inventory", "dbm_health_runs", null, {
        tables_returned: inventory.length,
      });
      return { ok: true, inventory };
    }

    if (action === "db-guardian-history") {
      const limit = d.limit ? Number(d.limit) : 20;
      const history = await this.getHealthHistory(limit);
      await this.recordAuditEvent(who.user_id ?? who.id, "db-guardian-history", "dbm_health_runs", null, {
        runs_returned: history.length,
      });
      return { ok: true, history };
    }

    if (action === "db-guardian-audit") {
      const limit = d.limit ? Number(d.limit) : 50;
      const audit = await this.getAuditHistory(limit);
      await this.recordAuditEvent(who.user_id ?? who.id, "db-guardian-audit", "dbm_audit_events", null, {
        events_returned: audit.length,
      });
      return { ok: true, audit };
    }

    throw new Error(`Unknown Database Guardian action: ${action}`);
  }
}
