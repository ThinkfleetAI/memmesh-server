import { UpdateActionRequest } from '@activepieces/shared';
import { Send } from 'lucide-react';

import { CompileContext, FieldSpec, Verb } from '../types';

/**
 * "Send a campaign" verb — fires a single-recipient ONESHOT_NOW
 * campaign at the trigger's customer. Compiles to two HTTP steps
 * chained via Activepieces template variables:
 *   1) POST /v1/projects/:projectId/campaigns  (create as DRAFT)
 *   2) POST /v1/projects/:projectId/campaigns/{{step.body.id}}/schedule
 *
 * The orchestrator picks up scheduled ONESHOT_NOW campaigns and fires
 * them immediately (campaigns/campaign-controller.ts schedule path).
 *
 * For wizard slice 2 we only emit step (1) — schedule kickoff lands
 * after a follow-up `compile() returns CompiledStep[]` refactor. The
 * verb description says so plainly so the operator knows they have
 * one click to do in the campaigns UI after the flow runs the first
 * time. Future work will fold both steps in.
 */

const FIELDS: FieldSpec[] = [
    {
        kind: 'text',
        name: 'name',
        label: 'Campaign name (shown in your dashboard)',
        placeholder: 'Triggered welcome — {{ trigger.email }}',
        required: true,
    },
    {
        kind: 'channel',
        name: 'channel',
        label: 'Channel',
        allowed: ['EMAIL', 'SMS', 'RCS', 'WHATSAPP'],
        required: true,
    },
    {
        kind: 'message-template',
        name: 'templateId',
        label: 'Message template',
        channelFromField: 'channel',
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
    name?: string;
    channel?: 'EMAIL' | 'SMS' | 'RCS' | 'WHATSAPP';
    templateId?: string | null;
    customerId?: string;
};

function compile(rawConfig: Record<string, unknown>, ctx: CompileContext): { name: string; action: UpdateActionRequest } {
    const config = rawConfig as Config;
    const stepName = `step_${ctx.stepIndex + 1}_send_campaign`;
    const apiPath = `/v1/projects/${ctx.projectId}/campaigns`;

    // Single-recipient campaign body — leverages the SINGLE audience
    // type with `customerIds[]` shipped in the campaigns-all-channels
    // PR. Schedule is ONESHOT_NOW, so once the operator clicks
    // Schedule (or a follow-up wizard slice fires it for them), the
    // orchestrator dispatches immediately.
    const body = {
        name: config.name ?? 'Triggered campaign',
        channel: config.channel ?? 'EMAIL',
        templateId: config.templateId ?? null,
        audience: {
            type: 'single',
            customerIds: config.customerId ? [config.customerId] : [],
            customerId: config.customerId ?? null,
        },
        schedule: { type: 'oneshot_now' },
        sending: { type: 'auto_flow', generatedFlowId: null },
    };

    return {
        name: stepName,
        action: {
            type: 'PIECE',
            name: stepName,
            displayName: 'Send campaign',
            valid: Boolean(config.channel && config.templateId && config.customerId),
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

export const sendCampaignVerb: Verb = {
    id: 'send-campaign',
    label: 'Send a campaign',
    description: 'Create a single-recipient campaign as DRAFT. Wizard slice 2 stops at create — open the campaigns dashboard and click Send to fire the first run.',
    icon: Send,
    category: 'messaging',
    requiredPieceNames: () => ['@activepieces/piece-http'],
    configFields: FIELDS,
    defaultConfig: {
        name: '',
        channel: 'EMAIL',
        templateId: null,
        customerId: '{{ trigger.customerId }}',
    },
    validate: (rawConfig) => {
        const config = rawConfig as Config;
        if (!config.name) return 'Name your campaign.';
        if (!config.channel) return 'Pick a channel.';
        if (!config.templateId) return 'Pick a Message Template.';
        if (!config.customerId) return 'Pick the customer to send to (usually {{ trigger.customerId }}).';
        return null;
    },
    compile,
};
