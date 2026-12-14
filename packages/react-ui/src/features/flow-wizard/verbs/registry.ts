import { Verb } from '../types';
import { addToListVerb } from './add-to-list-verb';
import { createLeadProfileVerb } from './create-lead-profile-verb';
import { requestReviewVerb } from './request-review-verb';
import { runAnotherFlowVerb } from './run-another-flow-verb';
import { sendCampaignVerb } from './send-campaign-verb';
import { sendEmailVerb } from './send-email-verb';
import { sendSmsVerb } from './send-sms-verb';
import { updateCustomerVerb } from './update-customer-verb';

/**
 * Verb registry. Adding a verb is exactly one line here + one new file
 * in this folder; removing a verb is deleting its file and removing
 * the entry. The wizard only sees verbs through this map — nobody
 * else imports verb modules directly.
 *
 * Order matters: the picker grid renders verbs in the order they
 * appear here, so put high-leverage verbs first.
 */
const VERBS: Verb[] = [
    requestReviewVerb,
    sendEmailVerb,
    sendSmsVerb,
    sendCampaignVerb,
    createLeadProfileVerb,
    addToListVerb,
    updateCustomerVerb,
    runAnotherFlowVerb,
];

const VERBS_BY_ID = new Map(VERBS.map((v) => [v.id, v]));

export function listVerbs(): Verb[] {
    return VERBS;
}

export function getVerb(id: string): Verb | undefined {
    return VERBS_BY_ID.get(id);
}
