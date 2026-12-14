import {
    MemoryEdgeAssertionSource,
    MemoryEdgeRetirementKind,
    MemoryEntityType,
    MemoryScope,
    MemoryStatus,
    apId,
    edgeAssertionSource,
} from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'
import { memoryGraphService } from '../../../../src/app/chatbot/agent-memory/memory-graph-service'
import { databaseConnection } from '../../../../src/app/database/database-connection'
import { initializeDatabase } from '../../../../src/app/database'

/**
 * Editable knowledge-graph relationships, against a real Postgres (pglite).
 *
 * Three claims are load-bearing and none of them can be settled by reading:
 *
 *   1. "Edit" must not destroy history. A revision is retire-then-assert, and
 *      an as-of query before the change must still return the OLD claim. If
 *      this fails, the two time axes are decoration.
 *   2. CHANGE and CORRECTION are not the same operation. A fact that stopped
 *      being true must stay visible in the past; a fact that was never true
 *      must be visible at no instant at all. Conflating them puts a lie in the
 *      audit trail.
 *   3. Literal-object edges are invisible to the graph API by default. This is
 *      86.1% of the QA corpus (520,433 of 604,442 rows), and the outer query
 *      in traverseGraph contained an `objectId IS NULL` branch that the
 *      recursive CTE made unreachable — so the entity detail panel has been
 *      rendering `objectLiteral` in code that never executed.
 */

const log = {
    info() {}, error() {}, warn() {}, debug() {}, trace() {}, fatal() {}, silent() {},
    child() { return log },
} as unknown as FastifyBaseLogger

const svc = () => memoryGraphService(log)

beforeAll(async () => {
    await initializeDatabase({ runMigrations: false }) // pglite runs migrations on connect
})

afterAll(async () => {
    await databaseConnection().destroy()
})

const HOUR = 60 * 60 * 1000

/**
 * Insert an entity directly rather than through createEntity, which routes
 * through the billing quota gate. This suite is about graph semantics, not
 * entitlements.
 */
async function makeEntity(over: {
    platformId: string
    projectId: string | null
    name: string
    type?: MemoryEntityType
    validFrom?: Date
}): Promise<string> {
    const id = apId()
    const now = new Date()
    await databaseConnection().getRepository('memory_entity').save({
        id,
        created: now.toISOString(),
        updated: now.toISOString(),
        platformId: over.platformId,
        projectId: over.projectId,
        brainId: null,
        locationId: null,
        chatbotId: null,
        chatIdentityId: null,
        scope: MemoryScope.PROJECT,
        type: over.type ?? MemoryEntityType.PERSON,
        canonicalName: over.name,
        aliases: [],
        description: null,
        metadata: null,
        validFrom: over.validFrom ?? new Date(now.getTime() - 100 * HOUR),
        validTo: null,
        supersededById: null,
    })
    return id
}

/** A minimal memory item, so an edge can carry a real `sourceMemoryId`. */
async function makeMemoryItem(f: { platformId: string, projectId: string }): Promise<string> {
    const id = apId()
    const now = new Date().toISOString()
    await databaseConnection().getRepository('clawdbot_memory_item').save({
        id,
        created: now,
        updated: now,
        platformId: f.platformId,
        projectId: f.projectId,
        type: 'fact',
        content: 'Alice works at Acme.',
        importance: 5,
        confidence: 1,
        negativeRatingCount: 0,
        accessCount: 0,
        scope: MemoryScope.PROJECT,
        status: MemoryStatus.CONFIRMED,
        validFrom: now,
        learnedAt: now,
        lastAccessedAt: now,
        embedding: null,
        brainId: null,
    })
    return id
}

type Fixture = {
    platformId: string
    projectId: string
    alice: string
    acme: string
    globex: string
}

async function fixture(): Promise<Fixture> {
    const platformId = apId()
    const projectId = apId()
    return {
        platformId,
        projectId,
        alice: await makeEntity({ platformId, projectId, name: 'Alice' }),
        acme: await makeEntity({ platformId, projectId, name: 'Acme', type: MemoryEntityType.ORG }),
        globex: await makeEntity({ platformId, projectId, name: 'Globex', type: MemoryEntityType.ORG }),
    }
}

