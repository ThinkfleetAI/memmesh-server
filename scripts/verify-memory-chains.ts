/**
 * End-to-end verification for the prediction and reasoning chains.
 *
 * Both chains are assembled from parts that pass their own unit tests and have
 * repeatedly failed to work TOGETHER — every real defect found in them so far
 * was a seam, not a component:
 *
 *   - `observe` never attached a subject, so every forward-looking feature was
 *     unreachable for 182k memories;
 *   - `predict` fetched a capped project slice and filtered after, so a subject
 *     with 18 records reported as having none;
 *   - `RecordTrace` shipped with nothing exposing it, so the reasoning corpus
 *     stayed empty and induction had nothing to induce from.
 *
 * None of those are visible to a unit test. All of them are obvious the moment
 * you run the chain end to end and check whether the numbers make sense. That
 * is what this does.
 *
 * It writes into whatever project you point it at — use a scratch project, not
 * a customer's. Everything it creates is tagged so it can be found again.
 *
 *   npx tsx scripts/verify-memory-chains.ts \
 *     --base-url=http://localhost:3000 \
 *     --project-id=<project> \
 *     --token=<api token with memory:write> \
 *     [--chain=prediction|reasoning|both] [--keep]
 *
 * Exit code is non-zero if any check fails, so it can gate a deploy.
 */

type Args = {
  baseUrl: string;
  projectId: string;
  token: string;
  /** Project MCP bearer. Optional — the MCP chain skips loudly without it. */
  mcpToken?: string;
  chain: 'prediction' | 'reasoning' | 'mcp' | 'all';
  keep: boolean;
};

function parseArgs(): Args {
  const get = (k: string): string | undefined =>
    process.argv.find((a) => a.startsWith(`--${k}=`))?.split('=').slice(1).join('=');
  const baseUrl = get('base-url') ?? process.env.MEMORY_BASE_URL;
  const projectId = get('project-id') ?? process.env.MEMORY_PROJECT_ID;
  const token = get('token') ?? process.env.MEMORY_TOKEN;
  if (!baseUrl || !projectId || !token) {
    console.error('usage: --base-url=… --project-id=… --token=… [--mcp-token=…]');
    process.exit(2);
  }
  const chain = (get('chain') ?? 'all') as Args['chain'];
  const mcpToken = get('mcp-token') ?? process.env.MCP_TOKEN;
  return {
    baseUrl: baseUrl.replace(/\/$/, ''),
    projectId,
    token,
    mcpToken,
    chain,
    keep: process.argv.includes('--keep'),
  };
}

const args = parseArgs();

// ─── plumbing ────────────────────────────────────────────────────────

let failures = 0;
let checks = 0;

function check(label: string, ok: boolean, detail?: unknown): boolean {
  checks += 1;
  if (ok) {
    console.log(`  ✓ ${label}`);
  } else {
    failures += 1;
    console.log(`  ✗ ${label}`);
    if (detail !== undefined) console.log(`      ${JSON.stringify(detail)}`);
  }
  return ok;
}

/**
 * A check whose failure makes everything after it meaningless.
 *
 * The first real run made the case for this: seeding silently produced rows
 * with no subject, so `predict` saw nothing — and then three downstream checks
 * PASSED. "Dry run persists nothing" and "re-running does not double" are both
 * trivially true when nothing was scored at all, and "ECE is credible" reads a
 * zero computed from an empty set. Three green ticks on a chain that never ran.
 *
 * A vacuous pass is worse than a failure: it is a green check that certifies
 * nothing, which is the exact thing this harness exists to stop shipping.
 */
function requireCheck(label: string, ok: boolean, detail?: unknown): void {
  if (!check(label, ok, detail)) {
    throw new Error(
      `precondition failed: ${label} — skipping the rest of this chain rather ` +
        'than reporting checks that would pass for want of data',
    );
  }
}

