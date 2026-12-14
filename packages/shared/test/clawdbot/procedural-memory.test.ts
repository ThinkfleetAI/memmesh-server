import {
    ProceduralMemoryMetadata,
    renderProcedureContent,
} from '../../src'

const base: ProceduralMemoryMetadata = {
    goal: 'Refund a duplicate charge',
    steps: [{ text: 'Find the original charge' }, { text: 'Issue the refund' }],
}

describe('renderProcedureContent', () => {
    it('renders goal and numbered steps', () => {
        const out = renderProcedureContent(base)
        expect(out).toContain('Goal: Refund a duplicate charge')
        expect(out).toContain('1. Find the original charge')
        expect(out).toContain('2. Issue the refund')
    })

    it('includes the When line only when whenToUse is set', () => {
        expect(renderProcedureContent(base)).not.toContain('When:')
        const out = renderProcedureContent({
            ...base,
            whenToUse: 'a customer reports a double charge',
        })
        expect(out).toContain('When: a customer reports a double charge')
    })

    it('renders step pitfalls inline', () => {
        const out = renderProcedureContent({
            ...base,
            steps: [{ text: 'Issue the refund', pitfall: 'never refund twice' }],
        })
        expect(out).toContain('1. Issue the refund (watch out: never refund twice)')
    })

    it('renders an Avoid block from failure modes, trimming blanks', () => {
        const out = renderProcedureContent({
            ...base,
            failureModes: ['Refunding to the wrong card', '   '],
        })
        expect(out).toContain('Avoid:')
        expect(out).toContain('- Refunding to the wrong card')
        expect(out).not.toContain('-  ')
    })

    it('omits the Avoid block when there are no failure modes', () => {
        expect(renderProcedureContent(base)).not.toContain('Avoid:')
    })

    it('is deterministic', () => {
        expect(renderProcedureContent(base)).toBe(renderProcedureContent(base))
    })
})
