import { describe, expect, it } from 'vitest'
import {
    CHANNEL_TEXT_LIMITS as AP_CHANNEL_TEXT_LIMITS,
    ChannelInboundEvent as AP_InboundSchema,
    ChannelMessage as AP_MessageSchema,
    ChannelMessageRole as AP_Role,
    ChannelOutboundRequest as AP_OutboundSchema,
    ChannelType as AP_ChannelType,
} from '@activepieces/shared'
import type { Static } from '@sinclair/typebox'
import {
    CHANNEL_TEXT_LIMITS as CORE_CHANNEL_TEXT_LIMITS,
    type ChannelInboundEventShape,
    type ChannelKind,
    type ChannelMessageShape,
    type ChannelOutboundRequestShape,
    type ChannelRole,
} from '@thinkfleet/engagement-core'

type AP_InboundEvent = Static<typeof AP_InboundSchema>
type AP_OutboundRequest = Static<typeof AP_OutboundSchema>
type AP_Message = Static<typeof AP_MessageSchema>

/**
 * Parity between the backend's shared TypeBox types (the HTTP contract
 * deployed customers rely on) and the engagement-core plain-TS shapes.
 *
 * The assertion helper `AssertAssignable` pins mutual assignability at
 * compile time. If shared ever adds a field, renames one, or flips
 * required<->optional on either side, one of these unused constants fails
 * to compile and the extraction PR that introduced the drift cannot merge.
 */
type AssertAssignable<A, B> = [A] extends [B] ? ([B] extends [A] ? true : never) : never

/* eslint-disable @typescript-eslint/no-unused-vars */
const _inbound_core_to_ap: AssertAssignable<ChannelInboundEventShape, AP_InboundEvent> = true
const _outbound_core_to_ap: AssertAssignable<ChannelOutboundRequestShape, AP_OutboundRequest> = true
const _message_core_to_ap: AssertAssignable<ChannelMessageShape, AP_Message> = true
/* eslint-enable @typescript-eslint/no-unused-vars */

describe('ChannelKind ↔ ChannelType parity', () => {
    it('every AP ChannelType value exists in engagement-core ChannelKind', () => {
        const apValues = Object.values(AP_ChannelType) as string[]
        const coreKinds: ChannelKind[] = [
            'whatsapp',
            'telegram',
            'discord',
            'slack',
            'teams',
            'sms',
            'email',
            'webchat',
            'voice',
        ]
        for (const v of apValues) {
            expect(coreKinds).toContain(v)
        }
        expect(apValues).toHaveLength(coreKinds.length)
    })
})

describe('ChannelRole ↔ ChannelMessageRole parity', () => {
    it('every AP ChannelMessageRole maps to a core ChannelRole', () => {
        const apRoles = Object.values(AP_Role) as string[]
        const coreRoles: ChannelRole[] = ['user', 'assistant', 'system']
        for (const r of apRoles) {
            expect(coreRoles).toContain(r)
        }
        expect(apRoles).toHaveLength(coreRoles.length)
    })
})

describe('CHANNEL_TEXT_LIMITS parity', () => {
    it('numeric limits match between shared and engagement-core', () => {
        const apLimits = AP_CHANNEL_TEXT_LIMITS as Record<string, number>
        const coreLimits = CORE_CHANNEL_TEXT_LIMITS as Record<string, number>
        for (const [kind, limit] of Object.entries(coreLimits)) {
            expect(apLimits[kind]).toBe(limit)
        }
        expect(Object.keys(coreLimits).sort()).toEqual(Object.keys(apLimits).sort())
    })
})

describe('customer continuity', () => {
    it('a value built against engagement-core types is accepted as an AP wire event', () => {
        const coreEvent: ChannelInboundEventShape = {
            channelType: 'slack',
            channelId: 'ch-1',
            chatbotId: 'bot-1',
            projectId: 'proj-1',
            platformId: 'plat-1',
            senderId: 'U1',
            senderName: 'Alice',
            text: 'hi',
            rawEvent: { type: 'message' },
            timestamp: '2026-04-19T12:00:00.000Z',
        }
        const apEvent: AP_InboundEvent = coreEvent
        expect(apEvent.chatbotId).toBe('bot-1')
    })

    it('a value built against AP wire types is accepted as an engagement-core event', () => {
        const apEvent: AP_InboundEvent = {
            channelType: AP_ChannelType.SLACK,
            channelId: 'ch-1',
            chatbotId: 'bot-1',
            projectId: 'proj-1',
            platformId: 'plat-1',
            senderId: 'U1',
            senderName: 'Alice',
            text: 'hi',
            rawEvent: { type: 'message' },
            timestamp: '2026-04-19T12:00:00.000Z',
        }
        const coreEvent: ChannelInboundEventShape = apEvent
        expect(coreEvent.senderName).toBe('Alice')
    })
})
