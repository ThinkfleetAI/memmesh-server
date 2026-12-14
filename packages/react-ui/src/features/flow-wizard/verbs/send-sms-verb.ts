import { UpdateActionRequest } from '@activepieces/shared';
import { MessageSquare } from 'lucide-react';

import { CompileContext, FieldSpec, Verb } from '../types';

/**
 * "Send an SMS" verb — uses the operator's per-project Twilio
 * connection. The Twilio piece's `from` prop is a phone-number
 * dropdown sourced from the connection itself, so the wizard only
 * needs To + body; the From number is picked at flow-builder time.
 */

const FIELDS: FieldSpec[] = [
    {
        kind: 'text',
        name: 'to',
        label: 'To (phone number)',
        placeholder: '{{ trigger.phone }}',
        required: true,
    },
    {
        kind: 'textarea',
        name: 'body',
        label: 'Message body',
        placeholder: 'Hi {{ trigger.name }}, your order is ready.',
        required: true,
    },
];

type Config = {
    to?: string;
    body?: string;
};

function compile(rawConfig: Record<string, unknown>, ctx: CompileContext): { name: string; action: UpdateActionRequest } {
    const config = rawConfig as Config;
    const stepName = `step_${ctx.stepIndex + 1}_send_sms`;
    return {
        name: stepName,
        action: {
            type: 'PIECE',
            name: stepName,
            displayName: 'Send SMS',
            valid: Boolean(config.to && config.body),
            settings: {
                pieceName: '@activepieces/piece-twilio',
                pieceVersion: '~0.0.1',
                actionName: 'send_sms',
                input: {
                    to: config.to ?? '',
                    body: config.body ?? '',
                    // `from` is left empty — the Twilio piece's connection
                    // exposes the operator's purchased numbers as a
                    // dropdown, picked when they open the flow in the
                    // builder for the first time. Keeps the wizard from
                    // having to fetch numbers separately.
                },
                propertySettings: {},
            },
        } as UpdateActionRequest,
    };
}

export const sendSmsVerb: Verb = {
    id: 'send-sms',
    label: 'Send an SMS',
    description: 'Send a text message via your Twilio connection. Pick the From number once, in the flow builder.',
    icon: MessageSquare,
    category: 'messaging',
    requiredPieceNames: () => ['@activepieces/piece-twilio'],
    configFields: FIELDS,
    defaultConfig: {
        to: '{{ trigger.phone }}',
        body: '',
    },
    validate: (rawConfig) => {
        const config = rawConfig as Config;
        if (!config.to) return 'Pick a recipient phone number.';
        if (!config.body) return 'Add the message body.';
        return null;
    },
    compile,
};
