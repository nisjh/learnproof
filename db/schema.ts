import {
  sqliteTable,
  text,
  integer,
  real,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";
export const users = sqliteTable("users", {
  id: text("id").primaryKey(),
  username: text("username").notNull().unique(),
  password: text("password").notNull(),
  role: text("role").notNull(),
  synthetic: integer("synthetic").notNull().default(0),
});
export const auth = sqliteTable("auth", {
  token: text("token").primaryKey(),
  userId: text("user_id"),
  participantId: text("participant_id"),
  memberId: text("member_id"),
  expires: integer("expires").notNull(),
});
export const classes = sqliteTable("classes", {
  id: text("id").primaryKey(),
  owner: text("owner").notNull(),
  name: text("name").notNull(),
  joinCode: text("join_code").unique(),
});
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
});
export const grants = sqliteTable(
  "grants",
  {
    sessionId: text("session_id").notNull(),
    userId: text("user_id").notNull(),
  },
  (t) => [uniqueIndex("grant_unique").on(t.sessionId, t.userId)],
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
export const responses = sqliteTable("responses", {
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
});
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
export const limits = sqliteTable("limits", {
  key: text("key").primaryKey(),
  count: integer("count").notNull(),
  expires: integer("expires").notNull(),
});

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
