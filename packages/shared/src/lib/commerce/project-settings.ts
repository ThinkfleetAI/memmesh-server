import { Static, Type } from '@sinclair/typebox'
import { BaseModelSchema, Nullable } from '../common/base-model'
import { ApId } from '../common/id-generator'

/**
 * Per-project commerce defaults.
 *
 * Settings that apply across all products / orders / quotes in the
 * project so the operator doesn't have to retype them. v1 covers
 * markup percentages — products without their own `markupPct` /
 * `customizationMarkupPct` fall back to these in the UI's suggested-
 * retail math.
 *
 * Auto-created on first read with all fields null (no enforced
 * defaults). Operator opts in by editing.
 */
export const CommerceProjectSettings = Type.Object({
    ...BaseModelSchema,
    platformId: ApId,
    projectId: ApId,
    /** Default percentage markup applied to product cost. Null means
     *  no project-level default — the UI hides the suggested retail
     *  for products that also don't have their own markupPct. */
    defaultMarkupPct: Nullable(Type.Number({ minimum: 0 })),
    /** Default percentage markup for value-add work (decoration,
     *  customization, assembly). Same fallback semantics. */
    defaultCustomizationMarkupPct: Nullable(Type.Number({ minimum: 0 })),
})
export type CommerceProjectSettings = Static<typeof CommerceProjectSettings>

export const UpdateCommerceProjectSettingsRequest = Type.Object({
    defaultMarkupPct: Type.Optional(Nullable(Type.Number({ minimum: 0 }))),
    defaultCustomizationMarkupPct: Type.Optional(Nullable(Type.Number({ minimum: 0 }))),
})
export type UpdateCommerceProjectSettingsRequest = Static<typeof UpdateCommerceProjectSettingsRequest>
