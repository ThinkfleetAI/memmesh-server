import { DefineTargetRequest, TargetKind } from './prediction-targets-api';

/**
 * Compose the engine's derived-target DSL from a question a person would ask.
 *
 * ## Why templates rather than a free-form editor
 *
 * The DSL (`Occurred`, `Absent`, `Aggregate`, `Then`, `All`, `Any`) is genuinely
 * expressive, and exposing it directly would mean asking a business user to
 * hand-write `{"op":"then","first":{"op":"absent",…}}`. Worse, the registry
 * constrains which `kind` each shape is legal for, and the constraint is not
 * guessable:
 *
 *   - a definition that evaluates to a NUMBER (a bare aggregate) is only legal
 *     for kind `numeric` or `anomaly`
 *   - a definition that evaluates to TRUE/FALSE (everything else, including an
 *     aggregate WITH a comparison) is only legal for `event_occurrence` or
 *     `event_time`
 *
 * Pick the wrong pairing and the server rejects it — or worse, an earlier
 * version accepted it and the target silently never resolved. So the template
 * owns the kind. The user picks a question; the kind is a consequence, not a
 * separate decision they can get wrong.
 *
 * ## Wire shape
 *
 * `Definition` is an internally-tagged serde enum (`#[serde(tag = "op",
 * rename_all = "snake_case")]`), and the HTTP surface takes it as a JSON
 * STRING, not an object. Both facts are load-bearing and neither is visible
 * from the TypeScript side, so they are verified against the engine rather
 * than assumed — see the round-trip fixtures in the test file.
 */

/** The shapes of question this builder can express. */
export type TemplateId =
  | 'went_quiet'
  | 'will_happen'
  | 'came_back'
  | 'total_crosses'
  | 'how_much'
  | 'unusual';

export type TemplateField = {
  key: keyof TemplateValues;
  label: string;
  placeholder: string;
  kind: 'text' | 'number';
};

export type TemplateValues = {
  /** Activity name, matched EXACTLY against metadata.eventType or category. */
  event: string;
  /** Typed-observation attribute key. */
  attribute: string;
  windowDays: number;
  withinDays: number;
  threshold: number;
};

export const EMPTY_VALUES: TemplateValues = {
  event: '',
  attribute: '',
  windowDays: 90,
  withinDays: 30,
  threshold: 0,
};

export type Template = {
  id: TemplateId;
  /** What the user is asking, in their words. */
  title: string;
  /** The sentence, with {placeholders} filled by the fields. */
  sentence: string;
  help: string;
  /** Fixed by the template — see the module note on why this isn't a choice. */
  kind: TargetKind;
  fields: TemplateField[];
};

const eventField: TemplateField = {
  key: 'event',
  label: 'Activity name',
  placeholder: 'payment',
  kind: 'text',
};

const attributeField: TemplateField = {
  key: 'attribute',
  label: 'Measurement name',
  placeholder: 'invoice_amount',
  kind: 'text',
};

const windowField = (label: string): TemplateField => ({
  key: 'windowDays',
  label,
  placeholder: '90',
  kind: 'number',
});

export const TEMPLATES: Template[] = [
  {
    id: 'went_quiet',
    title: 'Has someone gone quiet?',
    sentence: 'No {event} for {windowDays} days',
    help: 'The churn shape. Predicts whether a subject will fall silent — the most common question, and one that cannot be expressed as a literal event because nobody emits a "churn" record.',
    kind: 'event_occurrence',
    fields: [eventField, windowField('Days of silence')],
  },
  {
    id: 'will_happen',
    title: 'Will something happen?',
    sentence: 'A {event} occurs within {windowDays} days',
    help: 'Straight propensity. Predicts whether the activity happens at all in the window.',
    kind: 'event_occurrence',
    fields: [eventField, windowField('Within days')],
  },
  {
    id: 'came_back',
    title: 'Will someone come back?',
    sentence:
      'A {event} happens within {withinDays} days, after {windowDays} days of silence',
    help: 'Reactivation. A sequence: the subject goes quiet, then returns.',
    kind: 'event_occurrence',
    fields: [
      eventField,
      windowField('Days of silence first'),
      {
        key: 'withinDays',
        label: 'Then returns within (days)',
        placeholder: '30',
        kind: 'number',
      },
    ],
  },
  {
    id: 'total_crosses',
    title: 'Does a total cross a line?',
    sentence: 'Total {attribute} over {windowDays} days is above {threshold}',
    help: 'A threshold on an accumulated measurement — high-value, over-limit, spend spike.',
    kind: 'event_occurrence',
    fields: [
      attributeField,
      windowField('Over the last (days)'),
      {
        key: 'threshold',
        label: 'Above',
        placeholder: '500',
        kind: 'number',
      },
    ],
  },
  {
    id: 'how_much',
    title: 'How much will it be?',
    sentence: 'The total {attribute} over {windowDays} days',
    help: 'A number rather than a yes/no. Returns a value with a calibrated interval.',
    kind: 'numeric',
    fields: [attributeField, windowField('Over the last (days)')],
  },
  {
    id: 'unusual',
    title: 'Is this unusual?',
    sentence: 'The latest {attribute} is unlike this subject’s own history',
    help: 'Unsupervised — needs no labels. Flags a value that departs from the subject’s baseline.',
    kind: 'anomaly',
    fields: [attributeField],
  },
];

