/**
 * Preload for local performance runs (M11.2): guarantee Commerce never talks to real AWS.
 *
 * Root .env may hold real AWS keys and SQS URLs. dotenv never overrides a key that
 * already exists in process.env, so blanking them here (before src/config.ts runs
 * dotenv) makes Commerce fall back to its local behaviour: SQS is simulated (log only),
 * the AI result consumers stay off, S3 is not configured. Any AWS SDK call that still
 * happens (e.g. IVS auto-provisioning when a session goes live) is sent to a closed
 * local port and fails fast; Commerce already catches that error.
 *
 *   node --require ./perf/no-aws.cjs --import tsx src/server.ts
 */
const blank = [
  "SQS_QUEUE_URL", "SQS_AI_RESULTS_QUEUE_URL", "AI_WORKER_RESULT_QUEUE_URL",
  "AI_WORKER_RESULT_AWS_ACCESS_KEY_ID", "AI_WORKER_RESULT_AWS_SECRET_ACCESS_KEY",
  "S3_BUCKET_NAME", "S3_MEDIA_BUCKET_NAME", "S3_PUBLIC_BASE_URL",
  "AWS_ACCESS_KEY_ID", "AWS_SECRET_ACCESS_KEY", "AWS_SESSION_TOKEN", "AWS_PROFILE",
  "REALTIME_EVENTS_URL",
];
for (const key of blank) process.env[key] = "";
process.env.AWS_ENDPOINT_URL = "http://127.0.0.1:9";
process.env.AWS_SHARED_CREDENTIALS_FILE = "__no_aws_credentials__";
process.env.AWS_CONFIG_FILE = "__no_aws_config__";
process.env.AWS_EC2_METADATA_DISABLED = "true";
console.log("[no-aws] AWS disabled for this process:", blank.filter((k) => process.env[k] === "").length, "keys blanked");
