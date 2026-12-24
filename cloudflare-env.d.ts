declare namespace Cloudflare {
  interface Env {
    DB?: D1Database;
    GUARDIAN_OWNER_USER_ID?: string;
    STAFF_INVITE?: string;
    BUCKET?: R2Bucket;
    AI_API_KEY?: string;
    AI_BASE_URL?: string;
    AI_MODEL?: string;
    AI_TIMEOUT_MS?: string;
  }
}
