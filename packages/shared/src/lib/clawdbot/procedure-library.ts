import { ProceduralMemoryMetadata } from './procedural-memory'

/**
 * The starter procedure library — seed method for a brain that has none yet.
 *
 * ## Why a canned library exists at all
 *
 * The reasoning layer has a cold-start problem. Procedures are induced from
 * verified traces, so a brand-new project opens to an empty library and looks
 * like nothing: there is no method to retrieve, so agents re-derive approaches,
 * so no distinctive traces accumulate. Seeding breaks that circle by giving the
 * matcher something to fire on from day one, and — more importantly — by giving
 * a team something concrete to EDIT. Correcting "that is not how we roll back"
 * is a far easier act than authoring a procedure from a blank page, and the
 * correction is exactly the signal that makes the library theirs.
 *
 * ## Why these land PENDING, not confirmed
 *
 * These are generic vendor content. They describe how the job is commonly done,
 * not how it is done HERE — the namespace is wrong, the tool is wrong, the
 * approval step your org requires is missing. A procedure is an instruction a
 * model follows, so shipping these pre-confirmed would put a stranger's runbook
 * into your agents' hands under the authority of your own memory. They go to
 * the review queue like any other candidate, and a steward keeps, edits, or
 * discards each one.
 *
 * ## Why THESE domains
 *
 * Chosen on one criterion: **how cheaply can a step be verified?** Procedural
 * memory pays off where a step either worked or did not — a pod is running or
 * it is not, a reconciliation balances or it does not, an access review has an
 * owner sign-off or it does not. In those domains a weak model constrained to
 * small checkable steps is reliable, and the procedure can be improved from
 * outcomes. Domains whose verification is as hard as the work itself (open-ended
 * strategy, design taste, novel research) are deliberately absent: a procedure
 * there is just prose with extra confidence, and it would degrade the library by
 * teaching the matcher to fire on questions it cannot actually help with.
 *
 * Every step that maps to a real command names its tool, because a step naming
 * a tool is the difference between method a model reads and method it can
 * replay. Steps that are judgment calls deliberately name none.
 */

export type ProcedurePack = {
    /** Stable id — referenced by the install request, so never rename one. */
    id: string
    name: string
    /** Grouping shown in the picker. */
    domain: string
    /** One line on what this pack covers. */
    description: string
    /**
     * What makes this domain suit procedural memory — shown in the picker so the
     * choice is informed rather than a checkbox exercise.
     */
    whyItFits: string
    procedures: ProceduralMemoryMetadata[]
}

