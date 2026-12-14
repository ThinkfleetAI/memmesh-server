# Lattice demo seeder

Hands-off way to populate any the platform project with realistic event
histories that produce every Lattice pattern kind, plus an
immediately-overdue persona that triggers a `pattern_break` on the next
monitor tick.

Both scripts hit the **public API only** — no embedded seed endpoint, no
env gate, no special build. Re-runnable: contacts are keyed by
`externalIds[lattice-demo]`, events are tagged `source=lattice-demo-seed`,
so a second run skips already-seeded contacts and the purge script can
cleanly remove everything it created.

## Personas

| Key                     | Demonstrates                                                              |
| ----------------------- | ------------------------------------------------------------------------- |
| `sarah-friday-pizza`    | recurring (weekly) + day_of_week + time_of_day + product_preference       |
| `mike-grocery-cadence`  | recurring (3-day) + product_preference                                    |
| `alex-pizza-bundle`     | bundle (pizza + garlic bread) + product_preference                        |
| `jen-channel-sms`       | channel_preference (SMS) + send_time_preference (Tuesday morning)         |
| `dave-overdue-weekly`   | recurring weekly **but last fire ~14 days ago** → produces `pattern_break` |

## Run

```bash
bun run scripts/lattice-demo-seed.ts \
  --base-url=http://localhost:3000 \
  --project-id=<projectId> \
  --chatbot-id=<chatbotId> \
  --token=<api-token>
```

Env-var equivalents (any combination):

```
LATTICE_DEMO_BASE_URL
LATTICE_DEMO_PROJECT_ID
LATTICE_DEMO_CHATBOT_ID
LATTICE_DEMO_TOKEN
LATTICE_DEMO_API_PREFIX   # default /api; set empty for direct local backend
```

Optional flags:

- `--skip-extract` — don't auto-trigger `/lattice/patterns/extract`
- `--skip-monitor` — don't auto-trigger `/lattice/monitor/tick`
- `--api-prefix=` — override the nginx prefix (`/api` in deployed
  environments, empty when hitting the backend directly on
  `http://localhost:3000`)

## Cleanup

```bash
bun run scripts/lattice-demo-purge.ts \
  --base-url=http://localhost:3000 \
  --project-id=<projectId> \
  --chatbot-id=<chatbotId> \
  --token=<api-token>
```

Only deletes contacts whose `externalIds.lattice-demo` matches one of
the persona keys above and the events those contacts have with
`source=lattice-demo-seed`. Active `BehaviorPattern` memory items will
be marked `SUPERSEDED` on the next extractor run.

## What to look at after seeding

The seeder prints clickable URLs at the end. Highlights:

- **Break queue** — Dave's overdue weekly should appear here ranked by
  predicted revenue-at-risk
- **Per-contact pattern page** — Sarah's page should show 4 patterns
  (recurring, day_of_week, time_of_day, product_preference)
- **Memory search** — semantic-search the seeded memories
