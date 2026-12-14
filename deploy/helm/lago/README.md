# Lago — billing

Lago runs as a **Helm release**, not as raw manifests. Everything in the `lago`
namespace except two secrets is rendered by the chart, so the way to change it
is `helm upgrade` with `values.yaml` — applying hand-written YAML would fight
Helm on the next upgrade.

```
chart       lago-1.27.1
appVersion  1.32.4
release     lago  ·  namespace lago  ·  revision 18, deployed 2026-06-09
```

## ⚠ The running images are ahead of this chart

`lago-api`'s Deployment is at **revision 33** while the Helm release is at
**revision 18**. Container images were changed with `kubectl` rather than through
Helm, so the live state and the chart's rendered output have diverged:

| | running | in `values.yaml` |
|---|---|---|
| api / all workers | `thinkfleet/lago-api:20260804-thinkfleet-c0744d5` | `version: 1.46.0` |
| front | `thinkfleet/lago-front:v1.46.0-thinkfleet-8660c68` | `version: 1.46.0` |

These are custom ThinkFleet builds in our own ECR, not upstream Lago images.
**A `helm upgrade` from this file alone will roll them back to whatever the
chart's default repository and `version` resolve to, and billing will restart on
different code.**

Reconcile before the next upgrade — set the image repository and tag explicitly
in `values.yaml` so the chart renders what is actually running. Until that is
done, treat `helm upgrade` as an unsafe operation here.

## Secrets are external and stay external

The chart consumes two secrets it does not create. Both are hand-managed; do not
add their values to `values.yaml`.

**`lago-external-creds`** — referenced by `global.existingSecret` and
`encryption.existingSecret`:

| key | purpose |
|---|---|
| `databaseUrl` | Aurora `thinkfleet-prod`, database `lago_production` |
| `redisUrl`, `redisCacheUrl` | ElastiCache `engageit-redis`, **db 11** |
| `encryptionPrimaryKey`, `encryptionDeterministicKey`, `encryptionKeyDerivationSalt` | Rails record encryption — **rotating these makes existing encrypted columns unreadable** |
| `awsS3AccessKeyId`, `awsS3SecretAccessKey` | invoice PDF storage, bucket `thinkfleet-lago-prod` |
| `googleAuthClientId`, `googleAuthClientSecret` | admin SSO |
| `smtpUsername`, `smtpPassword` | unused — `global.smtp.enabled: false` |
| `license` | Lago licence key |

**`lago-secrets`** — `rsaPrivateKey`, `secretKeyBase`. Rails signing material.
Changing `secretKeyBase` invalidates every existing session and signed cookie.

Neither secret carries Helm ownership labels, so `helm upgrade` leaves both
alone. That is why the 2026-08-27 Redis migration (below) survives an upgrade.

## History worth keeping

**2026-08-27 — Redis moved to ElastiCache.** `redisUrl` and `redisCacheUrl` were
repointed from a self-managed EC2 (`10.0.134.207`, single-AZ, unmanaged, last
snapshot seven weeks old) to `engageit-redis`, keeping db index 11. Verified
before cutover that all 14 Sidekiq queues were empty and the scheduled and retry
sets were zero, so no billing jobs were in flight; verified after that 7 Sidekiq
processes registered against the new host. The 481 entries in the Sidekiq dead
set were not migrated — they are already-failed jobs, and the old instance still
holds them until it is terminated.

Cluster mode stays **disabled** on that ElastiCache. Sidekiq keeps a queue's keys
together, and enabling cluster mode would need hash tags to avoid splitting them
across slots.

**Postgres was already on Aurora** before this work. A stale
`thinkfleet/lago/production` entry in AWS Secrets Manager still points at the old
EC2 host and caused a false alarm during the migration — nothing reads it (no
Lago deployment mounts a CSI volume), but it should be corrected or deleted.

## Checking for drift

```sh
helm get values lago -n lago | diff -u - <(tail -n +14 values.yaml)   # chart config
kubectl get deploy -n lago -o custom-columns=\
NAME:.metadata.name,REV:.metadata.annotations.'deployment\.kubernetes\.io/revision'
```

A deployment revision far ahead of the Helm release revision means something was
patched outside Helm — which is exactly how the image divergence above happened.
