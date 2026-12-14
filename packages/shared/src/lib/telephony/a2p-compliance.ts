import { Static, Type } from '@sinclair/typebox'
import { BaseModelSchema, Nullable } from '../common'
import { ApId } from '../common/id-generator'

// ── Brand Registration ──

export enum BrandRegistrationStatus {
    PENDING = 'PENDING',
    APPROVED = 'APPROVED',
    REJECTED = 'REJECTED',
    FAILED = 'FAILED',
}

export enum CompanyType {
    COOPERATIVE = 'Co-operative',
    CORPORATION = 'Corporation',
    LLC = 'Limited Liability Corporation',
    NON_PROFIT = 'Non-profit Corporation',
    PARTNERSHIP = 'Partnership',
}

export enum BusinessRegistrationIdentifier {
    EIN = 'EIN',
    DUNS = 'DUNS',
    CBN = 'CBN',
    CN = 'CN',
    ACN = 'ACN',
    CIN = 'CIN',
    VAT = 'VAT',
    VATRN = 'VATRN',
    RN = 'RN',
    OTHER = 'Other',
}

export enum JobPosition {
    DIRECTOR = 'Director',
    VP = 'VP',
    GM = 'GM',
    CEO = 'CEO',
    CFO = 'CFO',
    GENERAL_COUNSEL = 'General_Counsel',
    OTHER = 'Other',
}

export const BrandRegistration = Type.Object({
    ...BaseModelSchema,
    platformId: ApId,
    twilioTrustProductSid: Nullable(Type.String()),
    twilioCustomerProfileSid: Nullable(Type.String()),
    twilioBrandSid: Nullable(Type.String()),
    status: Type.Enum(BrandRegistrationStatus),
    // Business information
    companyName: Type.String(),
    ein: Type.String(),
    einCountry: Type.String(),
    companyType: Type.String(),
    isPublicCompany: Type.Boolean(),
    businessRegistrationIdentifier: Type.String(),
    businessRegionsOfOperation: Type.String(),
    // Address
    street: Type.String(),
    streetSecondary: Nullable(Type.String()),
    city: Type.String(),
    state: Type.String(),
    postalCode: Type.String(),
    country: Type.String(),
    // Online presence
    websiteUrl: Nullable(Type.String()),
    socialMediaUrl: Nullable(Type.String()),
    // Authorized representative
    contactFirstName: Type.String(),
    contactLastName: Type.String(),
    contactEmail: Type.String(),
    contactPhone: Type.String(),
    contactBusinessTitle: Type.String(),
    contactJobPosition: Type.String(),
    brandContactEmail: Nullable(Type.String()),
    // Industry
    verticalType: Type.String(),
    // Stock info (public companies)
    stockExchange: Nullable(Type.String()),
    stockTicker: Nullable(Type.String()),
    // Failure
    failureReason: Nullable(Type.String()),
    // Populated on rejection. Mix of Twilio TCR category codes
    // (TAX_ID, BUSINESS_NAME, ...) and human-readable noncompliant
    // requirement messages from the underlying TrustProduct evaluation.
    // syncBrandStatus merges both sources.
    brandFeedback: Nullable(Type.Array(Type.String())),
})
export type BrandRegistration = Static<typeof BrandRegistration>

/**
 * Refresh-button outcomes from the a2p sync endpoint. We surface these
 * to the UI so a click on Refresh can produce visible feedback even
 * when there's nothing to sync (the row never reached Twilio) — the
 * old contract returned the row unchanged and the toast lied about
 * "Brand status refreshed".
 */
export enum SyncBrandOutcome {
    SYNCED = 'SYNCED',
    NOT_SUBMITTED_TO_TWILIO = 'NOT_SUBMITTED_TO_TWILIO',
    TWILIO_ERROR = 'TWILIO_ERROR',
}

export const SyncBrandStatusResponse = Type.Object({
    brand: BrandRegistration,
    outcome: Type.Enum(SyncBrandOutcome),
    message: Nullable(Type.String()),
})
export type SyncBrandStatusResponse = Static<typeof SyncBrandStatusResponse>