export const PROCEDURE_PACKS: ProcedurePack[] = [
    // ─── Kubernetes / EKS ────────────────────────────────────────────
    {
        id: 'k8s-eks',
        name: 'Kubernetes & EKS',
        domain: 'DevOps',
        description:
            'Rollouts, stale images, crash loops, node pressure, and stuck volumes on EKS.',
        whyItFits:
            'Every step has an observable result — a pod is Running or it is not, a digest matches or it does not — so an agent can check its own work at each stage.',
        procedures: [
            {
                goal: 'Roll back a bad deployment safely',
                whenToUse:
                    'a deploy has just gone out and the service is failing, erroring, or failing its smoke test',
                steps: [
                    {
                        text: 'Confirm the failure started with the deploy rather than coinciding with it — compare the failure onset to the rollout timestamp',
                        tool: 'kubectl',
                        pitfall:
                            'rolling back an unrelated failure hides the real cause and costs you the only clean signal you had',
                    },
                    {
                        text: 'Capture the current state before changing it: describe the deployment and save the failing pod logs',
                        tool: 'kubectl',
                        pitfall:
                            'a rollback destroys the evidence, and the postmortem then has nothing to work from',
                    },
                    {
                        text: 'Roll back to the previous revision, naming the namespace explicitly',
                        tool: 'kubectl',
                        pitfall:
                            'omitting the namespace targets whatever the current context is, which is how a production rollback happens by accident',
                    },
                    {
                        text: 'Watch the rollout to completion rather than assuming it succeeded',
                        tool: 'kubectl',
                    },
                    {
                        text: 'Verify recovery against the symptom you started from, not against pod status alone',
                    },
                ],
                failureModes: [
                    'Editing a live ConfigMap or Deployment by hand to "just fix it" — the change is invisible to git and silently overwritten by the next deploy',
                    'Scaling to zero and back as a substitute for a rollback; it restarts the same broken image',
                ],
            },
            {
                goal: 'Diagnose a deployment serving a stale image',
                whenToUse:
                    'a deploy reported success but the running service is still on old behaviour or an old build',
                steps: [
                    {
                        text: 'Read the image reference the Deployment actually specifies',
                        tool: 'kubectl',
                    },
                    {
                        text: 'Read the image DIGEST the running pod resolved, not the tag',
                        tool: 'kubectl',
                        pitfall:
                            'a mutable tag like :latest can point at a new image while every running pod still holds the old digest',
                    },
                    {
                        text: 'Compare that digest to the digest of the image the pipeline pushed',
                        tool: 'crane',
                    },
                    {
                        text: 'If they differ, force a fresh pull by deploying the digest rather than the tag',
                        tool: 'kubectl',
                    },
                    {
                        text: 'If they match, the deploy is not the problem — the build published the wrong content, so investigate the pipeline instead',
                    },
                ],
                failureModes: [
                    'Concluding a deploy worked because the rollout succeeded; a rollout reports on pod replacement, not on image content',
                    'Restarting pods repeatedly hoping for a fresh pull, with imagePullPolicy set to IfNotPresent',
                ],
            },
            {
                goal: 'Triage a pod in CrashLoopBackOff',
                whenToUse:
                    'a pod is restarting repeatedly and never reaches a ready state',
                steps: [
                    {
                        text: 'Read the logs of the PREVIOUS container instance, not the current one',
                        tool: 'kubectl',
                        pitfall:
                            'the current instance is usually too young to have logged the failure yet',
                    },
                    {
                        text: 'Check the last termination reason and exit code in the pod status',
                        tool: 'kubectl',
                        pitfall:
                            'exit code 137 is an OOM kill, not an application bug — treating it as one wastes the whole investigation',
                    },
                    {
                        text: 'Check the events on the pod for scheduling, image pull, and mount failures',
                        tool: 'kubectl',
                    },
                    {
                        text: 'Separate a failing readiness probe from a failing process — a healthy process behind a wrong probe path looks identical from outside',
                    },
                ],
                failureModes: [
                    'Raising memory limits to stop an OOM kill without checking whether the container leaks; it moves the crash later, not away',
                ],
            },
            {
                goal: 'Resolve pods stuck Pending on node pressure',
                whenToUse:
                    'pods will not schedule and remain Pending, or nodes report disk or memory pressure',
                steps: [
                    {
                        text: 'Read the scheduling failure from the pod events — it names the constraint that could not be met',
                        tool: 'kubectl',
                    },
                    {
                        text: 'Compare requested CPU and memory against allocatable capacity per node',
                        tool: 'kubectl',
                        pitfall:
                            'allocatable is materially lower than capacity; comparing against capacity makes the cluster look like it has room it does not have',
                    },
                    {
                        text: 'Check whether taints, node selectors, or topology constraints are excluding otherwise-usable nodes',
                        tool: 'kubectl',
                    },
                    {
                        text: 'Confirm the cluster autoscaler saw the pending pod and record why it declined to scale',
                        tool: 'kubectl',
                    },
                ],
                failureModes: [
                    'Adding nodes to fix a constraint that is not capacity — a taint or affinity rule will exclude the new nodes exactly as it excluded the old ones',
                ],
            },
        ],
    },

    // ─── AWS RDS ─────────────────────────────────────────────────────
    {
        id: 'aws-rds',
        name: 'AWS RDS & Aurora',
        domain: 'DevOps',
        description:
            'Connection exhaustion, slow queries, storage growth, failover, and restores.',
        whyItFits:
            'Database symptoms are measurable and the corrective steps are checkable, which makes them safe to hand to an agent under a review gate.',
        procedures: [
            {
                goal: 'Diagnose connection exhaustion',
                whenToUse:
                    'the application reports it cannot get a database connection, or connection counts are at their ceiling',
                steps: [
                    {
                        text: 'Compare current connections against max_connections for the instance class',
                        tool: 'psql',
                    },
                    {
                        text: 'Group open connections by state and by application to find which client is holding them',
                        tool: 'psql',
                        pitfall:
                            'a pile of idle-in-transaction connections is an application bug leaking transactions, not an under-sized database',
                    },
                    {
                        text: 'Check whether pooler settings changed or a deploy raised replica count — pool size multiplies by instance count',
                    },
                    {
                        text: 'Terminate only demonstrably abandoned sessions, and record what they were',
                        tool: 'psql',
                        pitfall:
                            'terminating an active transaction rolls back work someone is waiting on',
                    },
                ],
                failureModes: [
                    'Raising max_connections as the first move — memory per connection is real, and this trades an outage now for a worse one later',
                ],
            },
            {
                goal: 'Track down a slow query that appeared suddenly',
                whenToUse:
                    'database latency has risen without a corresponding rise in traffic',
                steps: [
                    {
                        text: 'Identify the top statements by total time from pg_stat_statements',
                        tool: 'psql',
                        pitfall:
                            'sorting by mean time hides a cheap query being run a million times, which is the more common cause',
                    },
                    {
                        text: 'Read the actual execution plan for the offending statement',
                        tool: 'psql',
                    },
                    {
                        text: 'Check whether the planner statistics are stale for the tables involved',
                        tool: 'psql',
                    },
                    {
                        text: 'Confirm the cause by correlating the change with a deploy, a data-volume threshold, or an index change — do not stop at "it is slow"',
                    },
                ],
                failureModes: [
                    'Adding an index directly on a large busy table without CONCURRENTLY; it takes a write lock and turns a slowdown into an outage',
                ],
            },
            {
                goal: 'Respond to RDS storage filling up',
                whenToUse:
                    'free storage space is falling toward zero or a low-storage alarm has fired',
                steps: [
                    {
                        text: 'Establish the growth rate from the storage metric before acting — it decides whether you have hours or minutes',
                        tool: 'aws',
                    },
                    {
                        text: 'Identify the largest tables and indexes, and check for bloat',
                        tool: 'psql',
                    },
                    {
                        text: 'Check whether WAL or replication slots are retaining storage because a replica is lagging or gone',
                        tool: 'psql',
                        pitfall:
                            'an orphaned replication slot retains WAL forever and will refill the disk no matter how much you add',
                    },
                    {
                        text: 'Only after the cause is known, extend storage — and confirm storage autoscaling is enabled with a sane ceiling',
                        tool: 'aws',
                    },
                ],
                failureModes: [
                    'Deleting rows to reclaim space; without a vacuum the space is not returned to the filesystem, and the delete generates more WAL',
                ],
            },
        ],
    },

    // ─── OpenShift ───────────────────────────────────────────────────
    {
        id: 'openshift',
        name: 'OpenShift',
        domain: 'DevOps',
        description:
            'Routes, image streams, security context constraints, and build configs.',
        whyItFits:
            'OpenShift adds specific failure modes on top of Kubernetes that generic k8s method silently gets wrong — most of all its security defaults.',
        procedures: [
            {
                goal: 'Debug a route returning 503',
                whenToUse:
                    'an OpenShift route returns 503 while the underlying pods look healthy',
                steps: [
                    {
                        text: 'Confirm the service actually has endpoints — a service selecting no pods is the usual cause',
                        tool: 'oc',
                        pitfall:
                            'the pods can be Running and still not be selected if labels do not match the service selector',
                    },
                    {
                        text: 'Check the route targets the right service and port name',
                        tool: 'oc',
                    },
                    {
                        text: 'Check TLS termination mode against what the backend expects',
                        tool: 'oc',
                        pitfall:
                            'edge termination in front of a TLS-expecting backend fails in a way that looks like the app is down',
                    },
                    {
                        text: 'Read the router pod logs for the specific rejection',
                        tool: 'oc',
                    },
                ],
                failureModes: [],
            },
            {
                goal: 'Fix a pod refused by a security context constraint',
                whenToUse:
                    'a workload that runs elsewhere fails to start on OpenShift with a permissions or SCC error',
                steps: [
                    {
                        text: 'Read the exact SCC denial from the pod events — it names the constraint that was violated',
                        tool: 'oc',
                    },
                    {
                        text: 'Check whether the image requires a fixed UID or root, which the restricted SCC forbids',
                        pitfall:
                            'many public images assume root; that assumption is what breaks, not your configuration',
                    },
                    {
                        text: 'Prefer making the image run as an arbitrary non-root UID over granting a broader SCC',
                        pitfall:
                            'granting anyuid to get unblocked converts a container-level problem into a cluster-level security exception that nobody revisits',
                    },
                    {
                        text: 'If an SCC really is required, bind it to a dedicated service account rather than the default one',
                        tool: 'oc',
                    },
                ],
                failureModes: [
                    'Granting privileged or anyuid as a first response — it usually works immediately, which is exactly why it survives into production',
                ],
            },
        ],
    },

    // ─── Jenkins / CI ────────────────────────────────────────────────
    {
        id: 'jenkins-ci',
        name: 'Jenkins & CI pipelines',
        domain: 'DevOps',
        description:
            'Flaky builds, stuck agents, credential rotation, and pipeline triage.',
        whyItFits:
            'A build either passes or fails, so CI is the cheapest verification surface there is — and flaky tests are a place teams repeatedly re-derive the same investigation.',
        procedures: [
            {
                goal: 'Investigate a build that fails intermittently',
                whenToUse:
                    'a pipeline fails sometimes and passes on re-run with no code change',
                steps: [
                    {
                        text: 'Re-run the same commit before investigating — establish whether it is genuinely intermittent rather than a real failure someone re-ran into passing',
                        tool: 'jenkins-cli',
                    },
                    {
                        text: 'Collect the failure across several runs and look for what varies: agent, ordering, timing, or shared external state',
                        pitfall:
                            'a single failing run cannot distinguish flakiness from a real bug, and teams routinely spend a day on that confusion',
                    },
                    {
                        text: 'Check whether failures cluster on one agent — if so, the agent is the suspect, not the test',
                        tool: 'jenkins-cli',
                    },
                    {
                        text: 'Quarantine the test with an owner and a deadline rather than disabling it silently',
                        pitfall:
                            'a disabled test with no owner never comes back, and the coverage loss is invisible',
                    },
                ],
                failureModes: [
                    'Adding a sleep to make a timing-dependent test pass; it hides the race and slows every future run',
                    'Concluding "CI is flaky" as a whole — it prevents anyone from finding the specific cause',
                ],
            },
            {
                goal: 'Recover a stuck or offline build agent',
                whenToUse:
                    'jobs are queued and not starting, or an agent shows as offline',
                steps: [
                    {
                        text: 'Check the queue for the reason jobs are not being assigned — it usually names the missing label or the blocked resource',
                        tool: 'jenkins-cli',
                    },
                    {
                        text: 'Check disk space on the agent before anything else; a full workspace volume presents as a hung agent',
                        tool: 'ssh',
                    },
                    {
                        text: 'Confirm whether the agent process is alive but disconnected, or genuinely gone — the remedies differ',
                        tool: 'ssh',
                    },
                    {
                        text: 'Drain the agent before restarting it so in-flight builds fail cleanly instead of vanishing',
                        tool: 'jenkins-cli',
                    },
                ],
                failureModes: [
                    'Restarting the Jenkins controller to fix one bad agent, which interrupts every running build',
                ],
            },
            {
                goal: 'Rotate a credential used by pipelines',
                whenToUse:
                    'a shared credential, token, or key used by CI must be replaced',
                steps: [
                    {
                        text: 'Find every job and shared library that consumes the credential id before changing anything',
                        tool: 'jenkins-cli',
                        pitfall:
                            'rotating first and discovering consumers afterwards means finding them from the resulting broken builds',
                    },
                    {
                        text: 'Create the replacement alongside the old one so both are briefly valid',
                    },
                    {
                        text: 'Cut consumers over and confirm a green build on each before proceeding',
                    },
                    {
                        text: 'Revoke the old credential and confirm it is actually dead rather than merely unreferenced',
                        pitfall:
                            'an unreferenced but still-valid credential is a live secret nobody is watching',
                    },
                ],
                failureModes: [
                    'Pasting the new secret into a job definition or a build log; anything echoed in a pipeline is retained in build history',
                ],
            },
        ],
    },

    // ─── Incident response ───────────────────────────────────────────
    {
        id: 'incident-response',
        name: 'Incident response',
        domain: 'Reliability',
        description:
            'Severity triage, comms, mitigation-before-diagnosis, and postmortems.',
        whyItFits:
            'Incidents are where re-deriving an approach is most expensive and where teams most often have an established method that lives only in senior people’s heads.',
        procedures: [
            {
                goal: 'Triage and declare a production incident',
                whenToUse:
                    'a production problem is reported and it is not yet clear how serious it is',
                steps: [
                    {
                        text: 'State the user-visible symptom in one sentence before touching anything',
                        pitfall:
                            'an investigation that starts from a suspected cause tends to find that cause whether or not it is real',
                    },
                    {
                        text: 'Assign a severity from impact, not from cause — who is affected and what can they not do',
                    },
                    {
                        text: 'Name an incident lead; the lead coordinates and does not debug',
                        pitfall:
                            'the most knowledgeable person leading is how an incident loses both its coordinator and its best debugger',
                    },
                    {
                        text: 'Mitigate before diagnosing when a mitigation exists — restore service first, understand it after',
                    },
                    {
                        text: 'Keep a timestamped log of actions taken as they are taken',
                        pitfall:
                            'reconstructing the timeline afterwards produces a tidy story rather than what happened',
                    },
                ],
                failureModes: [
                    'Multiple people making changes at once, so no one can attribute the recovery — or the worsening — to any action',
                ],
            },
            {
                goal: 'Run a blameless postmortem',
                whenToUse: 'an incident has been resolved and needs writing up',
                steps: [
                    {
                        text: 'Reconstruct the timeline from logs and the incident channel, not from memory',
                    },
                    {
                        text: 'Ask what made the failure possible and what made it hard to see, separately',
                    },
                    {
                        text: 'Identify the detection gap explicitly — how long until anyone knew, and what would have shortened it',
                        pitfall:
                            'postmortems that only address the cause leave the same blindness in place for the next, different failure',
                    },
                    {
                        text: 'Write action items with an owner and a date, and drop any that have neither',
                    },
                ],
                failureModes: [
                    'Recording "human error" as a cause; it explains nothing and stops the analysis exactly where it should begin',
                ],
            },
        ],
    },

    // ─── Finance: close ──────────────────────────────────────────────
    {
        id: 'finance-close',
        name: 'Month-end close',
        domain: 'Finance',
        description:
            'Reconciliations, accruals, flux analysis, and close checklist discipline.',
        whyItFits:
            'Accounting is the strongest possible fit: a reconciliation balances or it does not, so every step is verifiable and the method is genuinely repeatable month over month.',
        procedures: [
            {
                goal: 'Reconcile a balance sheet account',
                whenToUse:
                    'closing the period and an account balance must be substantiated',
                steps: [
                    {
                        text: 'Pull the general-ledger ending balance for the period being closed',
                    },
                    {
                        text: 'Pull the independent supporting source — bank statement, subledger, or third-party report',
                        pitfall:
                            'reconciling the ledger against a report derived from the same ledger proves nothing',
                    },
                    {
                        text: 'Age and explain each reconciling item individually',
                    },
                    {
                        text: 'Escalate any unexplained difference rather than posting a plug to make it balance',
                        pitfall:
                            'a plug entry makes the reconciliation look complete and destroys the only signal that something is wrong',
                    },
                    {
                        text: 'Attach the evidence to the reconciliation and record the preparer and reviewer',
                    },
                ],
                failureModes: [
                    'Carrying an unexplained reconciling item forward month after month until it is too old to investigate',
                ],
            },
            {
                goal: 'Record period-end accruals',
                whenToUse:
                    'closing a period where goods or services were received but not yet invoiced',
                steps: [
                    {
                        text: 'Review open purchase orders and goods-received-not-invoiced for the period',
                    },
                    {
                        text: 'Confirm the expense belongs to this period based on when the service was delivered, not when the invoice arrived',
                    },
                    {
                        text: 'Book the accrual with a documented basis for the estimate',
                        pitfall:
                            'an accrual without a stated basis cannot be reviewed, defended in audit, or trued up sensibly',
                    },
                    {
                        text: 'Confirm the prior period accrual reversed as expected',
                        pitfall:
                            'a missed reversal double-counts the expense and is usually caught two periods later',
                    },
                ],
                failureModes: [],
            },
            {
                goal: 'Perform flux analysis on the P&L',
                whenToUse:
                    'the close is substantially complete and results need review before reporting',
                steps: [
                    {
                        text: 'Compare each line against both prior period and budget, and set a materiality threshold before looking',
                        pitfall:
                            'choosing the threshold after seeing the variances is how uncomfortable ones get judged immaterial',
                    },
                    {
                        text: 'Explain every variance above the threshold with a specific business driver',
                    },
                    {
                        text: 'Treat an unexplainable variance as a possible posting error and trace it to source',
                    },
                    {
                        text: 'Check that explanations are consistent with what operations actually reported doing that period',
                    },
                ],
                failureModes: [
                    'Explaining a variance as "timing" without saying what shifted and when it reverses — it is the explanation that hides real errors',
                ],
            },
        ],
    },

    // ─── Finance: AP/AR ──────────────────────────────────────────────
    {
        id: 'finance-ap-ar',
        name: 'AP & AR operations',
        domain: 'Finance',
        description:
            'Invoice exceptions, three-way match, collections, and payment runs.',
        whyItFits:
            'High-volume, rule-driven, and checkable — the kind of work where an agent replaying an established method saves the most time and a wrong step is caught immediately.',
        procedures: [
            {
                goal: 'Resolve an invoice that fails three-way match',
                whenToUse:
                    'an invoice does not match its purchase order and goods receipt',
                steps: [
                    {
                        text: 'Identify which of the three documents disagrees — price, quantity, or receipt',
                    },
                    {
                        text: 'Check for a partial delivery or a split shipment before treating it as an error',
                    },
                    {
                        text: 'Route a price variance to the PO owner and a quantity variance to receiving; they are different problems with different owners',
                    },
                    {
                        text: 'Hold payment until the variance is resolved or formally approved within tolerance',
                        pitfall:
                            'paying to clear an ageing queue is how duplicate and fraudulent invoices get through',
                    },
                ],
                failureModes: [
                    'Adjusting the PO to match the invoice; it makes the exception disappear without anyone deciding the price was acceptable',
                ],
            },
            {
                goal: 'Work an aged receivable',
                whenToUse: 'an invoice is past due and collection has stalled',
                steps: [
                    {
                        text: 'Confirm the invoice was actually delivered and to the right contact before chasing payment',
                        pitfall:
                            'a large share of "late" invoices were never received by anyone who could pay them',
                    },
                    {
                        text: 'Check for a dispute or credit note in flight — chasing a disputed invoice damages the relationship and does not collect',
                    },
                    {
                        text: 'Escalate on the documented schedule rather than ad hoc',
                    },
                    {
                        text: 'Record every contact against the account so the next person starts where you stopped',
                    },
                ],
                failureModes: [],
            },
        ],
    },

    // ─── Security & compliance ───────────────────────────────────────
    {
        id: 'security-compliance',
        name: 'Security & compliance',
        domain: 'Security',
        description:
            'Access reviews, vulnerability triage, secret rotation, and audit evidence.',
        whyItFits:
            'Controls are defined by whether evidence exists, which makes every step checkable — and the cost of a skipped step is high enough to justify a written method.',
        procedures: [
            {
                goal: 'Run a periodic access review',
                whenToUse:
                    'a quarterly or annual user access review is due for a system in scope',
                steps: [
                    {
                        text: 'Export the current entitlement list from the system itself, not from the request tickets',
                        pitfall:
                            'reviewing what was requested misses access granted outside the process, which is the access most worth finding',
                    },
                    {
                        text: 'Reconcile against the current employee and contractor roster, flagging anyone departed',
                    },
                    {
                        text: 'Have the system owner attest to each remaining entitlement, not the security team',
                    },
                    {
                        text: 'Revoke what was not attested, and keep the evidence of both the review and the revocation',
                        pitfall:
                            'a review with no evidence of remediation fails the audit even when the work was done',
                    },
                ],
                failureModes: [
                    'Reviewing only human accounts; service accounts and API keys usually hold the broadest access and are least reviewed',
                ],
            },
            {
                goal: 'Triage a reported vulnerability',
                whenToUse:
                    'a scanner, researcher, or advisory reports a vulnerability in something you run',
                steps: [
                    {
                        text: 'Confirm the affected component is actually deployed and reachable in your environment',
                        pitfall:
                            'a critical CVE in a dependency that is present but unreachable is not a critical risk to you, and treating it as one crowds out real work',
                    },
                    {
                        text: 'Establish exploitability in your configuration rather than accepting the generic severity',
                    },
                    {
                        text: 'Decide mitigate, patch, or accept — and record the decision with its owner either way',
                    },
                    {
                        text: 'Verify the fix by re-testing the specific condition, not by the scanner going quiet',
                        pitfall:
                            'a scanner can stop reporting because the scan changed rather than because the issue was fixed',
                    },
                ],
                failureModes: [
                    'Patching to clear a dashboard without confirming the vulnerable path was the one patched',
                ],
            },
        ],
    },

    // ─── Data engineering ────────────────────────────────────────────
    {
        id: 'data-pipelines',
        name: 'Data pipelines',
        domain: 'Data',
        description:
            'Failed jobs, schema drift, backfills, and freshness alerts.',
        whyItFits:
            'Pipeline correctness is testable — row counts, schemas, and freshness are all assertions — so an agent can verify each step it takes.',
        procedures: [
            {
                goal: 'Recover a failed pipeline run',
                whenToUse: 'a scheduled data job has failed and downstream data is stale',
                steps: [
                    {
                        text: 'Determine whether the run failed cleanly or partially wrote — partial writes decide everything that follows',
                        pitfall:
                            're-running a partially written non-idempotent job duplicates data, which is harder to detect than the original failure',
                    },
                    {
                        text: 'Read the failure from the task logs and classify it: upstream data, infrastructure, or logic',
                    },
                    {
                        text: 'For upstream causes, confirm the source is fixed before re-running',
                    },
                    {
                        text: 'Re-run the specific failed interval rather than the whole schedule',
                    },
                    {
                        text: 'Verify row counts and freshness against expectations after recovery',
                    },
                ],
                failureModes: [
                    'Clearing the failure state to make the dashboard green without re-processing the data',
                ],
            },
            {
                goal: 'Handle upstream schema drift',
                whenToUse:
                    'a pipeline fails or silently produces nulls after a source system changed',
                steps: [
                    {
                        text: 'Diff the current source schema against what the pipeline expects',
                    },
                    {
                        text: 'Establish whether the change is additive, a rename, or a type change — only the first is safe to absorb silently',
                    },
                    {
                        text: 'Check downstream consumers for the affected columns before adapting',
                        pitfall:
                            'mapping a renamed column through quietly leaves every downstream definition subtly wrong with no error anywhere',
                    },
                    {
                        text: 'Backfill affected partitions once the mapping is corrected',
                    },
                ],
                failureModes: [
                    'Making the loader permissive so it stops failing; the pipeline then succeeds while producing nulls, which nobody notices for weeks',
                ],
            },
        ],
    },

    // ─── Secure coding ───────────────────────────────────────────────
    {
        id: 'secure-coding',
        name: 'Secure coding',
        domain: 'Development',
        description:
            'Credential exposure, authorization on new endpoints, and taking on a dependency.',
        whyItFits:
            'Each step resolves to something you can look at and answer yes or no — the secret is in the diff or it is not, the handler checks the caller or it does not. Distinct from the Security & compliance pack, which covers the org-level controls rather than the code.',
        procedures: [
            {
                goal: 'Review a change for credential exposure',
                whenToUse:
                    'a change touches configuration, CI, deployment manifests, or adds a client for an external service',
                steps: [
                    {
                        text: 'Read the full diff for literal secrets before reading it for correctness — keys, tokens, connection strings, and any URL carrying credentials in its query string',
                        tool: 'git diff',
                        pitfall:
                            'reviewing for correctness first means you have already built a mental model, and the eye skips the config block as boilerplate',
                    },
                    {
                        text: 'Check the change history too, not just the working tree — a secret removed in a later commit is still in the objects and still leaked',
                        tool: 'git log -p',
                        pitfall:
                            'deleting the line and committing the deletion is the single most common non-fix; the credential has to be rotated regardless',
                    },
                    {
                        text: 'For every credential the code needs, confirm it is read from the environment or a vault at run time rather than baked into the artifact',
                    },
                    {
                        text: 'Confirm nothing logs the credential — including error paths, which are the ones nobody exercises before merging',
                        pitfall:
                            'an exception handler that logs the whole request object leaks the header you were careful not to print',
                    },
                ],
                failureModes: [
                    'Rotating nothing because the secret "was only in a private repo" — private is not a control, and the object stays reachable',
                    'Adding the file to .gitignore after the fact, which stops the next commit and does nothing about the one already made',
                ],
            },
            {
                goal: 'Add an endpoint that returns tenant-scoped data',
                whenToUse:
                    'a new handler reads records belonging to an organization, project, or customer, or an existing one gains a new scoping parameter',
                steps: [
                    {
                        text: 'Name every identifier the request supplies that narrows the query, and mark which ones the caller could change freely',
                        pitfall:
                            'an id that arrives from the caller is an authorization input, not a filter — the distinction is the whole bug class',
                    },
                    {
                        text: 'For each caller-supplied identifier, confirm the handler asserts the caller may read it, rather than passing it into the query',
                        pitfall:
                            'a correct filter over an unauthorized id is still a cross-boundary read, and it looks right in a scoping test',
                    },
                    {
                        text: 'Delegate that assertion to the check the rest of the codebase already uses instead of writing a second one',
                        pitfall:
                            'two implementations of "may this caller read this" eventually disagree, and the weaker one becomes the way in',
                    },
                    {
                        text: 'Prefer enforcement that covers the whole route group over a call at the top of one handler',
                        pitfall:
                            'a per-handler check is a control you can forget, and the next endpoint looks fine while being unguarded',
                    },
                    {
                        text: 'Record the decision — allowed and denied — so the boundary can be shown to have held',
                        pitfall:
                            'an isolation boundary nobody can prove held is not evidence of anything at review time',
                    },
                ],
                failureModes: [
                    'Testing that a scoped read returns only the scoped rows and concluding the endpoint is safe; that proves the filter, not the boundary',
                    'Failing open when the request carries no tenant context, on the reasoning that there is nothing to check against',
                ],
            },
            {
                goal: 'Take on a new third-party dependency',
                whenToUse:
                    'a change adds a package, or bumps one across a major version',
                steps: [
                    {
                        text: 'Check what it pulls in transitively, not just what you added',
                        tool: 'npm ls / cargo tree',
                        pitfall:
                            'the audit surface is the tree, and a small library can arrive with a large one behind it',
                    },
                    {
                        text: 'Confirm the licence is one your distribution actually permits, including for anything transitive',
                        pitfall:
                            'a copyleft licence deep in the tree is discovered at procurement, which is the most expensive possible time',
                    },
                    {
                        text: 'Pin the version exactly, and record why this dependency rather than writing the code',
                    },
                    {
                        text: 'Check it does not need a native library or a per-platform build if you ship one artifact',
                        pitfall:
                            'a native dependency is invisible on the developer machine that added it and fails on the platform nobody builds locally',
                    },
                ],
                failureModes: [
                    'Adding a dependency for one function, which is how a supply-chain surface grows without any single decision to grow it',
                ],
            },
        ],
    },

    // ─── Code change standards ───────────────────────────────────────
    {
        id: 'code-change-standards',
        name: 'Code change standards',
        domain: 'Development',
        description:
            'Landing behaviour changes, and resolving a failing check without weakening it.',
        whyItFits:
            'Deliberately the checkable half of "clean code". Whether a change has a test, whether a suppression was added, and whether it can be reverted are all yes-or-no; naming conventions and structural taste are not, and a procedure that asserted them would just be prose with extra confidence.',
        procedures: [
            {
                goal: 'Land a change that alters existing behaviour',
                whenToUse:
                    'a change modifies what existing code does, as opposed to adding something new alongside it',
                steps: [
                    {
                        text: 'Write the test that fails on the current behaviour before making the change',
                        pitfall:
                            'a test written afterwards passes against the code you just wrote, which is not the same as passing against the requirement',
                    },
                    {
                        text: 'Confirm the new test actually fails without the change — run it on the unmodified code',
                        pitfall:
                            'a test that passes both ways is the most expensive kind: it costs maintenance forever and catches nothing',
                    },
                    {
                        text: 'Check who else depends on the old behaviour before changing it',
                        tool: 'grep',
                    },
                    {
                        text: 'Keep the change revertible on its own — separate it from unrelated edits in the same area',
                        pitfall:
                            'a behaviour change bundled with a refactor cannot be rolled back under incident pressure without losing the refactor too',
                    },
                ],
                failureModes: [
                    'Changing the existing test to match the new behaviour without asking whether the old assertion was protecting something real',
                ],
            },
            {
                goal: 'Resolve a failing check without weakening it',
                whenToUse:
                    'a lint rule, type error, or test is failing and the fastest path is to silence it',
                steps: [
                    {
                        text: 'Establish what the check is protecting against before deciding how to satisfy it',
                        pitfall:
                            'a rule you do not understand looks arbitrary, and arbitrary rules get suppressed',
                    },
                    {
                        text: 'Fix the cause where the cause is in your change',
                    },
                    {
                        text: 'If a suppression is genuinely right, scope it to the single line and state why in the comment',
                        pitfall:
                            'a file-level disable silences the rule for every future line in that file, including ones nobody has written yet',
                    },
                    {
                        text: 'Never fix a check by narrowing its scope — a test skipped or a path excluded is a check that no longer runs',
                        pitfall:
                            'the coverage drop is invisible in a green build, so nothing ever tells you the check is gone',
                    },
                ],
                failureModes: [
                    'Running the formatter or the auto-fixer over a whole file to clear one warning, which buries the real change in reformatting nobody reviews',
                ],
            },
        ],
    },

    // ─── Architecture standards ──────────────────────────────────────
    {
        id: 'architecture-standards',
        name: 'Architecture standards',
        domain: 'Development',
        description:
            'Schema changes against live code, and changing an interface other teams consume.',
        whyItFits:
            'Compatibility is decidable: either the old caller still works against the new code or it does not, and either the migration can be applied while the previous version is running or it cannot. Design judgment more broadly is not, and is left out.',
        procedures: [
            {
                goal: 'Change a schema that live code depends on',
                whenToUse:
                    'a migration adds, removes, renames, or retypes a column or table that running code reads or writes',
                steps: [
                    {
                        text: 'Establish whether the old and new code will run at the same time — during a rolling deploy they always will',
                        pitfall:
                            'assuming the deploy is atomic is how a migration that "worked in staging" takes production down for the length of the rollout',
                    },
                    {
                        text: 'Split the change so each step is compatible with the version before it: add the new shape, backfill, switch reads, then remove the old shape in a later release',
                        pitfall:
                            'renaming in one migration means every pod still on the old code is querying a column that no longer exists',
                    },
                    {
                        text: 'Check whether the migration takes a lock, and how long it holds it against production row counts rather than the local dataset',
                        pitfall:
                            'an index build that is instant on a development database blocks writes for minutes on the real table',
                    },
                    {
                        text: 'Confirm the migration is reversible, or state plainly that it is not and why that is acceptable',
                    },
                    {
                        text: 'Never edit a migration that has already been applied anywhere — write a new one',
                        pitfall:
                            'the checksum diverges and every environment that already ran it refuses to migrate at all',
                    },
                ],
                failureModes: [
                    'Testing the migration only against an empty or freshly seeded database, which exercises neither the lock duration nor the backfill',
                ],
            },
            {
                goal: 'Change an interface other teams consume',
                whenToUse:
                    'a change touches a shared API, an event payload, a client library, or a wire schema',
                steps: [
                    {
                        text: 'Find the actual consumers before deciding what is safe to change',
                        tool: 'grep',
                        pitfall:
                            '"nobody uses that field" is a belief until it is a search, and the consumer is usually in another repository',
                    },
                    {
                        text: 'Add rather than change: a new field alongside the old one keeps every existing caller working',
                    },
                    {
                        text: 'If a field must go, deprecate it in one release and remove it in a later one, with the removal gated on the consumers having migrated',
                        pitfall:
                            'a deprecation nobody is tracking is just a slower removal',
                    },
                    {
                        text: 'Confirm the serialization boundary agrees on both sides — a schema and its generated client can drift while both compile',
                        pitfall:
                            'a type that exists on one side of the wire and not the other fails only at run time, and only under real data',
                    },
                ],
                failureModes: [
                    'Coordinating the change by asking in chat and treating no objection as confirmation that nobody depends on it',
                ],
            },
        ],
    },
]

/** Total procedures across every pack — used by the picker's summary line. */
export function countProcedures(packIds: string[]): number {
    return PROCEDURE_PACKS.filter((p) => packIds.includes(p.id)).reduce(
        (sum, p) => sum + p.procedures.length,
        0,
    )
}

/** Look up packs by id, ignoring ids this build does not know. */
export function resolvePacks(packIds: string[]): ProcedurePack[] {
    return PROCEDURE_PACKS.filter((p) => packIds.includes(p.id))
}