export function templateById(id: TemplateId): Template {
  const found = TEMPLATES.find((template) => template.id === id);
  if (!found) throw new Error(`unknown template ${id}`);
  return found;
}

/** Render the template sentence with the current values, for live preview. */
export function renderSentence(
  template: Template,
  values: TemplateValues,
): string {
  return template.sentence.replace(/\{(\w+)\}/g, (_match, key: string) => {
    const value = values[key as keyof TemplateValues];
    return value === '' || value == null ? `[${key}]` : String(value);
  });
}

/**
 * Which fields the template needs, and whether they are all filled.
 *
 * A target is rejected server-side if it is incomplete, but a rejection after
 * submit is a worse experience than a disabled button, and an incomplete
 * DEFINITION is the dangerous case: a definition referencing an empty event
 * name would register successfully and then match nothing forever.
 */
export function missingFields(
  template: Template,
  values: TemplateValues,
): TemplateField[] {
  return template.fields.filter((field) => {
    const value = values[field.key];
    if (field.kind === 'number') return !Number.isFinite(Number(value));
    return String(value ?? '').trim() === '';
  });
}

/** The serialized `Definition`, matching the engine's internally-tagged enum. */
export function buildDefinition(
  template: Template,
  values: TemplateValues,
): Record<string, unknown> | undefined {
  const event = values.event.trim();
  const attribute = values.attribute.trim();
  const windowDays = Number(values.windowDays);
  const withinDays = Number(values.withinDays);
  const threshold = Number(values.threshold);

  switch (template.id) {
    case 'went_quiet':
      return { op: 'absent', event, window_days: windowDays };
    case 'will_happen':
      return { op: 'occurred', event, window_days: windowDays };
    case 'came_back':
      return {
        op: 'then',
        first: { op: 'absent', event, window_days: windowDays },
        // The return is the event happening at all; a 1-day window is the
        // smallest expression of "it just happened".
        second: { op: 'occurred', event, window_days: 1 },
        within_days: withinDays,
      };
    case 'total_crosses':
      return {
        op: 'aggregate',
        attribute,
        agg: 'sum',
        window_days: windowDays,
        cmp: 'gt',
        value: threshold,
      };
    case 'how_much':
      // No `cmp`/`value` — a BARE aggregate is numeric-valued, which is what
      // routes this to the numeric estimator rather than the occurrence one.
      return {
        op: 'aggregate',
        attribute,
        agg: 'sum',
        window_days: windowDays,
      };
    case 'unusual':
      // Anomaly is unsupervised and reads the attribute directly; there is no
      // predicate to express, and sending one would be rejected as a
      // truth-valued definition on a numeric kind.
      return undefined;
    default:
      return undefined;
  }
}

/**
 * Assemble the full define-target request.
 *
 * `horizonDays` is carried from the template window so the prediction horizon
 * matches the question actually asked. Getting these out of step is subtle and
 * expensive: the conformal layer calibrates per horizon, so a target asking
 * about 90 days while predicting over 30 accumulates residuals for a question
 * nobody posed.
 */
export function buildTargetRequest(args: {
  name: string;
  description?: string;
  template: Template;
  values: TemplateValues;
  brainId?: string;
  maxIntervalWidth?: number;
}): DefineTargetRequest {
  const { name, description, template, values, brainId, maxIntervalWidth } =
    args;
  const definition = buildDefinition(template, values);
  const windowDays = Number(values.windowDays);

  return {
    name: name.trim(),
    kind: template.kind,
    ...(definition ? { definition: JSON.stringify(definition) } : {}),
    // anomaly/numeric read a typed attribute directly and the registry
    // requires it; the event kinds carry the activity name instead.
    ...(template.kind === 'anomaly' || template.kind === 'numeric'
      ? { attributeKey: values.attribute.trim() }
      : {}),
    ...(template.id === 'went_quiet' ||
    template.id === 'will_happen' ||
    template.id === 'came_back'
      ? { eventType: values.event.trim() }
      : {}),
    ...(Number.isFinite(windowDays) && windowDays > 0
      ? { horizonDays: Math.min(windowDays, 365) }
      : {}),
    ...(description?.trim() ? { description: description.trim() } : {}),
    ...(brainId ? { brainId } : {}),
    ...(maxIntervalWidth != null && maxIntervalWidth > 0
      ? { maxIntervalWidth }
      : {}),
    enabled: true,
  };
}
