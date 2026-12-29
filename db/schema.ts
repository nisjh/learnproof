import {
  sqliteTable,
  text,
  integer,
  real,
  uniqueIndex,
  index,
} from "drizzle-orm/sqlite-core";
export const users = sqliteTable("users", {
  id: text("id").primaryKey(),
  username: text("username").notNull().unique(),
  password: text("password").notNull(),
  role: text("role").notNull(),
  synthetic: integer("synthetic").notNull().default(0),
});
export const auth = sqliteTable(
  "auth",
  {
    token: text("token").primaryKey(),
    userId: text("user_id"),
    participantId: text("participant_id"),
    memberId: text("member_id"),
    expires: integer("expires").notNull(),
  },
  (t) => [
    index("auth_user_idx").on(t.userId),
    index("auth_participant_idx").on(t.participantId),
    index("auth_member_idx").on(t.memberId),
    index("auth_expires_idx").on(t.expires),
  ],
);
export const classes = sqliteTable(
  "classes",
  {
    id: text("id").primaryKey(),
    owner: text("owner").notNull(),
    name: text("name").notNull(),
    joinCode: text("join_code").unique(),
  },
  (t) => [index("classes_owner_idx").on(t.owner)],
);
export const sessions = sqliteTable("sessions", {
  id: text("id").primaryKey(),
  owner: text("owner").notNull(),
  classId: text("class_id").notNull(),
  name: text("name").notNull(),
  code: text("code").notNull().unique(),
  codeExpires: integer("code_expires").notNull(),
  mode: text("mode").notNull(),
  synthetic: integer("synthetic").notNull(),
  approved: integer("approved").notNull().default(0),
  schoolApproved: integer("school_approved").notNull().default(0),
  questions: text("questions").notNull(),
  stage: text("stage").notNull().default("closed"),
  windowEnds: integer("window_ends").notNull().default(0),
  release: text("release").notNull().default("[]"),
  delayDays: integer("delay_days").notNull().default(7),
  shortForm: integer("short_form").notNull().default(1),
  reviewMinutes: integer("review_minutes").notNull().default(5),
  created: integer("created").notNull(),
  checkType: text("check_type").notNull().default("full"),
  workflow: text("workflow").notNull().default("legacy"),
  objective: text("objective").notNull().default(""),
  dueAt: integer("due_at"),
  timeLimit: integer("time_limit").notNull().default(20),
  resources: text("resources").notNull().default("Teacher-defined conditions"),
  setupMinutes: real("setup_minutes"),
  interpretMinutes: real("interpret_minutes"),
  teacherRating: integer("teacher_rating"),
  teacherFeedback: text("teacher_feedback"),
  shuffle: integer("shuffle").notNull().default(0),
}, (t) => [
  index("sessions_owner_idx").on(t.owner),
  index("sessions_class_created_idx").on(t.classId, t.created),
]);
export const grants = sqliteTable(
  "grants",
  {
    sessionId: text("session_id").notNull(),
    userId: text("user_id").notNull(),
  },
  (t) => [
    uniqueIndex("grant_unique").on(t.sessionId, t.userId),
    index("grants_user_idx").on(t.userId),
  ],
);
export const participants = sqliteTable(
  "participants",
  {
    id: text("id").primaryKey(),
    sessionId: text("session_id").notNull(),
    code: text("code").notNull(),
    memberId: text("member_id"),
    pinHash: text("pin_hash").notNull(),
    group: text("study_group").notNull(),
    created: integer("created").notNull(),
    learningStarted: integer("learning_started"),
    reviewStarted: integer("review_started"),
    reviewCompleted: integer("review_completed"),
    dropout: integer("dropout").notNull().default(0),
  },
  (t) => [
    uniqueIndex("participant_code").on(t.sessionId, t.code),
    uniqueIndex("participant_member").on(t.sessionId, t.memberId),
  ],
);
export const attempts = sqliteTable(
  "attempts",
  {
    id: text("id").primaryKey(),
    participantId: text("participant_id").notNull(),
    stage: text("stage").notNull(),
    started: integer("started").notNull(),
    submitted: integer("submitted"),
    score: real("score"),
    mode: text("mode").notNull(),
    questionIds: text("question_ids").notNull(),
    draft: text("draft").notNull().default("{}"),
    retentionDue: integer("retention_due"),
  },
  (t) => [uniqueIndex("attempt_unique").on(t.participantId, t.stage)],
);
export const responses = sqliteTable(
  "responses",
  {
    id: text("id").primaryKey(),
    attemptId: text("attempt_id").notNull(),
    questionId: text("question_id").notNull(),
    concept: text("concept").notNull(),
    answer: text("answer").notNull(),
    correct: integer("correct").notNull(),
    confidence: integer("confidence").notNull(),
    timeMs: integer("time_ms").notNull(),
    misconception: text("misconception"),
    classification: text("classification").notNull(),
  },
  (t) => [
    index("responses_attempt_question_idx").on(t.attemptId, t.questionId),
  ],
);
export const practice = sqliteTable(
  "practice",
  {
    id: text("id").primaryKey(),
    participantId: text("participant_id").notNull(),
    questionId: text("question_id").notNull(),
    answer: text("answer").notNull(),
    correct: integer("correct").notNull(),
    confidence: integer("confidence").notNull(),
    created: integer("created").notNull(),
  },
  (t) => [uniqueIndex("practice_unique").on(t.participantId, t.questionId)],
);
export const feedback = sqliteTable("feedback", {
  participantId: text("participant_id").primaryKey(),
  rating: integer("rating").notNull(),
  text: text("text").notNull(),
  created: integer("created").notNull(),
});
export const limits = sqliteTable(
  "limits",
  {
    key: text("key").primaryKey(),
    count: integer("count").notNull(),
    expires: integer("expires").notNull(),
  },
  (t) => [index("limits_expires_idx").on(t.expires)],
);

