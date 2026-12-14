import { Static, Type } from '@sinclair/typebox'
import { Nullable, NullableEnum } from '../common'

export * from './business-review'
export * from './review-request'
export * from './review-settings'
export * from './review-source-status'

export enum ReputationIntegrationProvider {
    GOOGLE_BUSINESS = 'google_business',
}

/**
 * Conventional externalId used when a the platform tenant connects a review
 * source (currently Google Business Profile) to the Reputation pillar.
 * At most one per project — same `externalId` upsert semantics as the
 * calendar integration.
 */
export const REPUTATION_PROFILE_EXTERNAL_ID = 'growth_reputation_profile'

/**
 * Piece names we accept as reputation providers. We lean on the existing
 * platform OAuth pieces — no parallel OAuth flow.
 */
export const REPUTATION_PIECE_NAMES: Record<ReputationIntegrationProvider, string> = {
    [ReputationIntegrationProvider.GOOGLE_BUSINESS]: '@activepieces/piece-google-my-business',
}

export const ReputationIntegrationStatus = Type.Object({
    connected: Type.Boolean(),
    provider: NullableEnum(Type.Enum(ReputationIntegrationProvider)),
    connectionId: Nullable(Type.String()),
    displayName: Nullable(Type.String()),
    externalId: Type.String(),
})
export type ReputationIntegrationStatus = Static<typeof ReputationIntegrationStatus>

/**
 * One business profile (location) accessible under the project's
 * connected GBP account. A single GBP account can manage many
 * locations (multi-location franchises, agencies, etc); operators
 * pick which one to monitor on the reviews page.
 */
export const ReputationLocation = Type.Object({
    /** GBP account id without the `accounts/` prefix. */
    accountId: Type.String(),
    /** Operator-friendly name of the parent account (e.g. the
     *  business / organization name on the GBP account). */
    accountDisplayName: Nullable(Type.String()),
    /** GBP location id without the `locations/` prefix. Same as
     *  `business_review.locationId` so this filter joins cleanly. */
    locationId: Type.String(),
    /** Operator-friendly name of the location (storefront name). */
    locationName: Type.String(),
})
export type ReputationLocation = Static<typeof ReputationLocation>

export const ReputationLocationsResponse = Type.Object({
    items: Type.Array(ReputationLocation),
})
export type ReputationLocationsResponse = Static<typeof ReputationLocationsResponse>
