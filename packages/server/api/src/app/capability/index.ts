/**
 * Capability library + registry. The platform-scoped catalog of tools a brain
 * can activate; activation is per-brain via the manifest `tools: [{ ref }]`.
 * See docs/specs/brain-studio-ia.md §4.
 */
import { secLookup } from './tools/sec-lookup'
import { yoyDirection } from './tools/yoy-direction'
import { AnswerCapability, AnswerContext, AnsweredResult, CapabilityDescriptor, CapabilityKind } from './types'

/**
 * Generic ingest-time resolvers already run inside the engine (Rust). Registered
 * here as catalog descriptors so the UI/manifest can list + activate them; their
 * run() executes engine-side, not in this process.
 */
const ENGINE_DESCRIPTORS: CapabilityDescriptor[] = [
    { ref: 'lib:date-resolver', name: 'Deterministic date resolver', description: 'Resolves relative dates ("Friday before 15 July") to absolute dates at ingest. Runs in the engine.', kind: CapabilityKind.INGEST, costNote: '$0 — pure code (engine)' },
    { ref: 'lib:unit-canonicalizer', name: 'Unit/currency canonicalizer', description: 'Normalizes numeric units and currencies at ingest. Runs in the engine.', kind: CapabilityKind.INGEST, costNote: '$0 — pure code (engine)' },
    { ref: 'lib:entity-canonicalizer', name: 'Entity canonicalizer', description: 'Canonicalizes entity names (strips honorifics/suffixes) for dedup at ingest. Runs in the engine.', kind: CapabilityKind.INGEST, costNote: '$0 — pure code (engine)' },
]

const ANSWER_CAPABILITIES: AnswerCapability[] = [secLookup, yoyDirection]

export class CapabilityRegistry {
    private readonly byRef = new Map<string, CapabilityDescriptor>()

    constructor(descriptors: CapabilityDescriptor[]) {
        for (const d of descriptors) this.byRef.set(d.ref, d)
    }

    get(ref: string): CapabilityDescriptor | undefined {
        return this.byRef.get(ref)
    }

    list(): CapabilityDescriptor[] {
        return [...this.byRef.values()]
    }

    listByKind(kind: CapabilityKind): CapabilityDescriptor[] {
        return this.list().filter((d) => d.kind === kind)
    }

    /**
     * Answer-time router: try each of the brain's enabled tools in order and
     * return the first deterministic answer. Returns null when no tool applies
     * or all abstain — the caller then falls back to the LLM tail. The tool that
     * answered is tagged on the result (`ref`) for provenance/cost accounting.
     */
    answer(enabledRefs: string[], ctx: AnswerContext): (AnsweredResult & { ref: string }) | null {
        for (const ref of enabledRefs) {
            const cap = this.byRef.get(ref)
            if (cap == null || cap.kind !== CapabilityKind.ANSWER) continue
            const answerCap = cap as AnswerCapability
            if (!answerCap.applies(ctx)) continue
            const result = answerCap.run(ctx)
            if (result.status === 'answered') return { ...result, ref }
        }
        return null
    }
}

/** The default library: engine ingest resolvers + the proven SEC answer tools. */
export const defaultCapabilityRegistry = new CapabilityRegistry([...ENGINE_DESCRIPTORS, ...ANSWER_CAPABILITIES])

export * from './types'
