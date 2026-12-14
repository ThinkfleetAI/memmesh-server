import { useMutation } from '@tanstack/react-query';
import { t } from 'i18next';
import { ArrowLeft, Loader2, Save } from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { compileWizardToFlow } from '@/features/flow-wizard/lib/compile-to-flow';
import { getVerb } from '@/features/flow-wizard/verbs/registry';
import { WizardState, WizardStep } from '@/features/flow-wizard/types';

type Props = {
    projectId: string;
    state: WizardState;
    onChange: (state: WizardState) => void;
    onBack: () => void;
};

/**
 * Screen C — Review + save.
 *
 * Plain-English summary of what the flow will do, plus the save
 * button that drives the compiler. On success we navigate the
 * operator straight into the existing flow builder so they can run
 * the flow, edit it, or hand off to a teammate.
 */
export function ScreenReview({ projectId, state, onChange, onBack }: Props) {
    const navigate = useNavigate();
    const [showJson, setShowJson] = useState(false);

    const saveMut = useMutation({
        mutationFn: () => compileWizardToFlow({ projectId, state }),
        onSuccess: ({ flow }) => {
            toast.success(t('Flow saved — opening in builder'));
            navigate(`/flows/${flow.id}`);
        },
        onError: (err: Error) => {
            toast.error(err.message);
        },
    });

    return (
        <div className="space-y-4">
            <div>
                <h2 className="text-lg font-semibold">{t('Review and save')}</h2>
                <p className="text-sm text-muted-foreground">
                    {t(
                        'Quick summary of what this flow will do. After save, you can run it, edit it, or share it from the flow builder.',
                    )}
                </p>
            </div>

            <div className="space-y-1">
                <Label className="text-xs">{t('Flow name')}</Label>
                <Input
                    value={state.name}
                    onChange={(e) => onChange({ ...state, name: e.target.value })}
                    placeholder={t('e.g. Request review after Stripe charge') ?? ''}
                />
            </div>

            <Card>
                <CardContent className="py-3 px-3 text-sm space-y-2">
                    <div>
                        <span className="font-medium">{t('When:')}</span>{' '}
                        {state.trigger?.label ?? t('(no trigger picked)')}
                    </div>
                    {state.steps.map((step, idx) => (
                        <div key={idx}>
                            <span className="font-medium">{t('Then:')}</span>{' '}
                            <StepSummary step={step} />
                        </div>
                    ))}
                </CardContent>
            </Card>

            <div>
                <button
                    type="button"
                    className="text-xs text-muted-foreground hover:underline"
                    onClick={() => setShowJson((s) => !s)}
                >
                    {showJson ? t('Hide raw flow state') : t('Show raw flow state (advanced)')}
                </button>
                {showJson && (
                    <pre className="mt-2 max-h-64 overflow-auto rounded-md border bg-muted/40 p-2 text-[10px]">
                        {JSON.stringify(state, null, 2)}
                    </pre>
                )}
            </div>

            <div className="flex justify-between pt-2">
                <Button variant="outline" onClick={onBack} disabled={saveMut.isPending}>
                    <ArrowLeft className="size-3.5 mr-1.5" />
                    {t('Back')}
                </Button>
                <Button
                    disabled={!state.name.trim() || saveMut.isPending}
                    onClick={() => saveMut.mutate()}
                >
                    {saveMut.isPending ? (
                        <Loader2 className="size-3.5 mr-1.5 animate-spin" />
                    ) : (
                        <Save className="size-3.5 mr-1.5" />
                    )}
                    {t('Save & open in flow builder')}
                </Button>
            </div>
        </div>
    );
}

function StepSummary({ step }: { step: WizardStep }) {
    if (step.kind === 'wait') {
        const parts: string[] = [];
        if (step.days > 0) parts.push(`${step.days} ${step.days === 1 ? 'day' : 'days'}`);
        if (step.hours > 0) parts.push(`${step.hours} ${step.hours === 1 ? 'hour' : 'hours'}`);
        return <>{t('wait {duration}', { duration: parts.join(' ') || '—' })}</>;
    }
    const verb = getVerb(step.verbId);
    return <>{verb?.label ?? step.verbId}</>;
}
