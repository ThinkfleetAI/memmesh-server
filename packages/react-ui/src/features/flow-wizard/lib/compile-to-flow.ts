import {
    FlowOperationType,
    PopulatedFlow,
    UpdateActionRequest,
} from '@activepieces/shared';
import { flowsApi } from '@/features/flows/lib/flows-api';

import { getVerb } from '../verbs/registry';
import {
    buildEmptyTrigger,
    buildPieceTrigger,
    CompileContext,
    WizardState,
    WizardStep,
} from '../types';

/**
 * Wizard → Activepieces flow compiler.
 *
 * Runs as a sequence of API calls so partial failures leave a half-
 * configured flow the user can either continue from or delete:
 *
 *   1. POST /v1/flows  → creates an empty draft.
 *   2. UPDATE_TRIGGER  → installs the picked trigger on that draft.
 *   3. For each wizard step (verb / wait), in order:
 *        ADD_ACTION (parentStep = previous step's name)
 *
 * The compiler is the only place that knows about Activepieces
 * operation shapes — every screen and every verb stays in
 * WizardState-land.
 */

export type CompileResult = {
    flow: PopulatedFlow;
    /** The step names the compiler ended up creating, in order. Used
     *  by the review screen to surface a breadcrumb-style trail. */
    stepNames: string[];
};

export async function compileWizardToFlow(params: {
    projectId: string;
    state: WizardState;
}): Promise<CompileResult> {
    const { projectId, state } = params;
    if (state.trigger === null) {
        throw new Error('Pick a trigger before saving.');
    }

    // Step 1 — create the empty flow.
    let flow: PopulatedFlow = await flowsApi.create({
        displayName: state.name.trim() || 'Untitled flow',
        projectId,
    });

    // Step 2 — install the trigger.
    const triggerOp =
        state.trigger.kind === 'manual'
            ? buildEmptyTrigger(state.trigger.label)
            : buildPieceTrigger({
                label: state.trigger.label,
                pieceName: state.trigger.pieceName,
                pieceVersion: state.trigger.pieceVersion,
                triggerName: state.trigger.triggerName,
                connectionId: state.trigger.connectionId,
                input: state.trigger.input,
            });
    flow = await flowsApi.update(flow.id, {
        type: FlowOperationType.UPDATE_TRIGGER,
        request: triggerOp,
    });

    // Step 3 — chain each wizard step as an ADD_ACTION whose
    // parentStep is the previous step's name.
    let parentStepName = 'trigger';
    const stepNames: string[] = [];
    for (let i = 0; i < state.steps.length; i++) {
        const step = state.steps[i];
        const ctx: CompileContext = { projectId, parentStepName, stepIndex: i };
        const action = compileStep(step, ctx);
        flow = await flowsApi.update(flow.id, {
            type: FlowOperationType.ADD_ACTION,
            request: { parentStep: parentStepName, action },
        });
        // The server uses the action's `name` as the new step name —
        // chain off it for the next iteration.
        parentStepName = action.name;
        stepNames.push(action.name);
    }

    return { flow, stepNames };
}

function compileStep(step: WizardStep, ctx: CompileContext): UpdateActionRequest {
    if (step.kind === 'wait') {
        return compileWaitStep(step.days, step.hours, ctx);
    }
    const verb = getVerb(step.verbId);
    if (!verb) {
        throw new Error(`Unknown wizard verb: ${step.verbId}`);
    }
    return verb.compile(step.config, ctx).action;
}

/**
 * The "wait" step compiles to the Delay piece's `delayed` action — the
 * stock Activepieces way to pause a flow run for a fixed duration.
 * Stored with the smallest unit (seconds) the piece accepts so we
 * keep precision when the user mixes days + hours.
 */
function compileWaitStep(
    days: number,
    hours: number,
    ctx: CompileContext,
): UpdateActionRequest {
    const totalSeconds = (days * 24 * 60 * 60) + (hours * 60 * 60);
    return {
        type: 'PIECE',
        name: `step_${ctx.stepIndex + 1}_wait`,
        displayName: `Wait ${days}d ${hours}h`,
        valid: totalSeconds > 0,
        settings: {
            pieceName: '@activepieces/piece-delay',
            pieceVersion: '~0.0.1',
            actionName: 'delayed',
            input: {
                delayInSeconds: totalSeconds,
            },
            propertySettings: {},
        },
    } as UpdateActionRequest;
}
