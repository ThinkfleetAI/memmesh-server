import { CommunicationChannel } from '@activepieces/shared';
import { t } from 'i18next';
import { ArrowLeft, Clock, Trash2 } from 'lucide-react';
import { useMemo } from 'react';

import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select';
import { listVerbs, getVerb } from '@/features/flow-wizard/verbs/registry';
import {
    FieldSpec,
    Verb,
    WizardStep,
    WizardVerbStep,
    WizardWaitStep,
} from '@/features/flow-wizard/types';

type Props = {
    projectId: string;
    /** Whether the trigger emits a customer payload — drives the
     *  recipient-source picker on verbs that ship the customer-source
     *  field. Manual triggers don't, so the picker hides "from-trigger"
     *  in that case. */
    triggerProducesCustomer: boolean;
    steps: WizardStep[];
    onChange: (steps: WizardStep[]) => void;
    onBack: () => void;
    onContinue: () => void;
};

export function ScreenActions({
    projectId,
    triggerProducesCustomer,
    steps,
    onChange,
    onBack,
    onContinue,
}: Props) {
    const verbs = useMemo(() => listVerbs(), []);

    function addVerbStep(verb: Verb) {
        onChange([
            ...steps,
            { kind: 'verb', verbId: verb.id, config: { ...verb.defaultConfig } },
        ]);
    }
    function addWaitStep() {
        const newStep: WizardWaitStep = { kind: 'wait', days: 3, hours: 0 };
        onChange([...steps, newStep]);
    }
    function updateStep(idx: number, patch: WizardStep) {
        onChange(steps.map((s, i) => (i === idx ? patch : s)));
    }
    function removeStep(idx: number) {
        onChange(steps.filter((_, i) => i !== idx));
    }

    const allValid = steps.every((s) => {
        if (s.kind === 'wait') return (s.days + s.hours) > 0;
        const verb = getVerb(s.verbId);
        return verb ? verb.validate(s.config) === null : false;
    });

    return (
        <div className="space-y-4">
            <div>
                <h2 className="text-lg font-semibold">{t('What should happen?')}</h2>
                <p className="text-sm text-muted-foreground">
                    {t('Pick one or more actions. Add a wait between them if you want a delay.')}
                </p>
            </div>

            {steps.length === 0 && (
                <div className="rounded-md border border-dashed p-6 text-center text-sm text-muted-foreground">
                    {t('No actions yet. Pick one below to get started.')}
                </div>
            )}

            {steps.map((step, idx) => (
                <Card key={idx}>
                    <CardContent className="py-3 px-3 space-y-3">
                        <div className="flex items-center justify-between">
                            <div className="text-xs uppercase tracking-wide text-muted-foreground">
                                {t('Step {n}', { n: idx + 1 })}
                            </div>
                            <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => removeStep(idx)}
                            >
                                <Trash2 className="size-3.5" />
                            </Button>
                        </div>
                        {step.kind === 'wait' ? (
                            <WaitStepEditor
                                step={step}
                                onChange={(patch) => updateStep(idx, patch)}
                            />
                        ) : (
                            <VerbStepEditor
                                projectId={projectId}
                                triggerProducesCustomer={triggerProducesCustomer}
                                step={step}
                                onChange={(patch) => updateStep(idx, patch)}
                            />
                        )}
                    </CardContent>
                </Card>
            ))}

            <div className="space-y-2">
                <Label className="text-xs uppercase tracking-wide text-muted-foreground">
                    {t('Add a step')}
                </Label>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
                    {verbs.map((verb) => {
                        const Icon = verb.icon;
                        return (
                            <Card
                                key={verb.id}
                                onClick={() => addVerbStep(verb)}
                                className="cursor-pointer hover:bg-muted/40 transition-colors"
                            >
                                <CardContent className="py-3 px-3 flex items-start gap-3">
                                    <div className="size-7 rounded bg-primary/10 flex items-center justify-center shrink-0">
                                        <Icon className="size-3.5 text-primary" />
                                    </div>
                                    <div className="min-w-0">
                                        <div className="text-sm font-medium">{verb.label}</div>
                                        <div className="text-xs text-muted-foreground line-clamp-2">
                                            {verb.description}
                                        </div>
                                    </div>
                                </CardContent>
                            </Card>
                        );
                    })}
                    <Card
                        onClick={addWaitStep}
                        className="cursor-pointer hover:bg-muted/40 transition-colors"
                    >
                        <CardContent className="py-3 px-3 flex items-start gap-3">
                            <div className="size-7 rounded bg-muted flex items-center justify-center shrink-0">
                                <Clock className="size-3.5" />
                            </div>
                            <div className="min-w-0">
                                <div className="text-sm font-medium">{t('Wait')}</div>
                                <div className="text-xs text-muted-foreground">
                                    {t('Pause for a number of days/hours before the next step.')}
                                </div>
                            </div>
                        </CardContent>
                    </Card>
                </div>
            </div>

            <div className="flex justify-between pt-2">
                <Button variant="outline" onClick={onBack}>
                    <ArrowLeft className="size-3.5 mr-1.5" />
                    {t('Back')}
                </Button>
                <Button disabled={steps.length === 0 || !allValid} onClick={onContinue}>
                    {t('Continue')}
                </Button>
            </div>
        </div>
    );
}

