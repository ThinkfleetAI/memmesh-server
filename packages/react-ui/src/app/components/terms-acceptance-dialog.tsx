import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';

import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { ScrollArea } from '@/components/ui/scroll-area';
import { userApi } from '@/lib/user-api';
import { userHooks } from '@/hooks/user-hooks';

export const TermsAcceptanceDialog = () => {
  const [accepted, setAccepted] = useState(false);
  const queryClient = useQueryClient();

  const { mutate: acceptTerms, isPending } = useMutation({
    mutationFn: () => userApi.acceptTerms(),
    onSuccess: () => {
      userHooks.invalidateCurrentUser(queryClient);
    },
  });

  return (
    <Dialog open={true}>
      <DialogContent
        className="sm:max-w-[600px]"
        onPointerDownOutside={(e) => e.preventDefault()}
        onEscapeKeyDown={(e) => e.preventDefault()}
        withCloseButton={false}
      >
        <DialogHeader>
          <DialogTitle>Terms of Service & Privacy Policy</DialogTitle>
          <DialogDescription>
            Please review and accept our terms to continue using ThinkFleet.
          </DialogDescription>
        </DialogHeader>

        <ScrollArea className="h-[400px] rounded-md border p-4">
          <div className="space-y-4 text-sm text-muted-foreground">
            <h3 className="text-base font-semibold text-foreground">
              Terms of Service
            </h3>
            <p>Last updated: March 13, 2026</p>

            <h4 className="font-semibold text-foreground">
              1. Acceptance of Terms
            </h4>
            <p>
              By accessing or using ThinkFleet (&quot;the Service&quot;),
              provided by ThinkFleet AI (&quot;we&quot;, &quot;us&quot;, or
              &quot;our&quot;), you agree to be bound by these Terms of Service.
              If you do not agree, you may not use the Service.
            </p>

            <h4 className="font-semibold text-foreground">
              2. Description of Service
            </h4>
            <p>
              ThinkFleet is an AI operating system that enables users to
              orchestrate agent teams, automate workflows, index knowledge, and
              enforce guardrails. The Service includes AI-powered agents,
              workflow automation, integrations with third-party services, and
              related tools.
            </p>

            <h4 className="font-semibold text-foreground">3. User Accounts</h4>
            <p>
              You are responsible for maintaining the confidentiality of your
              account credentials and for all activities that occur under your
              account. You must provide accurate and complete information when
              creating an account and keep it up to date.
            </p>

            <h4 className="font-semibold text-foreground">
              4. Acceptable Use
            </h4>
            <p>You agree not to:</p>
            <ul className="list-disc pl-6 space-y-1">
              <li>
                Use the Service for any unlawful purpose or in violation of any
                applicable laws
              </li>
              <li>
                Attempt to gain unauthorized access to the Service or its
                related systems
              </li>
              <li>
                Interfere with or disrupt the integrity or performance of the
                Service
              </li>
              <li>
                Use the Service to transmit malicious code, spam, or harmful
                content
              </li>
              <li>
                Reverse engineer, decompile, or disassemble any part of the
                Service
              </li>
              <li>
                Use AI agents to engage in deceptive, fraudulent, or harmful
                activities
              </li>
            </ul>

            <h4 className="font-semibold text-foreground">
              5. AI-Generated Content
            </h4>
            <p>
              The Service utilizes artificial intelligence to generate content,
              execute tasks, and provide recommendations. AI-generated outputs
              may not always be accurate, complete, or appropriate. You are
              solely responsible for reviewing, validating, and using any
              AI-generated content. We make no warranties regarding the
              accuracy, reliability, or fitness of AI outputs for any particular
              purpose.
            </p>

            <h4 className="font-semibold text-foreground">
              6. Third-Party Integrations
            </h4>
            <p>
              The Service may integrate with third-party services (e.g., email
              providers, CRM systems, APIs). Your use of such integrations is
              subject to the respective third-party terms and policies. We are
              not responsible for the availability, accuracy, or actions of
              third-party services.
            </p>

            <h4 className="font-semibold text-foreground">
              7. Intellectual Property
            </h4>
            <p>
              You retain ownership of content you create using the Service. We
              retain all rights to the Service itself, including its software,
              algorithms, designs, and documentation. You grant us a limited
              license to process your content solely to provide the Service.
            </p>

            <h4 className="font-semibold text-foreground">
              8. Data & Privacy
            </h4>
            <p>
              We collect and process personal data as described in our Privacy
              Policy below. By using the Service, you consent to such
              processing. We implement reasonable security measures to protect
              your data but cannot guarantee absolute security.
            </p>

            <h4 className="font-semibold text-foreground">
              9. Limitation of Liability
            </h4>
            <p>
              TO THE MAXIMUM EXTENT PERMITTED BY LAW, THINKFLEET AI SHALL NOT
              BE LIABLE FOR ANY INDIRECT, INCIDENTAL, SPECIAL, CONSEQUENTIAL, OR
              PUNITIVE DAMAGES, OR ANY LOSS OF PROFITS OR REVENUES, WHETHER
              INCURRED DIRECTLY OR INDIRECTLY, OR ANY LOSS OF DATA, USE,
              GOODWILL, OR OTHER INTANGIBLE LOSSES, RESULTING FROM YOUR USE OF
              THE SERVICE. OUR TOTAL LIABILITY SHALL NOT EXCEED THE AMOUNT PAID
              BY YOU IN THE TWELVE (12) MONTHS PRECEDING THE CLAIM.
            </p>

            <h4 className="font-semibold text-foreground">
              10. Indemnification
            </h4>
            <p>
              You agree to indemnify and hold harmless ThinkFleet AI, its
              officers, directors, employees, and agents from any claims,
              damages, losses, or expenses arising out of your use of the
              Service, violation of these Terms, or infringement of any
              third-party rights.
            </p>

            <h4 className="font-semibold text-foreground">11. Termination</h4>
            <p>
              We may suspend or terminate your access to the Service at any time
              for violation of these Terms or for any other reason with
              reasonable notice. Upon termination, your right to use the Service
              ceases immediately. You may export your data prior to termination.
            </p>

            <h4 className="font-semibold text-foreground">
              12. Changes to Terms
            </h4>
            <p>
              We may update these Terms from time to time. We will notify you of
              material changes via email or through the Service. Continued use
              of the Service after such changes constitutes acceptance of the
              updated Terms.
            </p>

            <div className="border-t pt-4 mt-6">
              <h3 className="text-base font-semibold text-foreground">
                Privacy Policy
              </h3>

              <h4 className="font-semibold text-foreground mt-4">
                Information We Collect
              </h4>
              <ul className="list-disc pl-6 space-y-1">
                <li>
                  Account information (name, email, profile picture)
                </li>
                <li>
                  Usage data (features used, actions taken, performance metrics)
                </li>
                <li>
                  Content you create, upload, or process through the Service
                </li>
                <li>
                  Third-party credentials you connect (stored encrypted)
                </li>
                <li>
                  Device and browser information, IP addresses, and cookies
                </li>
              </ul>

              <h4 className="font-semibold text-foreground mt-4">
                How We Use Your Information
              </h4>
              <ul className="list-disc pl-6 space-y-1">
                <li>To provide and improve the Service</li>
                <li>To process AI agent tasks and workflow executions</li>
                <li>
                  To communicate with you about your account and the Service
                </li>
                <li>To ensure security and prevent fraud</li>
                <li>To comply with legal obligations</li>
              </ul>

              <h4 className="font-semibold text-foreground mt-4">
                Data Retention
              </h4>
              <p>
                We retain your data for as long as your account is active or as
                needed to provide the Service. You may request deletion of your
                data by contacting support@thinkfleet.ai.
              </p>

              <h4 className="font-semibold text-foreground mt-4">
                Data Security
              </h4>
              <p>
                We use industry-standard encryption, access controls, and
                security practices to protect your data. Third-party credentials
                are stored using AES-256 encryption. However, no method of
                transmission or storage is 100% secure.
              </p>

              <h4 className="font-semibold text-foreground mt-4">
                Your Rights
              </h4>
              <p>
                Depending on your jurisdiction, you may have the right to
                access, correct, delete, or port your personal data. Contact us
                at support@thinkfleet.ai to exercise these rights.
              </p>
            </div>

            <div className="border-t pt-4 mt-6">
              <h3 className="text-base font-semibold text-foreground">
                Disclaimer
              </h3>
              <p>
                THE SERVICE IS PROVIDED &quot;AS IS&quot; AND &quot;AS
                AVAILABLE&quot; WITHOUT WARRANTIES OF ANY KIND, EITHER EXPRESS
                OR IMPLIED, INCLUDING BUT NOT LIMITED TO IMPLIED WARRANTIES OF
                MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE, AND
                NON-INFRINGEMENT. THINKFLEET AI DOES NOT WARRANT THAT THE
                SERVICE WILL BE UNINTERRUPTED, ERROR-FREE, OR SECURE.
              </p>
            </div>

            <p className="text-xs mt-4">
              For questions about these terms, contact us at
              support@thinkfleet.ai.
            </p>
          </div>
        </ScrollArea>

        <div className="flex items-center space-x-2 pt-2">
          <Checkbox
            id="accept-terms"
            checked={accepted}
            onCheckedChange={(checked) => setAccepted(checked === true)}
          />
          <label
            htmlFor="accept-terms"
            className="text-sm font-medium leading-none cursor-pointer select-none"
          >
            I have read and agree to the Terms of Service and Privacy Policy
          </label>
        </div>

        <DialogFooter>
          <Button
            onClick={() => acceptTerms()}
            disabled={!accepted || isPending}
          >
            {isPending ? 'Accepting...' : 'Accept & Continue'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
