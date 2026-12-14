import { useMutation } from '@tanstack/react-query';
import { AlertTriangle, Brain, CheckCircle2 } from 'lucide-react';
import { useState } from 'react';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';

import {
  intelligenceApi,
  type BehaviorProfile,
  type PredictResult,
  type TargetKind,
  type TargetPrediction,
} from '../lib/memory-intelligence-api';

const SUBJECT_KINDS = ['contact', 'user', 'team', 'workspace', 'service', 'patient', 'account'];

const TARGET_KINDS: { value: TargetKind; label: string; needs: 'eventType' | 'attributeKey' }[] = [
  { value: 'event_occurrence', label: 'Will it happen? (event occurrence)', needs: 'eventType' },
  { value: 'event_time', label: 'When? (next occurrence)', needs: 'eventType' },
  { value: 'numeric', label: 'How much? (next value)', needs: 'attributeKey' },
  { value: 'anomaly', label: 'Is it anomalous? (outlier)', needs: 'attributeKey' },
];

function pct(n: number): string {
  return `${(n * 100).toFixed(0)}%`;
}
function num(n: number): string {
  return Number.isFinite(n) ? n.toLocaleString(undefined, { maximumFractionDigits: 2 }) : '—';
}
function day(s: string): string {
  return s ? new Date(s).toLocaleDateString() : '—';
}

function Interval({ label, lower, upper }: { label: string; lower: string; upper: string }) {
  return (
    <div className="text-xs text-muted-foreground">
      {label}: <span className="font-mono">[{lower}, {upper}]</span>
    </div>
  );
}

function TargetResult({ result }: { result: PredictResult }) {
  const tp = result.targetPrediction;
  if (!tp) return null;
  if (tp.abstained) {
    return (
      <div className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm">
        <div className="flex items-center gap-2 font-medium text-amber-800">
          <AlertTriangle className="h-4 w-4" /> Abstained — insufficient signal
        </div>
        <div className="mt-1 text-amber-700">{tp.abstentionReason}</div>
      </div>
    );
  }
  return (
    <div className="rounded-md border bg-muted/30 p-3 space-y-1.5">
      {tp.targetKind === 'event_occurrence' && (
        <>
          <div className="text-lg font-semibold">{pct(tp.probability)} likely</div>
          <Interval label="95% interval" lower={pct(tp.probabilityLower)} upper={pct(tp.probabilityUpper)} />
        </>
      )}
      {tp.targetKind === 'numeric' && (
        <>
          <div className="text-lg font-semibold">Next: {num(tp.value)}</div>
          <Interval label="95% interval" lower={num(tp.valueLower)} upper={num(tp.valueUpper)} />
        </>
      )}
      {tp.targetKind === 'event_time' && (
        <>
          <div className="text-lg font-semibold">
            Expected {day(tp.expectedAt)} <span className="text-sm font-normal text-muted-foreground">(~{Math.round(tp.daysUntil)}d)</span>
          </div>
          <Interval label="95% interval" lower={day(tp.expectedAtLower)} upper={day(tp.expectedAtUpper)} />
        </>
      )}
      {tp.targetKind === 'anomaly' && (
        <>
          <div className="flex items-center gap-2">
            {tp.isAnomaly ? (
              <Badge variant="destructive" className="gap-1"><AlertTriangle className="h-3 w-3" /> Anomaly</Badge>
            ) : (
              <Badge variant="success" className="gap-1"><CheckCircle2 className="h-3 w-3" /> Normal</Badge>
            )}
            <span className="text-sm">latest {num(tp.value)} · score {tp.anomalyScore.toFixed(2)}</span>
          </div>
          <Interval label="normal range" lower={num(tp.valueLower)} upper={num(tp.valueUpper)} />
        </>
      )}
      <div className="pt-1 text-xs text-muted-foreground">{tp.explanation}</div>
      {tp.evidenceMemoryIds.length > 0 && (
        <div className="text-xs text-muted-foreground">{tp.evidenceMemoryIds.length} evidence record(s)</div>
      )}
    </div>
  );
}

function ProfileResult({ profile }: { profile: BehaviorProfile }) {
  return (
    <div className="rounded-md border bg-muted/30 p-3 space-y-1.5">
      <div className="flex items-center gap-2">
        <Brain className="h-4 w-4" />
        <span className="font-medium">Behavior profile</span>
        {profile.rfmSegment && <Badge variant="outline">{profile.rfmSegment}</Badge>}
      </div>
      <div className="text-xs text-muted-foreground">
        R {profile.recencyScore ?? '—'} · F {profile.frequencyScore ?? '—'} · M {profile.monetaryScore ?? '—'}
      </div>
      {profile.risks.length > 0 && (
        <div className="text-xs">
          {profile.risks.map((r, i) => (
            <div key={i} className="text-amber-700">⚠ {r.description}</div>
          ))}
        </div>
      )}
    </div>
  );
}

export function V2PredictPanel({ projectId }: { projectId: string }) {
  const [subjectKind, setSubjectKind] = useState('contact');
  const [externalId, setExternalId] = useState('');
  const [targetKind, setTargetKind] = useState<TargetKind>('event_occurrence');
  const [param, setParam] = useState('');
  const [horizonDays, setHorizonDays] = useState('30');

  const needs = TARGET_KINDS.find((tk) => tk.value === targetKind)!.needs;

  const predict = useMutation({
    mutationFn: () =>
      intelligenceApi.predict(projectId, {
        subject: { kind: subjectKind, externalId },
        horizonDays: Number(horizonDays) || 30,
        target: {
          kind: targetKind,
          ...(needs === 'eventType' ? { eventType: param } : { attributeKey: param }),
          lookbackDays: 365,
        },
      }),
  });
  const profile = useMutation({
    mutationFn: () => intelligenceApi.profile(projectId, { kind: subjectKind, externalId }),
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Brain className="h-5 w-5" /> Predict a target
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <Label>Subject kind</Label>
            <Select value={subjectKind} onValueChange={setSubjectKind}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                {SUBJECT_KINDS.map((k) => <SelectItem key={k} value={k}>{k}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label>Subject id</Label>
            <Input value={externalId} onChange={(e) => setExternalId(e.target.value)} placeholder="e.g. sarah-pizza" />
          </div>
          <div>
            <Label>Target</Label>
            <Select value={targetKind} onValueChange={(v) => setTargetKind(v as TargetKind)}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                {TARGET_KINDS.map((tk) => <SelectItem key={tk.value} value={tk.value}>{tk.label}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label>{needs === 'eventType' ? 'Event type' : 'Attribute key'}</Label>
            <Input value={param} onChange={(e) => setParam(e.target.value)} placeholder={needs === 'eventType' ? 'e.g. purchase' : 'e.g. order_total'} />
          </div>
          {(targetKind === 'event_occurrence' || targetKind === 'event_time') && (
            <div>
              <Label>Horizon (days)</Label>
              <Input type="number" value={horizonDays} onChange={(e) => setHorizonDays(e.target.value)} />
            </div>
          )}
        </div>

        <div className="flex gap-2">
          <Button onClick={() => predict.mutate()} disabled={!externalId || !param || predict.isPending}>
            {predict.isPending ? 'Predicting…' : 'Predict'}
          </Button>
          <Button variant="outline" onClick={() => profile.mutate()} disabled={!externalId || profile.isPending}>
            Behavior profile
          </Button>
        </div>

        {predict.isError && <div className="text-sm text-destructive">Prediction failed.</div>}
        {predict.data && <TargetResult result={predict.data} />}
        {profile.data && <ProfileResult profile={profile.data} />}
      </CardContent>
    </Card>
  );
}
