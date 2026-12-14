import { t } from 'i18next';
import { ChevronLeft } from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';

import { DashboardPageHeader } from '@/app/components/dashboard-page-header';
import { Button } from '@/components/ui/button';
import { WizardState } from '@/features/flow-wizard/types';
import { authenticationSession } from '@/lib/authentication-session';

import { ScreenActions } from './screen-actions';
import { ScreenReview } from './screen-review';
import { ScreenTrigger } from './screen-trigger';

type Step = 'trigger' | 'actions' | 'review';

const INITIAL_STATE: WizardState = {
    name: '',
    description: undefined,
    trigger: null,
    steps: [],
};

/**
 * Flow Wizard — three-screen guided flow authoring for non-technical
 * operators. The page owns the WizardState and delegates each screen's
 * state to its own component. The compile + save logic lives in
 * `compileWizardToFlow` so this page stays display-only.
 */
export default function FlowWizardPage() {
    const navigate = useNavigate();
    const projectId = authenticationSession.getProjectId() ?? '';
    const [step, setStep] = useState<Step>('trigger');
    const [state, setState] = useState<WizardState>(INITIAL_STATE);

    const triggerProducesCustomer =
        state.trigger?.kind === 'piece';

    return (
        <div className="container mx-auto py-6 space-y-6 max-w-3xl">
            <Button
                variant="ghost"
                size="sm"
                onClick={() => navigate('/flows')}
                className="-ml-2"
            >
                <ChevronLeft className="size-4 mr-1" />
                {t('Back to flows')}
            </Button>

            <DashboardPageHeader
                title={t('New flow — guided')}
                description={t(
                    'Three steps. Pick what kicks the flow off, pick what should happen, review, save. The flow builder is one click away if you want to fine-tune anything.',
                )}
            />

            <Stepper current={step} />

            {step === 'trigger' && (
                <ScreenTrigger
                    value={state.trigger}
                    onChange={(trigger) => setState({ ...state, trigger })}
                    onContinue={() => setStep('actions')}
                />
            )}

            {step === 'actions' && (
                <ScreenActions
                    projectId={projectId}
                    triggerProducesCustomer={triggerProducesCustomer}
                    steps={state.steps}
                    onChange={(steps) => setState({ ...state, steps })}
                    onBack={() => setStep('trigger')}
                    onContinue={() => setStep('review')}
                />
            )}

            {step === 'review' && (
                <ScreenReview
                    projectId={projectId}
                    state={state}
                    onChange={setState}
                    onBack={() => setStep('actions')}
                />
            )}
        </div>
    );
}

function Stepper({ current }: { current: Step }) {
    const items: Array<{ id: Step; label: string }> = [
        { id: 'trigger', label: t('1. When') },
        { id: 'actions', label: t('2. What') },
        { id: 'review', label: t('3. Review') },
    ];
    const idx = items.findIndex((i) => i.id === current);
    return (
        <div className="flex items-center gap-2 text-xs">
            {items.map((item, i) => {
                const active = i === idx;
                const done = i < idx;
                return (
                    <div key={item.id} className="flex items-center gap-2">
                        <div
                            className={`px-2.5 py-1 rounded-full border ${
                                active
                                    ? 'border-primary bg-primary/5 text-primary font-medium'
                                    : done
                                        ? 'border-emerald-500/40 bg-emerald-500/5 text-emerald-700 dark:text-emerald-500'
                                        : 'border-muted text-muted-foreground'
                            }`}
                        >
                            {item.label}
                        </div>
                        {i < items.length - 1 && (
                            <div className="h-px w-4 bg-muted-foreground/30" />
                        )}
                    </div>
                );
            })}
        </div>
    );
}
