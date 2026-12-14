import { Static, Type } from '@sinclair/typebox'
import { BaseModelSchema, Nullable } from '../common/base-model'
import { ApId } from '../common/id-generator'

/**
 * Whether this address is used for shipping, billing, or both. A
 * customer can have many addresses; one default per kind. Generic
 * across verticals — service businesses (no shipping) just use
 * BILLING; B2B buyers commonly have separate ship-to and bill-to.
 */
export enum CustomerAddressKind {
    SHIPPING = 'shipping',
    BILLING = 'billing',
    /** Address valid for both kinds — common for residential consumers. */
    BOTH = 'both',
}

export const CustomerAddress = Type.Object({
    ...BaseModelSchema,
    platformId: ApId,
    projectId: ApId,
    /** FK to the existing CRM `Customer` entity. */
    customerId: ApId,
    kind: Type.Enum(CustomerAddressKind),
    /** Per-kind default. The shipping default and billing default can
     *  be different addresses. */
    isDefault: Type.Boolean(),
    /** Recipient on the package — can differ from the customer's
     *  display name (gift orders, business customer with attention-to). */
    recipientName: Type.String(),
    /** Optional company / department line. */
    company: Nullable(Type.String()),
    /** Street address line 1. */
    line1: Type.String(),
    /** Apartment / suite / unit. */
    line2: Nullable(Type.String()),
    city: Type.String(),
    /** State / province / region. Nullable because some country formats
     *  don't include one (e.g., single-region city-states). */
    region: Nullable(Type.String()),
    /** Postal / ZIP code. Nullable because a small set of countries
     *  don't use postal codes (Ireland legacy, several Caribbean nations,
     *  parts of Africa). Validation is country-specific and lives in
     *  the service layer. */
    postalCode: Nullable(Type.String()),
    /** ISO-3166-1 alpha-2 country code (e.g. 'US', 'CA'). */
    country: Type.String(),
    /** Recipient phone — separate from the Customer's primary phone
     *  because shipping carriers often need a per-shipment contact. */
    phone: Nullable(Type.String()),
    /** Free-form delivery instructions ("leave at side door", "buzz 4B"). */
    notes: Nullable(Type.String()),
    metadata: Nullable(Type.Record(Type.String(), Type.Unknown())),
})
export type CustomerAddress = Static<typeof CustomerAddress>

// ─── Request shapes ─────────────────────────────────────────────────

export const CreateCustomerAddressRequest = Type.Object({
    customerId: ApId,
    kind: Type.Optional(Type.Enum(CustomerAddressKind)),
    isDefault: Type.Optional(Type.Boolean()),
    recipientName: Type.String({ minLength: 1, maxLength: 255 }),
    company: Type.Optional(Nullable(Type.String({ maxLength: 255 }))),
    line1: Type.String({ minLength: 1, maxLength: 255 }),
    line2: Type.Optional(Nullable(Type.String({ maxLength: 255 }))),
    city: Type.String({ minLength: 1, maxLength: 128 }),
    region: Type.Optional(Nullable(Type.String({ maxLength: 128 }))),
    postalCode: Type.Optional(Nullable(Type.String({ maxLength: 32 }))),
    country: Type.String({ minLength: 2, maxLength: 2 }),
    phone: Type.Optional(Nullable(Type.String({ maxLength: 32 }))),
    notes: Type.Optional(Nullable(Type.String())),
    metadata: Type.Optional(Nullable(Type.Record(Type.String(), Type.Unknown()))),
})
export type CreateCustomerAddressRequest = Static<typeof CreateCustomerAddressRequest>

export const UpdateCustomerAddressRequest = Type.Object({
    kind: Type.Optional(Type.Enum(CustomerAddressKind)),
    isDefault: Type.Optional(Type.Boolean()),
    recipientName: Type.Optional(Type.String({ minLength: 1, maxLength: 255 })),
    company: Type.Optional(Nullable(Type.String({ maxLength: 255 }))),
    line1: Type.Optional(Type.String({ minLength: 1, maxLength: 255 })),
    line2: Type.Optional(Nullable(Type.String({ maxLength: 255 }))),
    city: Type.Optional(Type.String({ minLength: 1, maxLength: 128 })),
    region: Type.Optional(Nullable(Type.String({ maxLength: 128 }))),
    postalCode: Type.Optional(Nullable(Type.String({ maxLength: 32 }))),
    country: Type.Optional(Type.String({ minLength: 2, maxLength: 2 })),
    phone: Type.Optional(Nullable(Type.String({ maxLength: 32 }))),
    notes: Type.Optional(Nullable(Type.String())),
    metadata: Type.Optional(Nullable(Type.Record(Type.String(), Type.Unknown()))),
})
export type UpdateCustomerAddressRequest = Static<typeof UpdateCustomerAddressRequest>

export const CustomerAddressListQuery = Type.Object({
    customerId: Type.Optional(ApId),
    kind: Type.Optional(Type.Enum(CustomerAddressKind)),
})
export type CustomerAddressListQuery = Static<typeof CustomerAddressListQuery>
