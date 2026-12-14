import { describe, expect, it } from 'vitest'
import {
    AbsenceTriggerConfig as AP_AbsenceTriggerSchema,
    EngagementActionType as AP_ActionType,
    EngagementChannel as AP_Channel,
    EngagementTriggerType as AP_TriggerType,
    EventTriggerConfig as AP_EventTriggerSchema,
    ScheduleTriggerConfig as AP_ScheduleTriggerSchema,
    TriggerMode as AP_TriggerMode,
} from '@activepieces/shared'
import type { Static } from '@sinclair/typebox'
import type {
    AbsenceTriggerConfigShape,
    EngagementActionKind,
    EngagementChannelKind,
    EngagementTriggerKind,
    EventTriggerConfigShape,
    ScheduleTriggerConfigShape,
    TriggerModeKind,
} from '@thinkfleet/engagement-core'

type AP_Schedule = Static<typeof AP_ScheduleTriggerSchema>
type AP_Event = Static<typeof AP_EventTriggerSchema>
type AP_Absence = Static<typeof AP_AbsenceTriggerSchema>

/**
 * Parity guard: engagement-core plain-TS kinds must stay in lockstep with
 * the shared TypeBox enums that existing rules are serialized against.
 * Saved rules in the `engagement_rule` table reference these values as
 * strings; drift breaks deployed customers' saved automations.
 */
type AssertAssignable<A, B> = [A] extends [B] ? ([B] extends [A] ? true : never) : never

/* eslint-disable @typescript-eslint/no-unused-vars */
const _schedule_core_to_ap: AssertAssignable<ScheduleTriggerConfigShape, AP_Schedule> = true
const _event_core_to_ap: AssertAssignable<EventTriggerConfigShape, AP_Event> = true
const _absence_core_to_ap: AssertAssignable<AbsenceTriggerConfigShape, AP_Absence> = true
/* eslint-enable @typescript-eslint/no-unused-vars */

describe('EngagementTriggerType parity', () => {
    it('every AP trigger-type string matches a core EngagementTriggerKind', () => {
        const apValues = Object.values(AP_TriggerType) as string[]
        const coreValues: EngagementTriggerKind[] = ['schedule', 'event', 'absence']
        for (const v of apValues) expect(coreValues).toContain(v)
        expect(apValues).toHaveLength(coreValues.length)
    })
})

describe('EngagementActionType parity', () => {
    it('every AP action-type string matches a core EngagementActionKind', () => {
        const apValues = Object.values(AP_ActionType) as string[]
        const coreValues: EngagementActionKind[] = [
            'generate_offer',
            'send_reminder',
            're_engage',
            'custom',
            'dispatch_flow_event',
        ]
        for (const v of apValues) expect(coreValues).toContain(v)
        expect(apValues).toHaveLength(coreValues.length)
    })
})

describe('EngagementChannel parity', () => {
    it('every AP channel enum matches a core EngagementChannelKind', () => {
        const apValues = Object.values(AP_Channel) as string[]
        const coreValues: EngagementChannelKind[] = ['sms', 'email', 'whatsapp', 'webchat']
        for (const v of apValues) expect(coreValues).toContain(v)
        expect(apValues).toHaveLength(coreValues.length)
    })
})

describe('TriggerMode parity', () => {
    it('every AP TriggerMode value matches a core TriggerModeKind', () => {
        const apValues = Object.values(AP_TriggerMode) as string[]
        const coreValues: TriggerModeKind[] = ['manual', 'cron', 'ai-heartbeat']
        for (const v of apValues) expect(coreValues).toContain(v)
        expect(apValues).toHaveLength(coreValues.length)
    })
})

describe('customer continuity — saved rules', () => {
    it('a rule trigger from a pre-extraction rule decodes cleanly into the core union', () => {
        const savedScheduleTrigger = {
            type: AP_TriggerType.SCHEDULE,
            cronExpression: '0 9 * * MON',
            timezone: 'America/Chicago',
        }
        const coreForm: ScheduleTriggerConfigShape = {
            type: 'schedule',
            cronExpression: savedScheduleTrigger.cronExpression,
            timezone: savedScheduleTrigger.timezone,
        }
        expect(coreForm.cronExpression).toBe('0 9 * * MON')
    })

    it('an absence trigger with the full envelope stays structurally compatible', () => {
        const savedAbsenceTrigger: AP_Absence = {
            type: AP_TriggerType.ABSENCE,
            eventType: 'store_visit',
            absenceDays: 30,
            checkCronExpression: '0 11 * * *',
            timezone: 'America/Los_Angeles',
        }
        const coreForm: AbsenceTriggerConfigShape = savedAbsenceTrigger
        expect(coreForm.absenceDays).toBe(30)
    })
})
