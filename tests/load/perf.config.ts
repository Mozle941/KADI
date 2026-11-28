export const perfConfig = {
  rooms: 100,
  botsPerRoom: 7,
  durationMs: 5 * 60 * 1_000,
  connectionFailures: 0,
  nonRuleErrors: 0,
  loopbackP95Ms: 200,
  rssGrowthPercent: 20,
  ackTimeoutMs: 15_000,
  smokeDurationEnv: 'LOAD_DURATION_MS',
} as const;