const walk = (f: Fixture, opts: { asOf?: string, includeLiterals?: boolean } = {}) =>
    svc().traverseGraph({
        platformId: f.platformId,
        projectId: f.projectId,
        entityId: f.alice,
        hops: 1,
        ...opts,
    })

describe('retire preserves history', () => {
    it('an as-of query BEFORE the retirement still returns the edge', async () => {
        const f = await fixture()
        const validFrom = new Date(Date.now() - 10 * HOUR)
        const retireAt = new Date(Date.now() - 2 * HOUR)

        const edge = await svc().createEdge({
            platformId: f.platformId,
            projectId: f.projectId,
            subjectId: f.alice,
            predicate: 'works_at',
            objectId: f.acme,
            validFrom,
            provenance: {
                source: MemoryEdgeAssertionSource.MANUAL,
                actorId: 'user-1',
                assertedAt: new Date().toISOString(),
            },
        })

        expect((await walk(f)).map((e) => e.id)).toContain(edge.id)

        await svc().retireEdge({
            id: edge.id,
            platformId: f.platformId,
            at: retireAt,
            actorId: 'user-1',
            reason: 'she left',
        })

        // Gone from the present…
        expect((await walk(f)).map((e) => e.id)).not.toContain(edge.id)

        // …but the graph still knows it was true an hour before the retirement.
        const before = await walk(f, {
            asOf: new Date(retireAt.getTime() - HOUR).toISOString(),
        })
        expect(before.map((e) => e.id)).toContain(edge.id)

        // And not after.
        const after = await walk(f, {
            asOf: new Date(retireAt.getTime() + HOUR).toISOString(),
        })
        expect(after.map((e) => e.id)).not.toContain(edge.id)
    })

    it('records WHO retired it and WHY — a bare validTo cannot answer that', async () => {
        const f = await fixture()
        const edge = await svc().createEdge({
            platformId: f.platformId,
            projectId: f.projectId,
            subjectId: f.alice,
            predicate: 'works_at',
            objectId: f.acme,
            validFrom: new Date(Date.now() - 10 * HOUR),
        })
        const retired = await svc().retireEdge({
            id: edge.id,
            platformId: f.platformId,
            actorId: 'user-7',
            reason: 'left the company',
        })
        const retirement = (retired.metadata as Record<string, unknown>).retirement as Record<string, unknown>
        expect(retirement.actorId).toBe('user-7')
        expect(retirement.reason).toBe('left the company')
        expect(retirement.kind).toBe(MemoryEdgeRetirementKind.CHANGE)
    })

    it('a CORRECTION is returned by NO as-of query, at any instant', async () => {
        const f = await fixture()
        const validFrom = new Date(Date.now() - 10 * HOUR)
        const edge = await svc().createEdge({
            platformId: f.platformId,
            projectId: f.projectId,
            subjectId: f.alice,
            predicate: 'works_at',
            objectId: f.acme,
            validFrom,
        })

        await svc().retireEdge({
            id: edge.id,
            platformId: f.platformId,
            kind: MemoryEdgeRetirementKind.CORRECTION,
            actorId: 'user-1',
            reason: 'the extractor misread the sentence',
        })

        for (const offset of [-HOUR, HOUR, 5 * HOUR, 9 * HOUR]) {
            const rows = await walk(f, {
                asOf: new Date(validFrom.getTime() + offset).toISOString(),
            })
            expect(rows.map((e) => e.id)).not.toContain(edge.id)
        }

        // The row survives for audit, and says when we stopped believing it.
        const [row] = await databaseConnection().query(
            `SELECT "expiredAt", "validTo", "validFrom" FROM "memory_edge" WHERE "id" = $1`,
            [edge.id],
        )
        expect(row.expiredAt).not.toBeNull()
        expect(new Date(row.validTo).getTime()).toBe(new Date(row.validFrom).getTime())
    })
})

