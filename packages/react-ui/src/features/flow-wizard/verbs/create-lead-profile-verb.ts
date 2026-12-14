import { UpdateActionRequest } from '@activepieces/shared';
import { UserPlus } from 'lucide-react';

import { CompileContext, FieldSpec, Verb } from '../types';

/**
 * "Add to lead profiles" verb — pushes the trigger's identifier into
 * the lead-profiles enrichment pipeline so the OSINT sources kick off
 * automatically. Common pattern: form submission → create lead profile
 * by email; voicemail dropped → create lead profile by phone.
 *
 * Compiles to a single HTTP POST against the existing lead-profiles
 * create endpoint. Auth fills in via the flow builder's piece-auth
 * dialog after first save (project API key).
 */

const FIELDS: FieldSpec[] = [
    {
        kind: 'text',
        name: 'kind',
        label: 'Profile kind (person or company)',
        placeholder: 'person',
        required: true,
    },
    {
        kind: 'text',
        name: 'primaryIdentifier',
        label: 'Identifier (email, phone, domain, or name)',
        placeholder: '{{ trigger.email }}',
        required: true,
    },
    {
        kind: 'text',
        name: 'displayName',
        label: 'Display name (optional)',
        placeholder: '{{ trigger.name }}',
    },
];

type Config = {
    kind?: string;
    primaryIdentifier?: string;
    displayName?: string;
};

function compile(rawConfig: Record<string, unknown>, ctx: CompileContext): { name: string; action: UpdateActionRequest } {
    const config = rawConfig as Config;
    const stepName = `step_${ctx.stepIndex + 1}_create_lead_profile`;
    const apiPath = `/v1/projects/${ctx.projectId}/lead-profiles`;

    const body: Record<string, unknown> = {
        kind: (config.kind ?? 'person').toLowerCase() === 'company' ? 'company' : 'person',
        primaryIdentifier: config.primaryIdentifier ?? '',
        enrichImmediately: true,
    };
    if (config.displayName) body.displayName = config.displayName;

    return {
        name: stepName,
        action: {
            type: 'PIECE',
            name: stepName,
            displayName: 'Add to lead profiles',
            valid: Boolean(config.primaryIdentifier),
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

export const createLeadProfileVerb: Verb = {
    id: 'create-lead-profile',
    label: 'Add to lead profiles',
    description: 'Create a new lead profile from the trigger and start enrichment automatically.',
    icon: UserPlus,
    category: 'leads',
    requiredPieceNames: () => ['@activepieces/piece-http'],
    configFields: FIELDS,
    defaultConfig: {
        kind: 'person',
        primaryIdentifier: '{{ trigger.email }}',
        displayName: '',
    },
    validate: (rawConfig) => {
        const config = rawConfig as Config;
        if (!config.primaryIdentifier) return 'Set the identifier (email, phone, domain, or name).';
        return null;
    },
    compile,
};
