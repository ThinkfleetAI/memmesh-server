import { CreateType, Kind, SchemaOptions, Static, TEnum, TLiteral, TObject, TSchema, TUnion, Type } from '@sinclair/typebox'

export type BaseModel<T> = {
    id: T
    created: string
    updated: string
}

export const BaseModelSchema = {
    id: Type.String(),
    created: Type.String(),
    updated: Type.String(),
}

// Used to generate valid nullable in OpenAPI Schema.
//
// Ajv strict mode (Ajv 8+) rejects `{ nullable: true }` when the
// schema has no `type` field — see https://ajv.js.org/strict-mode.html.
// That trips on `Nullable(Type.Unknown())` (used widely for jsonb
// metadata columns) because Type.Unknown emits a schema with no type.
// When the wrapped schema is type-less, we keep it optional but skip
// the `nullable: true` flag — the Static TS type still resolves to
// `T | null` because Type.Unsafe controls TS typing independently of
// the runtime JSON schema. Fastify/Ajv at startup builds validators
// from this; the schema must be strict-mode-compatible or the whole
// pod crash-loops.
export const Nullable = <T extends TSchema>(schema: T) => {
    const raw = schema as unknown as Record<string, unknown>
    const merged: Record<string, unknown> = { ...raw }
    if ('type' in raw) {
        merged['nullable'] = true
    }
    return Type.Optional(Type.Unsafe<Static<T> | null>(merged))
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function NullableEnum<T extends TEnum<any>>(schema: T) {
    // Type.Enum returns either `{ anyOf: [{const}, {const}, ...] }` for
    // multi-value enums, or a single `{ const: '...' }` literal when
    // the source TS enum has exactly one value. Handle both — single-
    // value enums (e.g. a provider field that today supports only one
    // option) used to crash here with "Cannot read 'map' of undefined".
    const raw = schema as unknown as { anyOf?: { const: unknown }[]; const?: unknown }
    const values = raw.anyOf
        ? raw.anyOf.map((f) => f.const)
        : 'const' in raw ? [raw.const] : []
    return Type.Optional(Type.Unsafe<Static<T> | null>({ type: 'string', enum: values, nullable: true }))
}


// ------------------------------------------------------------------
// TDiscriminatedUnionObject
//
// Constructs a base TObject type requiring 1 discriminator property
// ------------------------------------------------------------------
// prettier-ignore
type TDiscriminatedUnionProperties<Discriminator extends string> = {
    [_ in Discriminator]: TLiteral
}
// prettier-ignore
type TDiscriminatedUnionObject<Discriminator extends string> = TObject<TDiscriminatedUnionProperties<Discriminator>>

// ------------------------------------------------------------------
// DiscriminatedUnion
// ------------------------------------------------------------------
// Emits `{ oneOf, discriminator }` rather than `{ anyOf, discriminator }`.
// AJV's discriminator support (enabled in server.ts via
// customOptions.discriminator: true) requires `oneOf` and uses the
// discriminator property to pick exactly ONE branch up-front, then
// validates against just that branch. With `anyOf` AJV walks every
// branch in order and `removeAdditional: 'all'` strips fields that
// aren't on each branch as it goes — by the time it reaches the
// matching branch, the body has been mutated empty.
export type TDiscriminatedUnion<Types extends TObject[] = TObject[]> = {
    [Kind]: 'DiscriminatedUnion'
    static: Static<TUnion<Types>>
    oneOf: Types
    discriminator: {
        propertyName: string
        mapping?: Record<string, string>
    }
} & TSchema

/** Creates a DiscriminatedUnion that works with both OpenAPI and AJV's
 *  built-in discriminator branch-selection. */
export function DiscriminatedUnion<Discriminator extends string, Types extends TDiscriminatedUnionObject<Discriminator>[]>(
    discriminator: Discriminator,
    types: [...Types],
    options?: SchemaOptions,
): TDiscriminatedUnion<Types> {
    return CreateType({
        [Kind]: 'DiscriminatedUnion',
        oneOf: types,
        discriminator: {
            propertyName: discriminator,
        },
    }, options) as never
}