// Route prefixes, for the record — these are easy to get wrong and the harness
// is worth exactly what its paths are. The first run of this script aborted on
// a 404 because it used `/admin-memory/`:
//   /v1/projects/:id/memory                 project memory (observe, traces)
//   /v1/projects/:id/admin/memory           admin (review, confirm, induce)
//   /v1/projects/:id/memory-intelligence    predict, backtest, what-if, match
async function api<T>(method: 'GET' | 'POST', path: string, body?: unknown): Promise<T> {
  const res = await fetch(`${args.baseUrl}/api/v1/projects/${args.projectId}${path}`, {
    method,
    headers: {
      'content-type': 'application/json',
      authorization: `Bearer ${args.token}`,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  if (!res.ok) {
    throw new Error(`${method} ${path} → ${res.status}: ${text.slice(0, 400)}`);
  }
  return (text ? JSON.parse(text) : {}) as T;
}

/** Unique per run, so repeated runs never collide or reuse each other's data. */
const RUN = `verify-${Date.now()}`;
const iso = (daysAgo: number): string =>
  new Date(Date.now() - daysAgo * 86_400_000).toISOString();

// ─── prediction chain ────────────────────────────────────────────────

async function verifyPredictionChain(): Promise<void> {
  console.log('\nPREDICTION CHAIN');
  const subjectId = `${RUN}-subject`;
  const subject = { kind: 'contact', externalId: subjectId };

  // Seed a subject with a KNOWN generative process: one event every 7 days for
  // 12 weeks. Knowing the ground truth is the point — it lets every downstream
  // number be checked against something rather than merely inspected.
  console.log('  seeding 12 weekly events…');
  for (let i = 0; i < 12; i++) {
    await api('POST', '/memory/observe', {
      text: `${subjectId} placed a weekly order (week ${i}).`,
      subject,
      occurredAt: iso(7 * (11 - i)),
    });
  }

  // 1. Attribution. This is the seam that silently broke before: memories
  //    written without a subject are searchable but behaviourally invisible.
  const predicted = await api<{ targetPrediction?: Record<string, unknown> }>(
    'POST',
    '/memory-intelligence/predict',
    { subject, target: { kind: 'event_occurrence', eventType: '', lookbackDays: 365 }, horizonDays: 7 },
  );
  const tp = predicted.targetPrediction ?? {};
  const evidence = (tp.evidenceMemoryIds as string[] | undefined) ?? [];
  // Foundational: if the seeded history is not visible, every number below is
  // computed from an empty set and would report success.
  requireCheck('predict sees the seeded history (attribution + subject-scoped read)', evidence.length > 0, {
    evidence: evidence.length,
    abstentionReason: tp.abstentionReason,
  });

  // 2. Model routing. A 7-day cadence is exactly the case that must NOT be
  //    scored by a Poisson base rate — that was ECE 0.613.
  const explanation = String(tp.explanation ?? '');
  check('a weekly subject is scored on cadence, not a base rate', explanation.includes('cadence'), {
    explanation,
  });

  // 3. Backtest, dry run first — it must refuse or score, never invent.
  const dry = await api<Record<string, number | string>>('POST', '/memory-intelligence/backtest', {
    subject, eventType: '', horizonDays: 7, lookbackDays: 90, cutPoints: 20, persist: false,
  });
  requireCheck('backtest scores the seeded history', Number(dry.predictionsMade) > 0, dry);
  check('backtest dry run persists nothing', Number(dry.persisted) === 0, dry);

  // 4. Persist, then confirm the ledger actually gained rows AND that a second
  //    run does not double them — a doubled calibration set makes conformal
  //    report tighter intervals on identical evidence.
  const first = await api<Record<string, number>>('POST', '/memory-intelligence/backtest', {
    subject, eventType: '', horizonDays: 7, lookbackDays: 90, cutPoints: 20, persist: true,
  });
  const again = await api<Record<string, number>>('POST', '/memory-intelligence/backtest', {
    subject, eventType: '', horizonDays: 7, lookbackDays: 90, cutPoints: 20, persist: true,
  });
  check('backtest persists resolved pairs', Number(first.persisted) > 0, first);
  check('re-running upserts rather than doubling', Number(again.persisted) === Number(first.persisted), {
    first: first.persisted, again: again.persisted,
  });

  // 5. Calibration quality against a KNOWN process. A clockwork subject should
  //    be well calibrated once cadence routing applies; a high ECE here means
  //    the model is wrong, not that the data is hard.
  const ece = Number(first.ece);
  check('ECE is credible for a perfectly regular subject (< 0.25)', ece < 0.25, { ece, brier: first.brier });

  // 6. Counterfactual. The contract that matters is not the delta — it is that
  //    the caveat survives to the caller.
  const whatIf = await api<{ verdict: string; usable: boolean }>('POST', '/memory-intelligence/what-if', {
    subject, targetEventType: '', interventionEventType: 'reminder_sent',
    interventionDaysAgo: [0, 1, 2], horizonDays: 7,
  });
  check('what-if carries the associational caveat', /associational/i.test(whatIf.verdict), {
    verdict: whatIf.verdict.slice(0, 120),
  });
}

// ─── reasoning chain ─────────────────────────────────────────────────

async function verifyReasoningChain(): Promise<void> {
  console.log('\nREASONING CHAIN');
  const topic = `${RUN}-stale-image`;
  const task = `the ${topic} deploy is serving a stale image`;

  // Seed traces of ONE shape. Induction clusters by shape, so several similar
  // traces are what makes a procedure inducible at all.
  console.log('  recording 5 verified traces + 1 unverified…');
  // The shape is UNIQUE PER RUN — run-tagged step text and tool name — so this
  // run's traces cannot cluster with any previous run's. Structural isolation,
  // rather than something each assertion defends against individually.
  //
  // It is here because five successive assertions failed for want of it:
  // support counts answered by accumulated traces, "nothing matched" answered
  // by an earlier run's confirmed procedure, and finally this run's procedure
  // crowded out of a 3-result cap by its own duplicates from four prior runs.
  // Each was the harness assuming a clean slate the environment never promised.
  // Patching them one at a time treated the symptom; the cause is that repeated
  // runs of an identical scenario are indistinguishable to a system whose whole
  // job is noticing that things are the same.
  const tool = `kubectl-${RUN}`;
  const steps = [
    { text: `compare the running digest with the pushed digest [${RUN}]`, tool },
    { text: `confirm the tag was reused [${RUN}]`, tool },
    { text: `redeploy by digest [${RUN}]`, tool },
  ];
  for (let i = 0; i < 5; i++) {
    await api('POST', '/memory/traces', {
      question: `${task} (incident ${i})`,
      steps,
      answer: 'the tag was reused so the rollout never pulled',
      verified: true,
      verification: 'redeployed by digest and the fix held',
      idempotencyKey: `${RUN}-trace-${i}`,
    });
  }
  // One UNVERIFIED trace of the same shape. It must not become method — this is
  // the tri-state invariant the whole reasoning design rests on.
  const unverified = await api<{ traceId: string }>('POST', '/memory/traces', {
    question: `${task} (unchecked)`,
    steps,
    answer: 'guessed it was the tag',
    idempotencyKey: `${RUN}-trace-unverified`,
  });

  // 1. Induction, dry run. Support must count the verified traces only.
  const dry = await api<{ procedures: { support: number; steps: string[]; goal: string; sourceTraceIds?: string[] }[]; tracesAnalyzed: number; truncated?: boolean }>(
    'POST', '/admin/memory/induce-procedures',
    { minSupport: 3, promote: false },
  );
  const mine = dry.procedures.filter((p) => p.goal.toLowerCase().includes('deploy') || p.steps.some((s) => s.includes('digest')));
  check('induction finds a candidate from the seeded traces', mine.length > 0, {
    candidates: dry.procedures.length, tracesAnalyzed: dry.tracesAnalyzed,
  });
  check('the read was not truncated', dry.truncated !== true, { truncated: dry.truncated });

  // 2. The eligibility gate — the invariant the whole reasoning design rests
  //    on: unverified reasoning must never be generalised into method.
  //
  //    Asserted by IDENTITY, not by count. An earlier version checked
  //    `support <= 5` and failed against a support of 15 — which turned out to
  //    be correct behaviour: traces accumulate across runs and cluster by
  //    shape, so three runs of 5 verified traces legitimately produce 15. The
  //    gate was working; the assertion assumed a clean slate the environment
  //    never promised. Checking that this run's unverified trace is absent from
  //    the sources holds regardless of what history is already there.
  if (mine.length > 0) {
    const sources = new Set(mine.flatMap((p) => p.sourceTraceIds ?? []));
    check(
      'the unverified trace is excluded from the induced sources',
      !sources.has(unverified.traceId),
      { unverifiedTraceId: unverified.traceId, support: mine.map((p) => p.support) },
    );
  }

  // 3. Promote, and track THIS RUN's procedure id.
  //
  //    Every assertion below is by identity for the same reason the support
  //    check is. This environment accumulates: a previous run's confirmed
  //    procedure matches the same task, because induction clusters by shape and
  //    every run seeds the same incident. An existence check therefore says
  //    almost nothing — "something matched" was satisfied by a procedure from
  //    an earlier run, and "nothing matched before review" failed for the same
  //    reason while the invariant it tests was perfectly intact.
  //
  //    Worse, it fails in the direction that hides bugs: `matched.length > 0`
  //    would have passed even if THIS run's procedure never matched at all.
  const promoted = await api<{ procedures: { procedureId?: string }[] }>(
    'POST', '/admin/memory/induce-procedures', { minSupport: 3, promote: true },
  );
  const mineIds = new Set(
    promoted.procedures.map((p) => p.procedureId).filter((id): id is string => !!id),
  );
  requireCheck('promotion returned a procedure id to track', mineIds.size > 0, {
    promoted: promoted.procedures.length,
  });

  const idsOf = (r: { procedures: { memoryId: string }[] }): string[] =>
    r.procedures.map((p) => p.memoryId);

  const beforeConfirm = await api<{ procedures: { memoryId: string }[]; candidatesConsidered: number }>(
    'POST', '/memory-intelligence/procedures/match', { task },
  );
  check(
    'this run\'s induced procedure is NOT matchable before review',
    idsOf(beforeConfirm).every((id) => !mineIds.has(id)),
    { matched: idsOf(beforeConfirm), pending: [...mineIds] },
  );

  // 4. Confirm THIS run's candidate, then require that IT — not merely
  //    something — matches the task it was induced from. That is the seam:
  //    the engine synthesises `whenToUse` from cluster tokens during promotion,
  //    and it has to survive a round trip through review and still match the
  //    phrasing that produced it.
  const review = await api<{ id: string; type: string; reviewReason: string }[]>('GET', '/admin/memory/review?limit=100');
  const candidate = review.find(
    (r) => r.type === 'procedure' && r.reviewReason === 'induced_procedure' && mineIds.has(r.id),
  );
  check('this run\'s candidate appears in the review queue as an induced procedure', candidate !== undefined, {
    pending: [...mineIds],
    queueIds: review.filter((r) => r.reviewReason === 'induced_procedure').map((r) => r.id).slice(0, 5),
  });
  if (candidate) {
    await api('POST', `/admin/memory/${candidate.id}/confirm`, { status: 'confirmed' });
    // maxMatches is raised deliberately. The assertion is "does MY procedure
    // match this task at all", not "is it in the top three" — and the default
    // cap of 3 turns it into the latter.
    //
    // That distinction is not hypothetical. Per-run shape isolation stopped
    // runs from CLUSTERING together, but the task phrasing still overlaps
    // almost entirely: of six task tokens, five ("verify", "stale", "image",
    // "deploy", "serving") are shared by every run and only the run id differs.
    // So every earlier run's procedure still matches this run's task about as
    // well, and once enough have accumulated the freshly confirmed one is
    // ranked out of a three-result window.
    const afterConfirm = await api<{ procedures: { memoryId: string; triggerScore: number }[] }>(
      'POST', '/memory-intelligence/procedures/match', { task, maxMatches: 20 },
    );
    check(
      'the procedure THIS run induced matches the task it was induced from',
      idsOf(afterConfirm).includes(candidate.id),
      { confirmed: candidate.id, matched: idsOf(afterConfirm) },
    );
  }

  // 5. Abstention. Matching must return NOTHING for an unrelated task — an
  //    inapplicable procedure is worse than none, because a model follows it.
  const unrelated = await api<{ procedures: unknown[] }>('POST', '/memory-intelligence/procedures/match', {
    task: 'what is our parental leave policy',
  });
  check('matching abstains on an unrelated task', unrelated.procedures.length === 0, {
    matched: unrelated.procedures.length,
  });
}

// ─── MCP chain ───────────────────────────────────────────────────────

/** One JSON-RPC call against the project's hosted MCP server. */
async function mcp<T = unknown>(method: string, params?: unknown): Promise<T> {
  const res = await fetch(
    `${args.baseUrl}/api/v1/projects/${args.projectId}/mcp-server/http`,
    {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        accept: 'application/json, text/event-stream',
        authorization: `Bearer ${args.mcpToken}`,
      },
      body: JSON.stringify({ jsonrpc: '2.0', id: Date.now(), method, params }),
    },
  );
  const text = await res.text();
  if (!res.ok) throw new Error(`MCP ${method} → ${res.status}: ${text.slice(0, 300)}`);
  // The streamable-HTTP transport may answer as SSE; take the first data frame.
  const payload = text.startsWith('event:') || text.startsWith('data:')
    ? text.split('\n').find((l) => l.startsWith('data:'))?.slice(5).trim() ?? '{}'
    : text;
  const parsed = JSON.parse(payload);
  if (parsed.error) throw new Error(`MCP ${method} error: ${JSON.stringify(parsed.error)}`);
  return parsed.result as T;
}

/** Flatten an MCP tool result's content blocks to text. */
function toolText(result: { content?: { type: string; text?: string }[] }): string {
  return (result.content ?? []).map((c) => c.text ?? '').join('\n');
}

/**
 * The transport agents actually consume.
 *
 * Everything else here goes over HTTP, which is how operators and the console
 * reach the engine — not how an agent does. The MCP tools carry their own
 * contract in their DESCRIPTIONS and their response wording, and none of that
 * is exercised by an HTTP check. Two things in particular have never been
 * verified over this transport:
 *
 *   * the `verified` tri-state surviving the tool boundary — an agent omitting
 *     the field must not be recorded as having claimed success;
 *   * the empty-match wording, which is the entire contract of memory_how_to.
 *     An agent is told to stop looking and rely on its own judgment, so that
 *     sentence has to say what it means.
 */
async function verifyMcpChain(): Promise<void> {
  console.log('\nMCP CHAIN');
  if (!args.mcpToken) {
    // Skip LOUDLY, matching how the brain suite treats a missing MCP token: an
    // unconfigured suite must never masquerade as a passing one.
    console.log('  ! skipped: no MCP token configured (pass --' + 'mcp-' + 'token or set the env var)');
    console.log('    the agent-facing surface is therefore UNVERIFIED in this run');
    return;
  }

  await mcp('initialize', {
    protocolVersion: '2024-11-05',
    capabilities: {},
    clientInfo: { name: 'verify-memory-chains', version: '1' },
  });

  // 1. Registration. A tool that isn't listed can never be called, and nothing
  //    else in the suite would notice its absence.
  const listed = await mcp<{ tools: { name: string }[] }>('tools/list');
  const names = new Set((listed.tools ?? []).map((t) => t.name));
  requireCheck('the reasoning tools are registered on the MCP server',
    names.has('memory_record_trace') && names.has('memory_how_to'),
    { tools: [...names].sort() });

  const topic = `${RUN}-mcp-rollback`;
  const task = `the ${topic} release needs rolling back`;
  // Run-unique shape, for the same reason as the reasoning chain above.
  const mcpTool = `kubectl-${RUN}-mcp`;
  const steps = [
    { text: `check the previous release digest [${RUN}]`, tool: mcpTool },
    { text: `roll the deployment back [${RUN}]`, tool: mcpTool },
  ];

  // 2. The tri-state across the tool boundary. These two calls differ ONLY in
  //    whether `verified` is sent, and must be acknowledged differently — an
  //    agent that omits it has not claimed its answer was right, and recording
  //    that as an exemplar is how unverified reasoning becomes "method".
  const asExemplar = toolText(await mcp('tools/call', {
    name: 'memory_record_trace',
    arguments: {
      question: `${task} (checked)`, steps,
      answer: 'rolled back to the prior digest',
      verified: true, verification: 'smoke asserted the rollback',
    },
  }));
  check('a verified trace is acknowledged as an exemplar',
    /verified exemplar|induced into a procedure/i.test(asExemplar), { reply: asExemplar.slice(0, 160) });

  const asUnverified = toolText(await mcp('tools/call', {
    name: 'memory_record_trace',
    arguments: { question: `${task} (unchecked)`, steps, answer: 'probably the digest' },
  }));
  check('an unverified trace is acknowledged as NOT generalisable',
    /unverified|will not be generalised/i.test(asUnverified), { reply: asUnverified.slice(0, 160) });
  check('the two are told apart', asExemplar !== asUnverified,
    { exemplar: asExemplar.slice(0, 80), unverified: asUnverified.slice(0, 80) });

  // 3. The empty-match contract. This is the sentence an agent acts on, and it
  //    has to read as a COMPLETE answer rather than a lookup failure.
  const noMatch = toolText(await mcp('tools/call', {
    name: 'memory_how_to',
    arguments: { task: 'what is our parental leave policy' },
  }));
  check('an unmatched task returns a complete answer, not an error',
    /no established method|own judgment|no procedures/i.test(noMatch), { reply: noMatch.slice(0, 200) });
  check('the empty answer does not read as a failure',
    !/error|failed|could not/i.test(noMatch), { reply: noMatch.slice(0, 200) });
}

// ─── main ────────────────────────────────────────────────────────────

async function main(): Promise<void> {
  console.log(`verifying against ${args.baseUrl} project=${args.projectId} run=${RUN}`);
  // Each chain runs independently: an abort in one must not hide the other's
  // result, or a single early failure conceals everything behind it — which is
  // how the reasoning chain went untested on the first run.
  for (const [name, fn] of [
    ['prediction', verifyPredictionChain],
    ['reasoning', verifyReasoningChain],
    ['mcp', verifyMcpChain],
  ] as const) {
    if (args.chain !== 'all' && args.chain !== name) continue;
    try {
      await fn();
    } catch (err) {
      failures += 1;
      console.log(`  ! ${name} chain aborted: ${err instanceof Error ? err.message : err}`);
    }
  }

  console.log(`\n${checks - failures}/${checks} checks passed`);
  if (!args.keep) {
    console.log(`(data is tagged ${RUN}; pass --keep to leave it obvious, or clean it up manually)`);
  }
  process.exit(failures === 0 ? 0 : 1);
}

main().catch((err) => {
  console.error('\nverification aborted:', err instanceof Error ? err.message : err);
  process.exit(1);
});
