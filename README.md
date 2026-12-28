# Feature Flags

A small feature flag service with deterministic percentage rollout, user overrides, persistent configuration, and an HTTP API. The same user receives the same rollout decision across restarts because the bucket is derived from the flag key and user ID.

Run with Node.js 20 or newer. Set `ADMIN_KEY` and start with `npm start`. `PUT /flags/:key` and `GET /flags` require `Authorization: Bearer <ADMIN_KEY>`. `GET /evaluate?key=new-checkout&user=user-42&tenant=team-a` returns a decision and reason. A flag has `key`, `enabled`, `rollout` from 0 to 100, and optional user and tenant allow/deny lists.

```json
{"key":"new-checkout","enabled":true,"rollout":25,"allowUsers":["internal-user"]}
```

Run `npm test` for rollout, override, persistence, and API checks. Use TLS and an identity-aware gateway for deployments beyond loopback. A shared transactional store is needed for multiple service instances.

For multivariate experiments, add `variants` such as `[{"name":"control","weight":50},{"name":"new","weight":50}]`. Weights must total 100. Variant assignment is stable for the same flag and user.
