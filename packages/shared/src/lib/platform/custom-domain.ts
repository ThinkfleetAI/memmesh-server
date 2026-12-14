import { Static, Type } from '@sinclair/typebox'
import { BaseModelSchema } from '../common/base-model'

export enum CustomDomainStatus {
    ACTIVE = 'ACTIVE',
    PENDING = 'PENDING',
}

export const CustomDomain = Type.Object({
    ...BaseModelSchema,
    domain: Type.String(),
    platformId: Type.String(),
    status: Type.Enum(CustomDomainStatus),
})

export type CustomDomain = Static<typeof CustomDomain>

// Valid hostname: labels separated by dots, each 1-63 chars, alphanumeric + hyphens, no leading/trailing hyphen
const DOMAIN_PATTERN = '^(?!-)[A-Za-z0-9-]{1,63}(?<!-)(?:\\.(?!-)[A-Za-z0-9-]{1,63}(?<!-))+$'

export const AddCustomDomainRequest = Type.Object({
    domain: Type.String({
        minLength: 3,
        maxLength: 253,
        pattern: DOMAIN_PATTERN,
        errorMessage: 'Must be a valid hostname (e.g. app.yourdomain.com)',
    }),
})

export type AddCustomDomainRequest = Static<typeof AddCustomDomainRequest>

export const ListCustomDomainsRequest = Type.Object({
    limit: Type.Optional(Type.Number()),
    cursor: Type.Optional(Type.String()),
})

export type ListCustomDomainsRequest = Static<typeof ListCustomDomainsRequest>