describe('reviseEdge — edit without destroying the past', () => {
    it('CHANGE: the old claim survives before the cut, the new one after', async () => {
        const f = await fixture()
        const validFrom = new Date(Date.now() - 10 * HOUR)
        const at = new Date(Date.now() - 3 * HOUR)

        const original = await svc().createEdge({
            platformId: f.platformId,
            projectId: f.projectId,
            subjectId: f.alice,
            predicate: 'works_at',
            objectId: f.acme,
            validFrom,
        })

        const { retired, created } = await svc().reviseEdge({
            id: original.id,
            platformId: f.platformId,
            objectId: f.globex,
            at: at.toISOString(),
            actorId: 'user-1',
            reason: 'moved to Globex',
        })

        expect(retired.id).toBe(original.id)
        expect(created.id).not.toBe(original.id)
        expect(created.predicate).toBe('works_at') // carried forward, not reset
        expect(created.objectId).toBe(f.globex)

        const before = await walk(f, { asOf: new Date(at.getTime() - HOUR).toISOString() })
        expect(before.map((e) => e.object?.canonicalName)).toEqual(['Acme'])

        const after = await walk(f, { asOf: new Date(at.getTime() + HOUR).toISOString() })
        expect(after.map((e) => e.object?.canonicalName)).toEqual(['Globex'])

        // Exactly one claim is current — a revision must not double-count.
        expect((await walk(f)).length).toBe(1)
    })

    it('CORRECTION: the replacement inherits the original validFrom and the old claim is voided', async () => {
        const f = await fixture()
        const validFrom = new Date(Date.now() - 10 * HOUR)
        const original = await svc().createEdge({
            platformId: f.platformId,
            projectId: f.projectId,
            subjectId: f.alice,
            predicate: 'works_at',
            objectId: f.acme,
            validFrom,
        })

        const { retired, created } = await svc().reviseEdge({
            id: original.id,
            platformId: f.platformId,
            objectId: f.globex,
            kind: MemoryEdgeRetirementKind.CORRECTION,
            actorId: 'user-1',
            reason: 'it was always Globex; the extractor grabbed the wrong org',
        })

        expect(new Date(created.validFrom).getTime()).toBe(validFrom.getTime())
        expect(retired.expiredAt).not.toBeNull()

        // At every instant the corrected claim is the only one visible.
        for (const offset of [HOUR, 5 * HOUR, 9 * HOUR]) {
            const rows = await walk(f, {
                asOf: new Date(validFrom.getTime() + offset).toISOString(),
            })
            expect(rows.map((e) => e.object?.canonicalName)).toEqual(['Globex'])
        }
    })

    it('stamps the successor as human-asserted and links it to what it replaced', async () => {
        const f = await fixture()
        const original = await svc().createEdge({
            platformId: f.platformId,
            projectId: f.projectId,
            subjectId: f.alice,
            predicate: 'works_at',
            objectId: f.acme,
            validFrom: new Date(Date.now() - 10 * HOUR),
            // No provenance: exactly what the extraction path writes today.
        })
        expect(edgeAssertionSource(original.metadata)).toBe(MemoryEdgeAssertionSource.EXTRACTION)

        const { retired, created } = await svc().reviseEdge({
            id: original.id,
            platformId: f.platformId,
            predicate: 'consults_for',
            actorId: 'user-9',
            actorType: 'USER',
            reason: 'contractor, not employee',
        })

        expect(edgeAssertionSource(created.metadata)).toBe(MemoryEdgeAssertionSource.MANUAL)
        const provenance = (created.metadata as Record<string, unknown>).provenance as Record<string, unknown>
        expect(provenance.actorId).toBe('user-9')
        expect(provenance.supersedes).toBe(original.id)
        expect(provenance.reason).toBe('contractor, not employee')
        // …and the old row points forward, so history walks both ways.
        expect((retired.metadata as Record<string, unknown>).supersededByEdgeId).toBe(created.id)
    })

    it('carries the source memory forward — a human edit must not sever provenance', async () => {
        const f = await fixture()
        // A real row: memory_edge."sourceMemoryId" is FK-constrained, which is
        // itself the point — the link back to the text the extractor read is
        // enforced, so a revision dropping it would be a real loss.
        const sourceMemoryId = await makeMemoryItem(f)
        const original = await svc().createEdge({
            platformId: f.platformId,
            projectId: f.projectId,
            subjectId: f.alice,
            predicate: 'works_at',
            objectId: f.acme,
            sourceMemoryId,
            validFrom: new Date(Date.now() - 10 * HOUR),
        })
        const { created } = await svc().reviseEdge({
            id: original.id,
            platformId: f.platformId,
            objectId: f.globex,
        })
        expect(created.sourceMemoryId).toBe(sourceMemoryId)
    })

    describe('guards', () => {
        const seed = async () => {
            const f = await fixture()
            const edge = await svc().createEdge({
                platformId: f.platformId,
                projectId: f.projectId,
                subjectId: f.alice,
                predicate: 'works_at',
                objectId: f.acme,
                validFrom: new Date(Date.now() - 10 * HOUR),
            })
            return { f, edge }
        }

        it('refuses a no-op — fragmenting the chain would make the history lie', async () => {
            const { f, edge } = await seed()
            await expect(svc().reviseEdge({
                id: edge.id,
                platformId: f.platformId,
                predicate: 'works_at',
            })).rejects.toThrow(/changes nothing/)
        })

        it('refuses to revise an already-retired edge', async () => {
            const { f, edge } = await seed()
            await svc().retireEdge({ id: edge.id, platformId: f.platformId })
            await expect(svc().reviseEdge({
                id: edge.id,
                platformId: f.platformId,
                objectId: f.globex,
            })).rejects.toThrow(/already retired/)
        })

        it('refuses a CHANGE dated at or before the edge started', async () => {
            const { f, edge } = await seed()
            await expect(svc().reviseEdge({
                id: edge.id,
                platformId: f.platformId,
                objectId: f.globex,
                at: new Date(Date.now() - 20 * HOUR).toISOString(),
            })).rejects.toThrow(/must be after/)
        })

        it('refuses an object that is both an entity and a literal', async () => {
            const { f, edge } = await seed()
            await expect(svc().reviseEdge({
                id: edge.id,
                platformId: f.platformId,
                objectId: f.globex,
                objectLiteral: 'Globex',
            })).rejects.toThrow(/not both/)
        })

        it('refuses an edge from another platform', async () => {
            const { edge } = await seed()
            await expect(svc().reviseEdge({
                id: edge.id,
                platformId: apId(),
                predicate: 'x',
            })).rejects.toThrow(/does not belong to this platform/)
        })

        it('leaves the original untouched when a revision is rejected', async () => {
            const { f, edge } = await seed()
            await expect(svc().reviseEdge({
                id: edge.id,
                platformId: f.platformId,
                predicate: 'works_at',
            })).rejects.toThrow()
            const rows = await walk(f)
            expect(rows.length).toBe(1)
            expect(rows[0].id).toBe(edge.id)
            expect(rows[0].validTo).toBeNull()
        })
    })
})

