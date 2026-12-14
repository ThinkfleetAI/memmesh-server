import { UpdateActionRequest } from '@activepieces/shared';
import { ListPlus } from 'lucide-react';

import { CompileContext, FieldSpec, Verb } from '../types';

/**
 * "Add to a list" verb — pushes a customer onto an existing static list.
 * Compiles to a single HTTP POST against
 * /v1/projects/:projectId/static-lists/:id/members.
 *
 * Common pattern: form submission → add to "newsletter" list; review
 * responded → add to "happy customers" list; lapsed customer → add to
 * "win-back" list.
 */

const FIELDS: FieldSpec[] = [
    {
        kind: 'text',
        name: 'staticListId',
        label: 'Static list ID',
        placeholder: 'lst_xxx',
        required: true,
    },
    {
        kind: 'text',
        name: 'customerId',
        label: 'Customer ID (typically {{ trigger.customerId }})',
        placeholder: '{{ trigger.customerId }}',
        required: true,
    },
];

type Config = {
    staticListId?: string;
    customerId?: string;
};

function compile(rawConfig: Record<string, unknown>, ctx: CompileContext): { name: string; action: UpdateActionRequest } {
    const config = rawConfig as Config;
    const stepName = `step_${ctx.stepIndex + 1}_add_to_list`;
    const apiPath = `/v1/projects/${ctx.projectId}/static-lists/${config.staticListId ?? ''}/members`;

    const body = {
        customerIds: [config.customerId ?? '{{ trigger.customerId }}'],
    };

    return {
        name: stepName,
        action: {
            type: 'PIECE',
            name: stepName,
            displayName: 'Add to static list',
            valid: Boolean(config.staticListId && config.customerId),
            settings: {
                pieceName: '@activepieces/piece-http',
                pieceVersion: '~0.0.1',
                actionName: 'send_request',
                input: {
                    method: 'POST',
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

export const addToListVerb: Verb = {
    id: 'add-to-list',
    label: 'Add to a list',
    description: 'Push a customer onto a saved static list. Idempotent — already-members are skipped.',
    icon: ListPlus,
    category: 'admin',
    requiredPieceNames: () => ['@activepieces/piece-http'],
    configFields: FIELDS,
    defaultConfig: {
        staticListId: '',
        customerId: '{{ trigger.customerId }}',
    },
    validate: (rawConfig) => {
        const config = rawConfig as Config;
        if (!config.staticListId) return 'Pick a static list.';
        if (!config.customerId) return 'Customer ID is required.';
        return null;
    },
    compile,
};
