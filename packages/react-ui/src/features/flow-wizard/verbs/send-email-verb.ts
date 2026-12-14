import { UpdateActionRequest } from '@activepieces/shared';
import { Mail } from 'lucide-react';

import { CompileContext, FieldSpec, Verb } from '../types';

/**
 * "Send an email" verb — uses the operator's per-project Resend
 * connection. Fits when the operator wants a transactional one-off
 * email (Stripe charge → confirmation, form submitted → thank you);
 * for marketing blasts they should reach for the campaign verb instead.
 *
 * Auth: the Resend connection is required. The wizard relies on the
 * piece's existing connection-picker dialog when the user opens the
 * flow in the builder for the first time after save.
 */

const FIELDS: FieldSpec[] = [
    {
        kind: 'text',
        name: 'to',
        label: 'To (email)',
        placeholder: '{{ trigger.email }}',
        required: true,
    },
    {
        kind: 'text',
        name: 'fromName',
        label: 'From name',
        placeholder: 'Your Business',
        required: true,
    },
    {
        kind: 'text',
        name: 'fromEmail',
        label: 'From email',
        placeholder: 'hello@example.com',
        required: true,
    },
    {
        kind: 'text',
        name: 'subject',
        label: 'Subject',
        required: true,
    },
    {
        kind: 'textarea',
        name: 'body',
        label: 'Body (HTML or text)',
        placeholder: 'Hi {{ trigger.name }}, …',
        required: true,
    },
];

type Config = {
    to?: string;
    fromName?: string;
    fromEmail?: string;
    subject?: string;
    body?: string;
};

function compile(rawConfig: Record<string, unknown>, ctx: CompileContext): { name: string; action: UpdateActionRequest } {
    const config = rawConfig as Config;
    const stepName = `step_${ctx.stepIndex + 1}_send_email`;
    return {
        name: stepName,
        action: {
            type: 'PIECE',
            name: stepName,
            displayName: 'Send email',
            valid: Boolean(config.to && config.fromEmail && config.subject && config.body),
            settings: {
                pieceName: '@activepieces/piece-resend',
                pieceVersion: '~0.0.1',
                actionName: 'send_email',
                input: {
                    to: config.to ? [config.to] : [],
                    from_name: config.fromName ?? '',
                    from: config.fromEmail ?? '',
                    subject: config.subject ?? '',
                    content_type: 'html',
                    content: config.body ?? '',
                },
                propertySettings: {},
            },
        } as UpdateActionRequest,
    };
}

export const sendEmailVerb: Verb = {
    id: 'send-email',
    label: 'Send an email',
    description: 'Send a one-off email via your Resend connection. Use {{ trigger.* }} mentions to fill in fields from the trigger.',
    icon: Mail,
    category: 'messaging',
    requiredPieceNames: () => ['@activepieces/piece-resend'],
    configFields: FIELDS,
    defaultConfig: {
        to: '{{ trigger.email }}',
        fromName: '',
        fromEmail: '',
        subject: '',
        body: '',
    },
    validate: (rawConfig) => {
        const config = rawConfig as Config;
        if (!config.to) return 'Pick who the email goes to.';
        if (!config.fromEmail) return 'Set the from email address.';
        if (!config.subject) return 'Add a subject line.';
        if (!config.body) return 'Add the email body.';
        return null;
    },
    compile,
};