describe('edge history', () => {
    it('returns the whole chain oldest-first, from ANY link in it', async () => {
        const f = await fixture()
        const first = await svc().createEdge({
            platformId: f.platformId,
            projectId: f.projectId,
            subjectId: f.alice,
            predicate: 'works_at',
            objectId: f.acme,
            validFrom: new Date(Date.now() - 30 * HOUR),
        })
        const second = (await svc().reviseEdge({
            id: first.id,
            platformId: f.platformId,
            objectId: f.globex,
            at: new Date(Date.now() - 20 * HOUR).toISOString(),
            actorId: 'user-1',
        })).created
        const third = (await svc().reviseEdge({
            id: second.id,
            platformId: f.platformId,
            predicate: 'consults_for',
            at: new Date(Date.now() - 10 * HOUR).toISOString(),
            actorId: 'user-2',
        })).created

        const fromMiddle = await svc().getEdgeHistory({
            id: second.id,
            platformId: f.platformId,
            projectId: f.projectId,
        })
        expect(fromMiddle.map((r) => r.id)).toEqual([first.id, second.id, third.id])
        expect(fromMiddle.map((r) => r.isCurrent)).toEqual([false, false, true])
        expect(fromMiddle.find((r) => r.isRequested)!.id).toBe(second.id)
        // Object names are resolved server-side so the view needs no second fetch.
        expect(fromMiddle.map((r) => r.objectName)).toEqual(['Acme', 'Globex', 'Globex'])

        const fromTail = await svc().getEdgeHistory({
            id: third.id,
            platformId: f.platformId,
            projectId: f.projectId,
        })
        expect(fromTail.map((r) => r.id)).toEqual([first.id, second.id, third.id])
    })

    it('does not leak an edge from another project', async () => {
        const f = await fixture()
        const edge = await svc().createEdge({
            platformId: f.platformId,
            projectId: f.projectId,
            subjectId: f.alice,
            predicate: 'works_at',
            objectId: f.acme,
        })
        const leaked = await svc().getEdgeHistory({
            id: edge.id,
            platformId: f.platformId,
            projectId: apId(),
        })
        expect(leaked).toEqual([])
    })
})

