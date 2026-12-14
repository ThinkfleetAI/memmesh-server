import { UpdateActionRequest } from '@activepieces/shared';
import { Star } from 'lucide-react';

import { CompileContext, FieldSpec, Verb } from '../types';

/**
 * "Request a review" verb — slice 1 proof.
 *
 * Compiles to an HTTP action that POSTs to the project's existing
 * `/v1/projects/:projectId/review-requests` endpoint. The wizard sets
 * URL + method + body; auth is left to the operator's API key
 * connection (configured in the flow builder once after first save —
 * future work: ship a the platform piece with auth built in).
 *
 * Channel today: email or sms. The endpoint dispatches via the
 * project's per-channel provider connection (Resend / Twilio).
 */

const FIELDS: FieldSpec[] = [
    {
        kind: 'channel',
        name: 'channel',
        label: 'Channel',
        allowed: ['EMAIL', 'SMS'],
        required: true,
    },
    {
        kind: 'message-template',
        name: 'templateId',
        label: 'Message template',
        channelFromField: 'channel',
    },
    {
        kind: 'customer-source',
        name: 'recipient',
        label: 'Who gets the request?',
        modes: ['from-trigger', 'manual'],
        required: true,
    },
];

type Config = {
    channel?: 'EMAIL' | 'SMS';
    templateId?: string | null;
    recipient?: {
        mode: 'from-trigger' | 'manual';
        /** When mode === 'manual', a single customer id picked at wizard
         *  time. Multi-pick is the next iteration. */
        customerId?: string | null;
    };
};

function compile(rawConfig: Record<string, unknown>, ctx: CompileContext): { name: string; action: UpdateActionRequest } {
    const config = rawConfig as Config;
    const stepName = `step_${ctx.stepIndex + 1}_request_review`;
    const apiPath = `/v1/projects/${ctx.projectId}/review-requests`;

    // The body the review-request endpoint accepts. Trigger-derived
    // recipients use `{{ trigger.customerId }}` which the runtime
    // substitutes from the trigger output; manual recipients land
    // their picked id literally.
    const body: Record<string, unknown> = {
        channel: config.channel ?? 'SMS',
    };
    if (config.recipient?.mode === 'from-trigger') {
        body.customerId = '{{ trigger.customerId }}';
    }
    else if (config.recipient?.customerId) {
        body.customerId = config.recipient.customerId;
    }
    if (config.templateId) {
        body.templateId = config.templateId;
    }

    return {
        name: stepName,
        action: {
            type: 'PIECE',
            name: stepName,
            displayName: config.channel === 'EMAIL'
                ? 'Send review request (email)'
                : 'Send review request (SMS)',
            valid: Boolean(config.channel && config.recipient?.mode),
            settings: {
                pieceName: '@activepieces/piece-http',
                pieceVersion: '~0.0.1',
                actionName: 'send_request',
                input: {
                    method: 'POST',
                    url: apiPath,
                    body,
                    headers: {
                        'Content-Type': 'application/json',
                        // Bearer auth is filled in via the piece's auth
                        // dialog once the operator opens the flow in the
                        // builder. The wizard intentionally doesn't
                        // surface API-key entry — hides plumbing.
                    },
                    body_type: 'json',
                    queryParams: {},
                    failsafe: false,
                    timeout: 30,
                },
                propertySettings: {},
            },
        } as UpdateActionRequest,
    };
}

export const requestReviewVerb: Verb = {
    id: 'request-review',
    label: 'Request a review',
    description: 'Send a customer a review request via email or SMS using the project\'s connection.',
    icon: Star,
    category: 'reviews',
    requiredPieceNames: () => ['@activepieces/piece-http'],
    configFields: FIELDS,
    defaultConfig: {
        channel: 'SMS',
        templateId: null,
        recipient: { mode: 'from-trigger', customerId: null },
    },
    validate: (rawConfig) => {
        const config = rawConfig as Config;
        if (!config.channel) return 'Pick email or SMS.';
        if (!config.recipient?.mode) return 'Pick where the recipient comes from.';
        if (config.recipient.mode === 'manual' && !config.recipient.customerId) {
            return 'Pick a contact to send the review request to.';
        }
        return null;
    },
    compile,
};
