import { UpdateActionRequest, UpdateTriggerRequest } from '@activepieces/shared';
import { ComponentType } from 'react';

/**
 * Flow Wizard contract.
 *
 * The wizard is the canonical authoring surface for non-technical
 * operators — it never touches Activepieces flow internals directly.
 * Every screen reads / writes WizardState, and a single compiler
 * function turns that state into the sequence of operations that
 * lands a real saved flow.
 *
 * NL-prefill (later) just emits a Partial<WizardState>; the wizard
 * still reviews each screen before save, so the LLM can never
 * hallucinate piece names or skip required connections — the picker
 * UI gates each value against the real catalog.
 */

export type WizardTriggerKind = 'manual' | 'piece';

export type WizardTrigger =
    | {
        kind: 'manual';
        /** Display name shown in the review screen. */
        label: string;
    }
    | {
        kind: 'piece';
        pieceName: string;
        pieceVersion: string;
        triggerName: string;
        /** Human-readable label for the review screen. */
        label: string;
        /** Connection (id) the operator picked / added inline. Null
         *  means the trigger has PieceAuth.None or the connection
         *  prompt fires later in the flow builder. */
        connectionId: string | null;
        /** Trigger-piece-specific input. Shape comes from the piece
         *  metadata's `props`. */
        input: Record<string, unknown>;
    };

export type WizardWaitStep = {
    kind: 'wait';
    /** Operator-friendly: days + hours. Compiler converts to a real
     *  delay/scheduled action. */
    days: number;
    hours: number;
};

export type WizardVerbStep = {
    kind: 'verb';
    verbId: string;
    config: Record<string, unknown>;
};

export type WizardStep = WizardWaitStep | WizardVerbStep;

export type WizardState = {
    name: string;
    description?: string;
    trigger: WizardTrigger | null;
    steps: WizardStep[];
};

// ─── Verb registry contract ──────────────────────────────────────────

export type FieldSpec =
    | {
        kind: 'text';
        name: string;
        label: string;
        placeholder?: string;
        required?: boolean;
    }
    | {
        kind: 'textarea';
        name: string;
        label: string;
        placeholder?: string;
        required?: boolean;
    }
    | {
        kind: 'channel';
        name: string;
        label: string;
        /** Restrict to a subset of CommunicationChannel values when the
         *  verb only supports certain channels (e.g. review-request
         *  only supports email + sms today). */
        allowed?: string[];
        required?: boolean;
    }
    | {
        kind: 'message-template';
        name: string;
        label: string;
        /** Filter the picker to a single channel (resolves at form-
         *  render time from a sibling field on the verb config). */
        channelFromField?: string;
        required?: boolean;
    }
    | {
        kind: 'customer-source';
        name: string;
        label: string;
        /** Wizard offers two ways to source recipients:
         *    - 'from-trigger': use the trigger payload (e.g. a Stripe
         *      charge gives us a customer id). The compiler wires the
         *      step input to a {{ trigger.* }} reference.
         *    - 'manual': operator picks specific contacts at wizard
         *      time. */
        modes?: Array<'from-trigger' | 'manual'>;
        required?: boolean;
    };

export type CompileContext = {
    projectId: string;
    /** Step-name of the parent (the trigger is `'trigger'`; subsequent
     *  steps use the previous step's name). The compiler chains by
     *  passing the previous step name in as parentStep. */
    parentStepName: string;
    /** Monotonically increasing index — verbs that need stable
     *  step-names across recompiles use this in their generated name. */
    stepIndex: number;
};

export type CompiledStep = {
    /** Step name applied when this step is added to the flow. The
     *  compiler uses this as `parentStep` for the next step. */
    name: string;
    /** The action payload sent to ADD_ACTION. */
    action: UpdateActionRequest;
};

export type Verb = {
    id: string;
    label: string;
    description: string;
    icon: ComponentType<{ className?: string }>;
    category: 'reviews' | 'leads' | 'messaging' | 'admin';
    /** Pieces this verb's compiled action depends on. Surfaces in the
     *  UI as required-connection chips; gates "Save" until each has an
     *  available connection. */
    requiredPieceNames: (config: Record<string, unknown>) => string[];
    /** Form fields shown when the operator picks this verb. */
    configFields: FieldSpec[];
    /** Sensible defaults so the form opens populated. */
    defaultConfig: Record<string, unknown>;
    /** Validation — return null when ready to save, else a user-facing
     *  error message string. */
    validate: (config: Record<string, unknown>) => string | null;
    /** Compile the verb's config into an Activepieces step the wizard
     *  can chain via ADD_ACTION. */
    compile: (config: Record<string, unknown>, ctx: CompileContext) => CompiledStep;
};

// ─── Trigger catalog (manual + piece-derived) ────────────────────────

export type TriggerCatalogEntry = {
    /** Stable id for keying React lists. For manual triggers this is
     *  the literal string 'manual'; for piece triggers it's
     *  `${pieceName}::${triggerName}`. */
    id: string;
    label: string;
    description: string;
    category: 'manual' | 'schedule' | 'piece' | 'webhook';
    /** Which piece (and therefore connection) the trigger requires.
     *  Null for manual / schedule. */
    pieceName: string | null;
    pieceVersion: string | null;
    triggerName: string | null;
    /** Display logo for the picker grid. */
    logoUrl: string | null;
};

// ─── UpdateTriggerRequest helpers ────────────────────────────────────

export function buildEmptyTrigger(label: string): UpdateTriggerRequest {
    return {
        type: 'EMPTY',
        name: 'trigger',
        displayName: label,
        valid: true,
        settings: {},
    } as UpdateTriggerRequest;
}

export function buildPieceTrigger(params: {
    label: string;
    pieceName: string;
    pieceVersion: string;
    triggerName: string;
    connectionId: string | null;
    input: Record<string, unknown>;
}): UpdateTriggerRequest {
    const input: Record<string, unknown> = { ...params.input };
    if (params.connectionId !== null) {
        // Activepieces stores connection refs as a `{{connections.<externalId>}}`
        // string — but the wizard works with ids, so we wrap with the
        // standard Activepieces ref shape that the runtime resolves.
        input['auth'] = `{{connections.${params.connectionId}}}`;
    }
    return {
        type: 'PIECE_TRIGGER',
        name: 'trigger',
        displayName: params.label,
        valid: true,
        settings: {
            pieceName: params.pieceName,
            pieceVersion: params.pieceVersion,
            triggerName: params.triggerName,
            input,
            propertySettings: {},
        },
    } as UpdateTriggerRequest;
}