export const classMembers = sqliteTable(
  "class_members",
  {
    id: text("id").primaryKey(),
    classId: text("class_id").notNull(),
    alias: text("alias").notNull(),
    password: text("password").notNull(),
    created: integer("created").notNull(),
  },
  (t) => [uniqueIndex("class_alias").on(t.classId, t.alias)],
);

export const teacherDrafts = sqliteTable("teacher_drafts", {
  userId: text("user_id").primaryKey(),
  draft: text("draft").notNull(),
  updated: integer("updated").notNull(),
});

// Additive pilot subsystem: legacy sessions remain unchanged.
export const pilotAssignments = sqliteTable('pilot_assignments', {
 sessionId:text('session_id').primaryKey(),objective:text('objective').notNull(),concepts:text('concepts').notNull(),materialId:text('material_id'),policyVersion:text('policy_version').notNull(),approvedAt:integer('approved_at').notNull(),
},t=>[index('pilot_assignments_material_idx').on(t.materialId)]);
export const pilotMaterials=sqliteTable('pilot_materials',{
 id:text('id').primaryKey(),owner:text('owner').notNull(),name:text('name').notNull(),data:text('data').notNull(),size:integer('size').notNull(),extracted:text('extracted').notNull(),extractionStatus:text('extraction_status').notNull(),concepts:text('concepts').notNull(),objective:text('objective'),approved:integer('approved').notNull().default(0),created:integer('created').notNull(),expires:integer('expires').notNull(),
},t=>[index('pilot_materials_owner_idx').on(t.owner,t.created)]);
export const pilotRuns=sqliteTable('pilot_runs',{
 id:text('id').primaryKey(),participantId:text('participant_id').notNull().unique(),sessionId:text('session_id').notNull(),created:integer('created').notNull(),
},t=>[index('pilot_runs_session_idx').on(t.sessionId)]);
export const pilotDecisions=sqliteTable('pilot_decisions',{
 id:text('id').primaryKey(),runId:text('run_id').notNull(),sequence:integer('sequence').notNull(),itemId:text('item_id'),decision:text('decision').notNull(),created:integer('created').notNull(),
},t=>[uniqueIndex('pilot_decision_sequence').on(t.runId,t.sequence)]);
export const pilotAttempts=sqliteTable('pilot_attempts',{
 id:text('id').primaryKey(),runId:text('run_id').notNull(),decisionId:text('decision_id').notNull().unique(),itemId:text('item_id').notNull(),answer:text('answer').notNull(),confidence:integer('confidence').notNull(),verification:text('verification').notNull(),reasoning:text('reasoning'),elapsedMs:integer('elapsed_ms'),hintCount:integer('hint_count').notNull(),created:integer('created').notNull(),
},t=>[uniqueIndex('pilot_item_once').on(t.runId,t.itemId),index('pilot_attempts_run_idx').on(t.runId,t.created)]);
export const pilotEvents=sqliteTable('pilot_events',{
 id:text('id').primaryKey(),runId:text('run_id').notNull(),itemId:text('item_id'),kind:text('kind').notNull(),data:text('data').notNull(),created:integer('created').notNull(),
},t=>[index('pilot_events_run_idx').on(t.runId,t.created),index('pilot_events_item_idx').on(t.runId,t.itemId,t.kind)]);
export const pilotReviews=sqliteTable('pilot_reviews',{
 id:text('id').primaryKey(),runId:text('run_id').notNull(),teacherId:text('teacher_id').notNull(),misconception:text('misconception').notNull(),action:text('action').notNull(),reason:text('reason').notNull(),created:integer('created').notNull(),
},t=>[index('pilot_reviews_run_idx').on(t.runId,t.created)]);
export const pilotCohorts=sqliteTable('pilot_cohorts',{
 id:text('id').primaryKey(),owner:text('owner').notNull(),name:text('name').notNull(),synthetic:integer('synthetic').notNull(),created:integer('created').notNull(),
},t=>[index('pilot_cohorts_owner_idx').on(t.owner)]);
export const pilotCohortGrants=sqliteTable('pilot_cohort_grants',{cohortId:text('cohort_id').notNull(),userId:text('user_id').notNull()},t=>[uniqueIndex('pilot_cohort_grant').on(t.cohortId,t.userId),index('pilot_cohort_grants_user_idx').on(t.userId)]);
export const pilotOutcomes=sqliteTable('pilot_outcomes',{
 id:text('id').primaryKey(),cohortId:text('cohort_id').notNull(),alias:text('alias').notNull(),condition:text('condition').notNull(),baseline:real('baseline'),post:real('post'),delayed:real('delayed'),independent:integer('independent').notNull(),source:text('source').notNull(),assessmentDate:text('assessment_date').notNull(),created:integer('created').notNull(),
},t=>[uniqueIndex('pilot_outcome_alias').on(t.cohortId,t.alias)]);
export const pilotWalkthroughs=sqliteTable('pilot_walkthroughs',{
 id:text('id').primaryKey(),owner:text('owner').notNull(),task:text('task').notNull(),completed:integer('completed').notNull(),durationMs:integer('duration_ms'),confusion:text('confusion'),comment:text('comment'),suggestion:text('suggestion'),externalConsent:integer('external_consent').notNull(),version:text('version').notNull(),created:integer('created').notNull(),
},t=>[index('pilot_walkthroughs_owner_idx').on(t.owner,t.created)]);
export const pilotAudit=sqliteTable('pilot_audit',{
 id:text('id').primaryKey(),owner:text('owner').notNull(),entityId:text('entity_id').notNull(),action:text('action').notNull(),created:integer('created').notNull(),
},t=>[index('pilot_audit_owner_idx').on(t.owner),index('pilot_audit_entity_idx').on(t.entityId)]);
// Server-side cache for optional AI features; holds only generated summaries or suggestions, never student records.
export const aiCache=sqliteTable('ai_cache',{
 key:text('key').primaryKey(),fingerprint:text('fingerprint').notNull(),payload:text('payload').notNull(),source:text('source').notNull(),model:text('model'),expires:integer('expires').notNull(),created:integer('created').notNull(),
},t=>[index('ai_cache_expires_idx').on(t.expires)]);


