import { UpdateActionRequest } from '@activepieces/shared';
import { Workflow } from 'lucide-react';

import { CompileContext, FieldSpec, Verb } from '../types';

/**
 * "Run another flow" verb — invokes an existing Activepieces flow.
 * Useful for composing higher-order automations: this flow handles
 * onboarding, then kicks off a separate "send weekly digest" flow.
 *
 * Compiles to the standard `run-another-flow` action that ships with
 * the Activepieces flow framework.
 */

const FIELDS: FieldSpec[] = [
    {
        kind: 'text',
        name: 'flowId',
        label: 'Flow ID to run',
        required: true,
    },
    {
        kind: 'textarea',
        name: 'payloadJson',
        label: 'Payload (JSON, optional)',
        placeholder: '{ "customerId": "{{ trigger.customerId }}" }',
    },
];

type Config = {
    flowId?: string;
    payloadJson?: string;
};

function compile(rawConfig: Record<string, unknown>, ctx: CompileContext): { name: string; action: UpdateActionRequest } {
    const config = rawConfig as Config;
    const stepName = `step_${ctx.stepIndex + 1}_run_flow`;

    let payload: Record<string, unknown> = {};
    if (config.payloadJson) {
        try {
            payload = JSON.parse(config.payloadJson) as Record<string, unknown>;
        }
        catch {
            payload = {};
        }
    }

    return {
        name: stepName,
        action: {
            type: 'PIECE',
            name: stepName,
            displayName: 'Run another flow',
            valid: Boolean(config.flowId),
            settings: {
                pieceName: '@activepieces/piece-flows',
                pieceVersion: '~0.0.1',
                actionName: 'run_flow',
                input: {
                    flowId: config.flowId ?? '',
                    payload,
                },
                propertySettings: {},
            },
        } as UpdateActionRequest,
    };
}

export const runAnotherFlowVerb: Verb = {
    id: 'run-another-flow',
    label: 'Run another flow',
    description: 'Trigger an existing Activepieces flow as a sub-step. Useful for composing automations.',
    icon: Workflow,
    category: 'admin',
    requiredPieceNames: () => ['@activepieces/piece-flows'],
    configFields: FIELDS,
    defaultConfig: {
        flowId: '',
        payloadJson: '',
    },
    validate: (rawConfig) => {
        const config = rawConfig as Config;
        if (!config.flowId) return 'Pick the flow to run.';
        if (config.payloadJson) {
            try {
                JSON.parse(config.payloadJson);
            }
            catch {
                return 'Payload must be valid JSON.';
            }
        }
        return null;
    },
    compile,
};