describe('literal-object edges — the 86% the graph API could not see', () => {
    it('traverseGraph omits them by default and returns them with includeLiterals', async () => {
        const f = await fixture()
        await svc().createEdge({
            platformId: f.platformId,
            projectId: f.projectId,
            subjectId: f.alice,
            predicate: 'works_at',
            objectId: f.acme,
        })
        const literal = await svc().createEdge({
            platformId: f.platformId,
            projectId: f.projectId,
            subjectId: f.alice,
            predicate: 'born_on',
            objectLiteral: '1988-04-02',
        })

        // The default shape every existing caller is tuned against.
        const defaultWalk = await walk(f)
        expect(defaultWalk.map((e) => e.id)).not.toContain(literal.id)
        expect(defaultWalk.length).toBe(1)

        const full = await walk(f, { includeLiterals: true })
        expect(full.map((e) => e.id)).toContain(literal.id)
        const found = full.find((e) => e.id === literal.id)!
        expect(found.object).toBeNull()
        expect(found.objectLiteral).toBe('1988-04-02')
        expect(found.hop).toBe(1) // terminal: emitted at the seed's hop + 1
    })

    it('a literal edge never extends the frontier', async () => {
        const f = await fixture()
        // Alice → Acme → (literal). At hops=1 the Acme literal is out of range;
        // at hops=2 it appears at hop 2 and nothing goes further.
        await svc().createEdge({
            platformId: f.platformId,
            projectId: f.projectId,
            subjectId: f.alice,
            predicate: 'works_at',
            objectId: f.acme,
        })
        const acmeLiteral = await svc().createEdge({
            platformId: f.platformId,
            projectId: f.projectId,
            subjectId: f.acme,
            predicate: 'founded_in',
            objectLiteral: '1971',
        })

        const oneHop = await svc().traverseGraph({
            platformId: f.platformId,
            projectId: f.projectId,
            entityId: f.alice,
            hops: 1,
            includeLiterals: true,
        })
        expect(oneHop.map((e) => e.id)).not.toContain(acmeLiteral.id)

        const twoHop = await svc().traverseGraph({
            platformId: f.platformId,
            projectId: f.projectId,
            entityId: f.alice,
            hops: 2,
            includeLiterals: true,
        })
        const hit = twoHop.find((e) => e.id === acmeLiteral.id)
        expect(hit).toBeDefined()
        expect(hit!.hop).toBe(2)
    })

    it('listAllEdges omits them by default and returns them with includeLiterals', async () => {
        const f = await fixture()
        const entityEdge = await svc().createEdge({
            platformId: f.platformId,
            projectId: f.projectId,
            subjectId: f.alice,
            predicate: 'works_at',
            objectId: f.acme,
        })
        const literal = await svc().createEdge({
            platformId: f.platformId,
            projectId: f.projectId,
            subjectId: f.alice,
            predicate: 'born_on',
            objectLiteral: '1988-04-02',
        })

        const scoped = { platformId: f.platformId, projectId: f.projectId }
        const drawable = await svc().listAllEdges(scoped)
        const drawableIds = drawable.map((e) => e.id)
        expect(drawableIds).toContain(entityEdge.id)
        expect(drawableIds).not.toContain(literal.id)

        const all = (await svc().listAllEdges({ ...scoped, includeLiterals: true })).map((e) => e.id)
        expect(all).toContain(entityEdge.id)
        expect(all).toContain(literal.id)

        const filtered = await svc().listAllEdges({
            ...scoped,
            includeLiterals: true,
            predicates: ['born_on'],
        })
        expect(filtered.map((e) => e.id)).toEqual([literal.id])
    })

    it('promoting a literal to an entity makes the relationship traversable', async () => {
        const f = await fixture()
        const literal = await svc().createEdge({
            platformId: f.platformId,
            projectId: f.projectId,
            subjectId: f.alice,
            predicate: 'works_at',
            objectLiteral: 'Globex',
            validFrom: new Date(Date.now() - 10 * HOUR),
        })

        // Invisible to a plain walk — this is the failure mode the editor fixes.
        expect((await walk(f)).length).toBe(0)

        const { created } = await svc().reviseEdge({
            id: literal.id,
            platformId: f.platformId,
            objectId: f.globex,
            kind: MemoryEdgeRetirementKind.CORRECTION,
            actorId: 'user-1',
            reason: 'Globex is an entity we already track',
        })

        const now = await walk(f)
        expect(now.map((e) => e.id)).toEqual([created.id])
        expect(now[0].object?.canonicalName).toBe('Globex')
    })
})