// Password recovery / email verification tokens
export const emailTokens=sqliteTable('email_tokens',{
 id:text('id').primaryKey(),userId:text('user_id').notNull(),token:text('token').notNull().unique(),type:text('type').notNull(),expires:integer('expires').notNull(),used:integer('used').notNull().default(0),created:integer('created').notNull(),
});

// Question bank sharing between teachers
export const questionBanks=sqliteTable('question_banks',{
 id:text('id').primaryKey(),owner:text('owner').notNull(),name:text('name').notNull(),description:text('description'),visibility:text('visibility').notNull().default('private'),created:integer('created').notNull(),updated:integer('updated').notNull(),
});
export const questionBankEntries=sqliteTable('question_bank_entries',{
 id:text('id').primaryKey(),bankId:text('bank_id').notNull(),question:text('question').notNull(),created:integer('created').notNull(),
},t=>[uniqueIndex('question_bank_entry_unique').on(t.bankId,t.question)]);

// Participant accommodations (extra time, etc.)
export const participantAccommodations=sqliteTable('participant_accommodations',{
 id:text('id').primaryKey(),participantId:text('participant_id').notNull().unique(),timeMultiplier:real('time_multiplier').notNull().default(1.0),created:integer('created').notNull(),
},t=>[uniqueIndex('participant_accommodation_unique').on(t.participantId)]);
