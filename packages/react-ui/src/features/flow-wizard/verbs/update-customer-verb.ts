import { UpdateActionRequest } from '@activepieces/shared';
import { UserCog } from 'lucide-react';

import { CompileContext, FieldSpec, Verb } from '../types';

/**
 * "Update a customer" verb — patches an existing Customer row with the
 * fields the operator picks. Compiles to an HTTP PATCH against the
 * existing /v1/projects/:projectId/customers/:id endpoint.
 *
 * Common pattern: form submission updates phone + adds a tag; voicemail
 * dropped sets lifecycle stage to LEAD; review responded marks as ACTIVE.
 */

const FIELDS: FieldSpec[] = [
    {
        kind: 'text',
        name: 'customerId',
        label: 'Customer ID (typically {{ trigger.customerId }})',
        placeholder: '{{ trigger.customerId }}',
        required: true,
    },
    {
        kind: 'text',
        name: 'displayName',
        label: 'New display name (optional)',
        placeholder: '{{ trigger.name }}',
    },
    {
        kind: 'text',
        name: 'email',
        label: 'New email (optional)',
        placeholder: '{{ trigger.email }}',
    },
    {
        kind: 'text',
        name: 'phone',
        label: 'New phone (optional)',
        placeholder: '{{ trigger.phone }}',
    },
    {
        kind: 'text',
        name: 'lifecycleStage',
        label: 'New lifecycle stage (lead / prospect / active / lapsed / churned)',
    },
    {
        kind: 'text',
        name: 'tags',
        label: 'Tags to add (comma-separated)',
        placeholder: 'vip, demo-2026',
    },
];

type Config = {
    customerId?: string;
    displayName?: string;
    email?: string;
    phone?: string;
    lifecycleStage?: string;
    tags?: string;
};

function compile(rawConfig: Record<string, unknown>, ctx: CompileContext): { name: string; action: UpdateActionRequest } {
    const config = rawConfig as Config;
    const stepName = `step_${ctx.stepIndex + 1}_update_customer`;
    const customerId = config.customerId ?? '{{ trigger.customerId }}';
    const apiPath = `/v1/projects/${ctx.projectId}/customers/${customerId}`;

    const body: Record<string, unknown> = {};
    if (config.displayName) body.displayName = config.displayName;
    if (config.email) body.email = config.email;
    if (config.phone) body.phone = config.phone;
    if (config.lifecycleStage) body.lifecycleStage = config.lifecycleStage.toLowerCase();
    if (config.tags) {
        body.tags = config.tags.split(',').map((t) => t.trim()).filter(Boolean);
    }

    return {
        name: stepName,
        action: {
            type: 'PIECE',
            name: stepName,
            displayName: 'Update customer',
            valid: Boolean(config.customerId),
            settings: {
                pieceName: '@activepieces/piece-http',
                pieceVersion: '~0.0.1',
                actionName: 'send_request',
                input: {
                    method: 'PATCH',
                    url: apiPath,
                    body,
                    headers: { 'Content-Type': 'application/json' },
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

export const updateCustomerVerb: Verb = {
    id: 'update-customer',
    label: 'Update a customer',
    description: 'Patch an existing customer row — change display name, email, phone, lifecycle stage, or add tags.',
    icon: UserCog,
    category: 'admin',
    requiredPieceNames: () => ['@activepieces/piece-http'],
    configFields: FIELDS,
    defaultConfig: {
        customerId: '{{ trigger.customerId }}',
        displayName: '',
        email: '',
        phone: '',
        lifecycleStage: '',
        tags: '',
    },
    validate: (rawConfig) => {
        const config = rawConfig as Config;
        if (!config.customerId) return 'Customer ID is required (usually {{ trigger.customerId }}).';
        const anyField = config.displayName || config.email || config.phone || config.lifecycleStage || config.tags;
        if (!anyField) return 'Set at least one field to update.';
        return null;
    },
    compile,
};
