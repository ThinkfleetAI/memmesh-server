/**
 * Privacy policy for the the platform Lead Capture Chrome extension.
 *
 * Required by the Chrome Web Store before publishing — the listing's
 * "Privacy Policy URL" field must point at a stable public URL. This
 * page is published under /privacy/extension on every the platform install.
 *
 * The text is intentionally direct + plain-language. Web Store reviewers
 * appreciate clarity; lawyers can iterate later.
 */
export function ExtensionPrivacyPage() {
  return (
    <div className="min-h-screen bg-muted/30">
      <article className="max-w-2xl mx-auto px-6 py-10 prose prose-sm">
        <h1>the platform Lead Capture — Privacy Policy</h1>
        <p className="text-muted-foreground">Last updated: 2026-05-01</p>

        <h2>What this extension does</h2>
        <p>
          The the platform Lead Capture extension lets you capture business contact
          and company information from web pages you visit and send it to your
          the platform account for follow-up. You install it from the Chrome Web
          Store, link it to a project in your the platform account, and click a
          button to capture a page.
        </p>

        <h2>What we collect</h2>
        <ul>
          <li>
            <strong>Page content you choose to capture.</strong> When you click
            the capture button (or, if you turn on auto-capture, when you visit
            a page on your allowlisted domains), the extension extracts the
            structure and text of the active tab and sends it to your the platform
            project. We do not capture pages you do not opt to capture.
          </li>
          <li>
            <strong>The URL of the captured page</strong>, used as the source
            attribution in your CRM.
          </li>
          <li>
            <strong>Your device label + browser user-agent</strong> at link
            time, so you can identify the install in the platform Settings →
            Linked Extensions and revoke it if needed.
          </li>
          <li>
            <strong>The long-lived extension token</strong> that authenticates
            calls to your the platform project. Stored in <code>chrome.storage.local</code>.
          </li>
        </ul>

        <h2>What we do not collect</h2>
        <ul>
          <li>Browsing history of pages you do not capture.</li>
          <li>Form values, passwords, or anything you type on a page.</li>
          <li>Cookies, session tokens, or authentication state from any site
            you visit.</li>
          <li>Personal information beyond what appears in the captured page.</li>
        </ul>

        <h2>Where the data goes</h2>
        <p>
          Captured page content + extracted contact/company data is sent
          directly to the the platform project you linked the extension to.
          the platform is operated by Thinkfleet AI; data is stored in the same
          project storage as your other CRM records and follows the same
          retention + access rules.
        </p>

        <h2>How to delete data</h2>
        <p>
          You can delete any captured Lead, Lead Search, or Lead Profile from
          your the platform dashboard. To revoke the extension's access entirely,
          go to <strong>Setup → Linked Extensions</strong> in the platform and
          click <strong>Revoke</strong> on the install. The extension will
          start failing on its next API call until you re-link it.
        </p>

        <h2>Permissions we request</h2>
        <ul>
          <li>
            <strong>Active tab + scripting:</strong> read the structure of the
            page you're currently viewing when you click capture. Required for
            the core feature.
          </li>
          <li>
            <strong>Storage:</strong> save the link token + your project label
            so you don't have to re-link every time.
          </li>
          <li>
            <strong>Side panel + tabs:</strong> show the side panel UI and open
            the confirmation tab during sign-in.
          </li>
          <li>
            <strong>Host permissions (all URLs):</strong> required so the
            capture button works on any page you choose. We do not read pages
            you do not capture.
          </li>
        </ul>

        <h2>EU users</h2>
        <p>
          If you capture data about EU residents, you are responsible for
          ensuring you have a lawful basis under GDPR (typically legitimate
          interest for B2B prospecting). the platform provides per-record
          deletion + export tools for compliance with data-subject requests.
        </p>

        <h2>Contact</h2>
        <p>
          Questions or data-deletion requests:{' '}
          <a href="mailto:privacy@thinkfleet.ai">privacy@thinkfleet.ai</a>
        </p>
      </article>
    </div>
  );
}

ExtensionPrivacyPage.displayName = 'ExtensionPrivacyPage';
export default ExtensionPrivacyPage;
