import { Static, Type } from '@sinclair/typebox'
import { VoiceConfig } from '../chatbot/chatbot'
import { BaseModelSchema, Nullable, NullableEnum } from '../common/base-model'
import { McpServiceCategory } from '../mcp-services/mcp-built-in-service'
import {
    EditionCompliance,
    EditionOnboardingStepKind,
    EditionSlug,
} from './edition-types'

export const EditionBranding = Type.Object({
    productName: Type.String(),
    tagline: Nullable(Type.String()),
    logoLightUrl: Type.String(),
    logoDarkUrl: Type.String(),
    faviconUrl: Type.String(),
    primaryColor: Type.String(),
    accentColor: Nullable(Type.String()),
    emailSenderName: Type.String(),
    emailSenderAddress: Type.String(),
    supportEmail: Nullable(Type.String()),
    marketingUrl: Nullable(Type.String()),
})
export type EditionBranding = Static<typeof EditionBranding>

export const EditionLocationLevel = Type.Object({
    key: Type.String(),
    label: Type.String(),
    pluralLabel: Type.String(),
})
export type EditionLocationLevel = Static<typeof EditionLocationLevel>

export const EditionLocationHierarchy = Type.Object({
    enabled: Type.Boolean(),
    required: Type.Boolean(),
    levels: Type.Array(EditionLocationLevel),
})
export type EditionLocationHierarchy = Static<typeof EditionLocationHierarchy>

export const EditionOnboardingStep = Type.Object({
    kind: Type.Enum(EditionOnboardingStepKind),
    title: Type.String(),
    description: Nullable(Type.String()),
    required: Type.Boolean(),
    customId: Nullable(Type.String()),
})
export type EditionOnboardingStep = Static<typeof EditionOnboardingStep>

export const EditionPricingTier = Type.Object({
    id: Type.String(),
    name: Type.String(),
    monthlyUsd: Type.Number(),
    blurb: Nullable(Type.String()),
    features: Type.Array(Type.String()),
    usageOverages: Type.Boolean(),
    popular: Type.Boolean(),
    // When set, this tier is backed by a flobyte_plan_definition row — that's
    // the one that actually charges via Stripe. Null means marketing-only.
    planDefinitionId: Nullable(Type.String()),
    planDefinitionName: Nullable(Type.String()),
})
export type EditionPricingTier = Static<typeof EditionPricingTier>

export const EditionDashboardWidget = Type.Object({
    id: Type.String(),
    title: Type.String(),
    blurb: Nullable(Type.String()),
})
export type EditionDashboardWidget = Static<typeof EditionDashboardWidget>

export const EditionManifest = Type.Object({
    slug: Type.Enum(EditionSlug),
    parentSlug: NullableEnum(Type.Enum(EditionSlug)),
    displayName: Type.String(),
    description: Type.String(),
    domain: Type.String(),
    aliasDomains: Type.Array(Type.String()),
    branding: EditionBranding,
    enabledPacks: Type.Array(Type.Enum(McpServiceCategory)),
    defaultPersonas: Type.Array(Type.String()),
    locationHierarchy: EditionLocationHierarchy,
    onboardingFlow: Type.Array(EditionOnboardingStep),
    pricingPlans: Type.Array(EditionPricingTier),
    dashboardWidgets: Type.Array(EditionDashboardWidget),
    compliance: Type.Array(Type.Enum(EditionCompliance)),
    defaultVoiceConfig: Nullable(VoiceConfig),
    defaultGreeting: Nullable(Type.String()),
})
export type EditionManifest = Static<typeof EditionManifest>

export const Edition = Type.Composite([
    Type.Object({ ...BaseModelSchema }),
    Type.Object({
        isSystem: Type.Boolean(),
        platformId: Nullable(Type.String()),
    }),
    EditionManifest,
])
export type Edition = Static<typeof Edition>

export const CreateEditionRequest = Type.Omit(EditionManifest, [])
export type CreateEditionRequest = Static<typeof CreateEditionRequest>

export const UpdateEditionRequest = Type.Partial(EditionManifest)
export type UpdateEditionRequest = Static<typeof UpdateEditionRequest>