describe('graph stats expose the split the canvas hides', () => {
    it('counts entity-object, literal-object and hand-curated edges separately', async () => {
        const f = await fixture()
        await svc().createEdge({
            platformId: f.platformId,
            projectId: f.projectId,
            subjectId: f.alice,
            predicate: 'works_at',
            objectId: f.acme,
            provenance: {
                source: MemoryEdgeAssertionSource.MANUAL,
                actorId: 'user-1',
            },
        })
        await svc().createEdge({
            platformId: f.platformId,
            projectId: f.projectId,
            subjectId: f.alice,
            predicate: 'born_on',
            objectLiteral: '1988-04-02',
        })
        await svc().createEdge({
            platformId: f.platformId,
            projectId: f.projectId,
            subjectId: f.alice,
            predicate: 'sentiment',
            objectLiteral: 'positive',
        })

        const stats = await svc().getGraphStats({
            platformId: f.platformId,
            projectId: f.projectId,
        })
        expect(stats.edgeCount).toBe(3)
        expect(stats.entityObjectEdges).toBe(1)
        expect(stats.literalObjectEdges).toBe(2)
        expect(stats.manualEdges).toBe(1)
    })

    it('listPredicates reports the object-kind split per predicate', async () => {
        const f = await fixture()
        await svc().createEdge({
            platformId: f.platformId,
            projectId: f.projectId,
            subjectId: f.alice,
            predicate: 'works_at',
            objectId: f.acme,
        })
        await svc().createEdge({
            platformId: f.platformId,
            projectId: f.projectId,
            subjectId: f.alice,
            predicate: 'works_at',
            objectLiteral: 'Initech',
        })

        const predicates = await svc().listPredicates({
            platformId: f.platformId,
            projectId: f.projectId,
        })
        const worksAt = predicates.find((p) => p.predicate === 'works_at')!
        expect(worksAt.edges).toBe(2)
        expect(worksAt.entityObjects).toBe(1)
        // "half this predicate's objects never resolved" is exactly the signal
        // that sends a curator to the editor.
        expect(worksAt.literalObjects).toBe(1)
    })
})