function WaitStepEditor({
    step,
    onChange,
}: {
    step: WizardWaitStep;
    onChange: (patch: WizardWaitStep) => void;
}) {
    return (
        <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1">
                <Label className="text-xs">{t('Days')}</Label>
                <Input
                    type="number"
                    min={0}
                    max={365}
                    value={step.days}
                    onChange={(e) =>
                        onChange({ ...step, days: parseInt(e.target.value, 10) || 0 })
                    }
                />
            </div>
            <div className="space-y-1">
                <Label className="text-xs">{t('Hours')}</Label>
                <Input
                    type="number"
                    min={0}
                    max={23}
                    value={step.hours}
                    onChange={(e) =>
                        onChange({ ...step, hours: parseInt(e.target.value, 10) || 0 })
                    }
                />
            </div>
        </div>
    );
}

function VerbStepEditor({
    projectId,
    triggerProducesCustomer,
    step,
    onChange,
}: {
    projectId: string;
    triggerProducesCustomer: boolean;
    step: WizardVerbStep;
    onChange: (patch: WizardVerbStep) => void;
}) {
    const verb = getVerb(step.verbId);
    if (!verb) {
        return <div className="text-xs text-destructive">Unknown verb: {step.verbId}</div>;
    }
    const Icon = verb.icon;
    function setField(name: string, value: unknown) {
        onChange({ ...step, config: { ...step.config, [name]: value } });
    }
    return (
        <div className="space-y-3">
            <div className="flex items-center gap-2">
                <Icon className="size-4 text-primary" />
                <span className="text-sm font-medium">{verb.label}</span>
            </div>
            {verb.configFields.map((field) => (
                <FieldRenderer
                    key={field.name}
                    field={field}
                    config={step.config}
                    projectId={projectId}
                    triggerProducesCustomer={triggerProducesCustomer}
                    onChange={(value) => setField(field.name, value)}
                />
            ))}
            {verb.validate(step.config) !== null && (
                <p className="text-xs text-amber-600">{verb.validate(step.config)}</p>
            )}
        </div>
    );
}

