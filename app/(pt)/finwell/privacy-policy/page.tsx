import type { Metadata } from "next";
import {
  DocumentLayout,
  DocumentSection,
} from "../../../../components/document-layout";
import { createPageMetadata } from "../../../../lib/site-config";
export const metadata: Metadata = createPageMetadata(
  "FinWell — Privacy Policy | Hugo",
  "Read how FinWell handles financial data, sign-in, permissions, retention and privacy requests.",
);
export default function PrivacyPolicy() {
  return (
    <DocumentLayout application="FinWell" updated="2026-12-02">
      <DocumentSection title="Overview">
        <p>
          This Privacy Policy applies to FinWell, package name
          <span> dev.hugojava.finwell</span>, published by Vitor Hugo Alves
          Ferreira. FinWell is a personal finance manager focused on Brazilian
          banking: it tracks real cash, credit cards and statements, budgets,
          goals, recurring bills and a cash-flow projection.
        </p>
        <p>
          <span>FinWell is a private, self-hosted service.</span> The Android
          app is a secure shell around the FinWell web application at
          finwell.hugojava.dev, which runs on a server controlled by the
          developer. Access is restricted to explicitly authorized accounts;
          there is no public sign-up. The app is distributed only through a
          private Google Play testing track.
        </p>
        <p>
          FinWell does not include advertising or analytics SDKs, does not
          access location, contacts, camera, microphone or files on the device,
          and does not move money: it only records financial information you
          enter or import.
        </p>
      </DocumentSection>

      <DocumentSection title="Data collected or processed">
        <p>
          FinWell processes the following data only to provide the personal
          finance features you use:
        </p>
        <ul>
          <li>
            <span>Account identity</span>: the email address of your authorized
            account, received from the sign-in provider (Cloudflare Access) to
            confirm that you are allowed to use the service.
          </li>
          <li>
            <span>Financial records you enter or import</span>: accounts and
            balances, income and expenses, transfers, categories, budgets,
            reservations, goals, recurring schedules, credit cards (name,
            issuer, limit, closing and due days and, optionally, the last four
            digits), card purchases and installments, statements and statement
            payments.
          </li>
          <li>
            <span>Imported statements</span>: the contents of CSV or OFX bank
            and credit card statement files you choose to import, used to create
            or match transactions without duplicates.
          </li>
          <li>
            <span>Audit history</span>: a record of what changed and when (for
            example, a transaction created in the app or by the AI assistant),
            kept so changes can be reviewed and reversed.
          </li>
          <li>
            Server infrastructure receives standard technical metadata such as
            IP address, timestamps, user agent and request logs.
          </li>
        </ul>
        <p>
          FinWell never asks for or stores full card numbers, card security
          codes (CVV), bank passwords or online banking credentials.
        </p>
      </DocumentSection>

      <DocumentSection title="Sign-in and data stored on the device">
        <p>
          Sign-in is handled by Cloudflare Access, using the identity provider
          you choose (such as Google or a one-time code sent by email). The
          Android app opens that sign-in page in a browser tab, then stores the
          resulting Cloudflare Access session cookie inside the app so you stay
          signed in. The app also keeps a temporary random value to confirm that
          the sign-in response belongs to the sign-in it started; it is deleted
          as soon as sign-in completes.
        </p>
        <p>
          FinWell never receives your Google password. Financial data is loaded
          from the server when you use the app; the app does not keep its own
          copy of your financial records on the device.
        </p>
      </DocumentSection>

      <DocumentSection title="Permissions">
        <ul>
          <li>
            <span>Internet</span> — to load the FinWell web application and
            communicate with its server. This is the only permission the app
            requests.
          </li>
        </ul>
      </DocumentSection>

      <DocumentSection title="Optional AI assistant (MCP)">
        <p>
          FinWell offers an optional Model Context Protocol (MCP) endpoint so
          the account owner can connect an AI assistant of their choice (for
          example, ChatGPT) to read their financial position, simulate purchases
          and import statements. Nothing is shared with an assistant unless the
          owner connects one, and access goes through the same Cloudflare Access
          sign-in.
        </p>
        <p>
          When you use an AI assistant this way, the data it requests from
          FinWell is sent to that assistant&apos;s provider and is handled under
          that provider&apos;s own privacy policy. The assistant is instructed
          to show what it will record and to wait for your explicit confirmation
          before saving anything; it cannot delete data, run arbitrary commands
          or reach other services through FinWell.
        </p>
      </DocumentSection>

      <DocumentSection title="How data is used">
        <ul>
          <li>
            Show your balances, card debt, statements, budgets, goals and
            cash-flow projection.
          </li>
          <li>
            Record transactions, purchases, installments and payments you enter,
            import or confirm.
          </li>
          <li>Detect duplicate imports and suggest matches for review.</li>
          <li>
            Authenticate the authorized account and protect the service against
            unauthorized access and abuse.
          </li>
          <li>Diagnose errors and keep the service running reliably.</li>
        </ul>
        <p>
          Financial data is not used for advertising, profiling, credit scoring
          or training machine learning models.
        </p>
      </DocumentSection>

      <DocumentSection title="Sharing and selling data">
        <p>
          The developer does not sell personal or financial data and does not
          share it with advertisers or data brokers. Data is processed only by
          the infrastructure needed to run the service: the server that hosts
          FinWell and its database, and Cloudflare, which provides sign-in
          (Cloudflare Access), DNS, TLS and the secure connection to the server.
          Your chosen identity provider (such as Google) processes your sign-in
          under its own policy. If you connect an AI assistant, data is shared
          with that assistant&apos;s provider as described above.
        </p>
      </DocumentSection>

      <DocumentSection title="Security">
        <ul>
          <li>All traffic uses HTTPS.</li>
          <li>
            Every request is authenticated with a signed Cloudflare Access token
            whose signature, issuer, audience, expiry and authorized email are
            verified by the server.
          </li>
          <li>
            The database is not exposed to the internet; it is reachable only
            from the FinWell server on a private network.
          </li>
          <li>
            Requests that change data are protected against cross-site request
            forgery, and changes are written to an audit log.
          </li>
          <li>
            Sign-in tokens, cookies and financial values are not written to
            application logs.
          </li>
        </ul>
      </DocumentSection>

      <DocumentSection title="Retention and deletion">
        <p>
          Financial records are kept while you use FinWell, because they make up
          your financial history. Corrections are made by reversing or
          cancelling entries, which keeps the history consistent. Database
          backups are kept on infrastructure controlled by the developer to
          protect against data loss, and server logs are rotated automatically.
        </p>
        <p>
          You can export your data from the app at any time. To delete your
          account and all of its financial data, contact the address below; the
          data is permanently removed from the database, and from backups as
          they are rotated. Clearing the app storage or uninstalling the app
          removes the session stored on the device.
        </p>
      </DocumentSection>

      <DocumentSection title="Children">
        <p>
          FinWell is not directed to children. It is a personal finance tool
          intended for adults managing their own money.
        </p>
      </DocumentSection>

      <DocumentSection title="Contact">
        <p>
          For privacy questions, data export or deletion requests, or Play Store
          review support, contact:
          <a href="mailto:vitorhugoalvesferreira@gmail.com">
            vitorhugoalvesferreira@gmail.com
          </a>
          .
        </p>
      </DocumentSection>

      <DocumentSection title="Changes">
        <p>
          This policy may be updated when FinWell changes how it handles data,
          permissions, infrastructure, third-party services or platform
          requirements. The latest version will be published on this page.
        </p>
      </DocumentSection>
    </DocumentLayout>
  );
}
