import { Static, Type } from '@sinclair/typebox'
import { McpServiceCategory } from '../mcp-services'
import { PersonaCategory, PersonaToolProfile } from '../persona'

export enum ProductTemplateId {
    INSUREFLOW = 'insureflow',
    DATAPILOT = 'datapilot',
    SALESFORGE = 'salesforge',
}

export enum ProductTemplateStatus {
    ACTIVE = 'active',
    COMING_SOON = 'coming_soon',
    ARCHIVED = 'archived',
}

export const ProductTemplatePersonaConfig = Type.Object({
    name: Type.String(),
    description: Type.String(),
    icon: Type.String(),
    category: Type.Enum(PersonaCategory),
    systemPromptTemplate: Type.String(),
    toolProfile: Type.Enum(PersonaToolProfile),
    defaultAiProvider: Type.String(),
    defaultModelId: Type.String(),
    defaultTemperature: Type.Number(),
    defaultMaxTokens: Type.Number(),
    defaultReasoningMode: Type.Boolean(),
    expertisePack: Type.Union([Type.String(), Type.Null()]),
})

export type ProductTemplatePersonaConfig = Static<typeof ProductTemplatePersonaConfig>

export const ProductTemplateToolBundle = Type.Object({
    /** MCP service categories to enable */
    enabledCategories: Type.Array(Type.Enum(McpServiceCategory)),
    /** Specific built-in tool names to enable (overrides category-level) */
    enabledToolNames: Type.Optional(Type.Array(Type.String())),
    /** Whether database tools should be in read-only mode */
    databaseReadOnly: Type.Optional(Type.Boolean()),
})

export type ProductTemplateToolBundle = Static<typeof ProductTemplateToolBundle>

export const ProductTemplateOnboardingStep = Type.Object({
    id: Type.String(),
    title: Type.String(),
    description: Type.String(),
    /** Type of onboarding action */
    type: Type.Union([
        Type.Literal('connect_service'),
        Type.Literal('upload_knowledge'),
        Type.Literal('configure'),
        Type.Literal('first_task'),
    ]),
    /** For connect_service: which MCP category to connect */
    serviceCategory: Type.Optional(Type.Enum(McpServiceCategory)),
    /** For first_task: suggested prompt to try */
    suggestedPrompt: Type.Optional(Type.String()),
})

export type ProductTemplateOnboardingStep = Static<typeof ProductTemplateOnboardingStep>

export const ProductTemplateKnowledgeBaseSeed = Type.Object({
    name: Type.String(),
    description: Type.String(),
    /** Suggested document types for the user to upload */
    suggestedDocTypes: Type.Array(Type.String()),
})

export type ProductTemplateKnowledgeBaseSeed = Static<typeof ProductTemplateKnowledgeBaseSeed>

/**
 * A crew member definition for multi-agent product templates (e.g. SalesForge).
 * Each crew member gets its own agent with a specific persona config.
 */
export const ProductTemplateCrewMember = Type.Object({
    role: Type.String(),
    persona: ProductTemplatePersonaConfig,
    toolBundle: ProductTemplateToolBundle,
})

export type ProductTemplateCrewMember = Static<typeof ProductTemplateCrewMember>

export const ProductTemplate = Type.Object({
    id: Type.String(),
    name: Type.String(),
    description: Type.String(),
    icon: Type.String(),
    status: Type.Enum(ProductTemplateStatus),
    /** Primary persona for single-agent templates */
    persona: Type.Optional(ProductTemplatePersonaConfig),
    /** Crew members for multi-agent templates (overrides persona) */
    crew: Type.Optional(Type.Array(ProductTemplateCrewMember)),
    /** Tools to enable for the primary agent */
    toolBundle: ProductTemplateToolBundle,
    /** Knowledge bases to seed on creation */
    knowledgeBases: Type.Array(ProductTemplateKnowledgeBaseSeed),
    /** Onboarding steps shown to the user after creation */
    onboardingSteps: Type.Array(ProductTemplateOnboardingStep),
    /** Landing page route (e.g. '/insureflow') */
    route: Type.String(),
    /** Tagline for marketing/display */
    tagline: Type.String(),
    /** Features list for product card */
    features: Type.Array(Type.String()),
    /** Pricing tiers */
    pricing: Type.Optional(Type.Array(Type.Object({
        name: Type.String(),
        price: Type.String(),
        features: Type.Array(Type.String()),
    }))),
})

export type ProductTemplate = Static<typeof ProductTemplate>