export const CreateBrandRegistrationRequest = Type.Object({
    companyName: Type.String(),
    ein: Type.String(),
    einCountry: Type.String({ default: 'US' }),
    companyType: Type.String(),
    isPublicCompany: Type.Boolean({ default: false }),
    businessRegistrationIdentifier: Type.String({ default: 'EIN' }),
    businessRegionsOfOperation: Type.String({ default: 'USA_AND_CANADA' }),
    // Address
    street: Type.String(),
    streetSecondary: Type.Optional(Type.String()),
    city: Type.String(),
    state: Type.String(),
    postalCode: Type.String(),
    country: Type.String({ default: 'US' }),
    // Online presence
    websiteUrl: Type.Optional(Type.String()),
    socialMediaUrl: Type.Optional(Type.String()),
    // Authorized representative
    contactFirstName: Type.String(),
    contactLastName: Type.String(),
    contactEmail: Type.String(),
    contactPhone: Type.String(),
    contactBusinessTitle: Type.String(),
    contactJobPosition: Type.String({ default: 'Other' }),
    brandContactEmail: Type.Optional(Type.String()),
    // Industry
    verticalType: Type.String(),
    // Stock info (public companies only)
    stockExchange: Type.Optional(Type.String()),
    stockTicker: Type.Optional(Type.String()),
})
export type CreateBrandRegistrationRequest = Static<typeof CreateBrandRegistrationRequest>

// ── Campaign ──

export enum A2pCampaignStatus {
    PENDING = 'PENDING',
    APPROVED = 'APPROVED',
    REJECTED = 'REJECTED',
    SUSPENDED = 'SUSPENDED',
    FAILED = 'FAILED',
}

export enum A2pCampaignUseCase {
    CUSTOMER_CARE = 'CUSTOMER_CARE',
    MARKETING = 'MARKETING',
    ACCOUNT_NOTIFICATION = 'ACCOUNT_NOTIFICATION',
    TWO_FACTOR_AUTH = 'TWO_FACTOR_AUTH',
    DELIVERY_NOTIFICATION = 'DELIVERY_NOTIFICATION',
    MIXED = 'MIXED',
    LOW_VOLUME = 'LOW_VOLUME',
}

export const A2pCampaign = Type.Object({
    ...BaseModelSchema,
    platformId: ApId,
    brandRegistrationId: ApId,
    twilioMessagingServiceSid: Nullable(Type.String()),
    twilioCampaignSid: Nullable(Type.String()),
    status: Type.Enum(A2pCampaignStatus),
    name: Type.String(),
    useCase: Type.Enum(A2pCampaignUseCase),
    description: Type.String(),
    messageFlow: Type.String(),
    sampleMessage1: Type.String(),
    sampleMessage2: Nullable(Type.String()),
    hasEmbeddedLinks: Type.Boolean(),
    hasEmbeddedPhone: Type.Boolean(),
    // Opt-in / opt-out / help
    optInMessage: Type.String(),
    optInKeywords: Type.String(),
    optOutMessage: Type.String(),
    optOutKeywords: Type.String(),
    helpMessage: Type.String(),
    helpKeywords: Type.String(),
    failureReason: Nullable(Type.String()),
})
export type A2pCampaign = Static<typeof A2pCampaign>

export const CreateA2pCampaignRequest = Type.Object({
    brandRegistrationId: ApId,
    name: Type.String(),
    useCase: Type.Enum(A2pCampaignUseCase),
    description: Type.String(),
    messageFlow: Type.String(),
    sampleMessage1: Type.String(),
    sampleMessage2: Type.Optional(Type.String()),
    hasEmbeddedLinks: Type.Boolean({ default: false }),
    hasEmbeddedPhone: Type.Boolean({ default: false }),
    optInMessage: Type.String(),
    optInKeywords: Type.String({ default: 'START, YES' }),
    optOutMessage: Type.String(),
    optOutKeywords: Type.String({ default: 'STOP, UNSUBSCRIBE' }),
    helpMessage: Type.String(),
    helpKeywords: Type.String({ default: 'HELP, INFO' }),
})
export type CreateA2pCampaignRequest = Static<typeof CreateA2pCampaignRequest>

export const AssignNumberToCampaignRequest = Type.Object({
    campaignId: ApId,
    phoneNumberId: ApId,
})
export type AssignNumberToCampaignRequest = Static<typeof AssignNumberToCampaignRequest>
