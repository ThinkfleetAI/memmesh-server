import { Static, Type } from '@sinclair/typebox'

export const AddDomainRequest = Type.Object({
    domain: Type.String({
        pattern: '^(?!.*\\.example\\.com$)(?!.*\\.example\\.net$).*',
    }),
})
export type AddDomainRequest = Static<typeof AddDomainRequest>

export const ListCustomDomainsRequest = Type.Object({
    limit: Type.Optional(Type.Number()),
    cursor: Type.Optional(Type.String()),
})
export type ListCustomDomainsRequest = Static<typeof ListCustomDomainsRequest>