function FieldRenderer({
    field,
    config,
    projectId,
    triggerProducesCustomer,
    onChange,
}: {
    field: FieldSpec;
    config: Record<string, unknown>;
    projectId: string;
    triggerProducesCustomer: boolean;
    onChange: (value: unknown) => void;
}) {
    if (field.kind === 'channel') {
        const allowed = field.allowed ?? Object.values(CommunicationChannel);
        return (
            <div className="space-y-1">
                <Label className="text-xs">{field.label}</Label>
                <Select
                    value={(config[field.name] as string) ?? ''}
                    onValueChange={(v) => onChange(v)}
                >
                    <SelectTrigger>
                        <SelectValue placeholder={t('Pick a channel') ?? ''} />
                    </SelectTrigger>
                    <SelectContent>
                        {allowed.map((c) => (
                            <SelectItem key={c} value={c}>
                                {c}
                            </SelectItem>
                        ))}
                    </SelectContent>
                </Select>
            </div>
        );
    }
    if (field.kind === 'message-template') {
        return (
            <MessageTemplateField
                projectId={projectId}
                channelFromField={field.channelFromField}
                config={config}
                value={(config[field.name] as string | null | undefined) ?? null}
                label={field.label}
                onChange={onChange}
            />
        );
    }
    if (field.kind === 'customer-source') {
        const value =
            (config[field.name] as { mode: string; customerId?: string | null } | undefined) ?? {
                mode: triggerProducesCustomer ? 'from-trigger' : 'manual',
            };
        const allowedModes = field.modes ?? ['from-trigger', 'manual'];
        const showFromTrigger = allowedModes.includes('from-trigger') && triggerProducesCustomer;
        return (
            <div className="space-y-1">
                <Label className="text-xs">{field.label}</Label>
                <div className="grid grid-cols-2 gap-2">
                    {showFromTrigger && (
                        <Card
                            onClick={() => onChange({ mode: 'from-trigger', customerId: null })}
                            className={`cursor-pointer ${
                                value.mode === 'from-trigger' ? 'border-primary bg-primary/5' : ''
                            }`}
                        >
                            <CardContent className="py-2 px-3 text-xs">
                                <div className="font-medium">{t('From the trigger')}</div>
                                <div className="text-muted-foreground">
                                    {t('Use the customer the trigger ran for.')}
                                </div>
                            </CardContent>
                        </Card>
                    )}
                    {allowedModes.includes('manual') && (
                        <Card
                            onClick={() => onChange({ mode: 'manual', customerId: value.customerId ?? null })}
                            className={`cursor-pointer ${
                                value.mode === 'manual' ? 'border-primary bg-primary/5' : ''
                            }`}
                        >
                            <CardContent className="py-2 px-3 text-xs">
                                <div className="font-medium">{t('Pick a specific contact')}</div>
                                <div className="text-muted-foreground">
                                    {t('Run for one customer you choose now.')}
                                </div>
                            </CardContent>
                        </Card>
                    )}
                </div>
                {value.mode === 'manual' && (
                    <div className="mt-2">
                        {/* CustomerMultiPicker (campaigns feature) is not present in
                         *  the memory product build — fall back to a raw ID input. */}
                        <Input
                            value={value.customerId ?? ''}
                            onChange={(e) =>
                                onChange({ mode: 'manual', customerId: e.target.value || null })
                            }
                            placeholder={t('Customer ID') ?? ''}
                        />
                    </div>
                )}
            </div>
        );
    }
    if (field.kind === 'text' || field.kind === 'textarea') {
        return (
            <div className="space-y-1">
                <Label className="text-xs">{field.label}</Label>
                <Input
                    placeholder={field.placeholder}
                    value={(config[field.name] as string) ?? ''}
                    onChange={(e) => onChange(e.target.value)}
                />
            </div>
        );
    }
    return null;
}

function MessageTemplateField({
    projectId,
    channelFromField,
    config,
    value,
    label,
    onChange,
}: {
    projectId: string;
    channelFromField?: string;
    config: Record<string, unknown>;
    value: string | null;
    label: string;
    onChange: (v: string | null) => void;
}) {
    const channel = channelFromField ? (config[channelFromField] as string | undefined) : undefined;
    // The message-templates feature is stripped from the memory product build,
    // so there is no template source here — the picker renders empty.
    const templates: Array<{ id: string; name: string; channel?: string }> = [];
    const channelTemplates = useMemo(
        () =>
            templates.filter((tpl) =>
                channel ? (tpl.channel as unknown as string) === channel : true,
            ),
        [templates, channel],
    );
    return (
        <div className="space-y-1">
            <Label className="text-xs">{label}</Label>
            <Select value={value ?? ''} onValueChange={(v) => onChange(v || null)}>
                <SelectTrigger>
                    <SelectValue placeholder={t('Pick a Message Template (optional)') ?? ''} />
                </SelectTrigger>
                <SelectContent>
                    {channelTemplates.length === 0 && (
                        <div className="px-2 py-1.5 text-xs text-muted-foreground">
                            {t('No templates yet for this channel.')}
                        </div>
                    )}
                    {channelTemplates.map((tpl) => (
                        <SelectItem key={tpl.id} value={tpl.id}>
                            {tpl.name}
                        </SelectItem>
                    ))}
                </SelectContent>
            </Select>
        </div>
    );
}
