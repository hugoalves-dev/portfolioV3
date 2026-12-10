import type { Metadata } from "next";
import {
  DocumentLayout,
  DocumentSection,
} from "../../../../components/document-layout";
import { createPageMetadata } from "../../../../lib/site-config";
export const metadata: Metadata = createPageMetadata(
  "Garagem — Privacy Policy | Hugo",
  "Read how Garagem handles vehicle maintenance records, photos, sign-in and privacy requests.",
);
export default function PrivacyPolicy() {
  return (
    <DocumentLayout application="Garagem" updated="2026-12-10">
      <DocumentSection title="Overview">
        <p>
          This Privacy Policy applies to Garagem, package name
          <span> dev.hugojava.garagem</span>, published by Vitor Hugo Alves
          Ferreira. Garagem is a personal vehicle maintenance log: it tracks
          inspections, services, reminders, refuels, odometer readings, photos
          and OBD2 diagnostic summaries for the developer&apos;s own car.
        </p>
        <p>
          <span>Garagem is a private service.</span> The Android app is a secure
          shell around the Garagem web application hosted on Cloudflare Workers.
          Access is restricted to explicitly authorized accounts; there is no
          public sign-up. The app is distributed only through a private Google
          Play testing track.
        </p>
        <p>
          Garagem does not include advertising or analytics SDKs and does not
          access location, contacts, camera or microphone. It only reads files
          you explicitly pick, such as a photo, a backup or a Car Scanner
          recording.
        </p>
      </DocumentSection>

      <DocumentSection title="Data collected or processed">
        <ul>
          <li>
            <span>Account identity</span>: the email address of your authorized
            account, received from the sign-in provider (Cloudflare Access) to
            confirm that you are allowed to use the service.
          </li>
          <li>
            <span>Vehicle records you enter</span>: inspections, services,
            problems and resolutions, reminders, refuels, odometer readings, the
            selected body variant and notes linked to vehicle components.
          </li>
          <li>
            <span>Photos you attach</span>: JPEG, PNG or WebP images (up to 5 MB
            after compression) attached to records. The app asks you not to
            upload documents containing personal data.
          </li>
          <li>
            <span>Car Scanner imports</span>: recordings exported from the Car
            Scanner ELM OBD2 app are read on your device; only a summary
            (distance, fuel, speed, RPM, temperature and voltage ranges and
            reduced series) is saved. Raw samples are not stored.
          </li>
          <li>
            <span>Backups</span>: JSON backup files you choose to export or
            import.
          </li>
          <li>
            Server infrastructure receives standard technical metadata such as
            IP address, timestamps, user agent and request logs.
          </li>
        </ul>
      </DocumentSection>

      <DocumentSection title="Sign-in and data stored on the device">
        <p>
          Sign-in is handled by Cloudflare Access, using the identity provider
          you choose (such as Google or a one-time code sent by email). The
          Android app opens that sign-in page in a browser tab, then stores the
          resulting Cloudflare Access session cookie inside the app so you stay
          signed in. A temporary random value confirms that the sign-in response
          belongs to the sign-in the app started. Garagem never receives your
          Google password.
        </p>
        <p>
          The web application also keeps a local copy of the garage data and
          photos in its private web storage on the device. Clearing the app
          storage or uninstalling the app removes it.
        </p>
      </DocumentSection>

      <DocumentSection title="Permissions">
        <ul>
          <li>
            <span>Internet</span> — to load the Garagem web application and
            communicate with its server. This is the only permission the app
            requests.
          </li>
        </ul>
      </DocumentSection>

      <DocumentSection title="Optional AI assistant (MCP)">
        <p>
          Garagem offers an optional Model Context Protocol (MCP) endpoint so
          the account owner can connect an AI assistant of their choice to read
          the garage and add records, refuels, reminders or odometer readings.
          Nothing is shared with an assistant unless the owner connects one, and
          access goes through the same Cloudflare Access sign-in. Data the
          assistant requests is handled under that assistant provider&apos;s own
          privacy policy. The assistant cannot delete records, photos or
          backups.
        </p>
      </DocumentSection>

      <DocumentSection title="How data is used">
        <ul>
          <li>
            Show the maintenance history, component status, reminders and
            diagnostics of the vehicle.
          </li>
          <li>Sync the garage between the web and the Android app.</li>
          <li>
            Authenticate the authorized account and protect the service against
            unauthorized access and abuse.
          </li>
          <li>Diagnose errors and keep the service running reliably.</li>
        </ul>
        <p>
          Data is not used for advertising, profiling or training machine
          learning models.
        </p>
      </DocumentSection>

      <DocumentSection title="Sharing and selling data">
        <p>
          The developer does not sell personal data and does not share it with
          advertisers or data brokers. Data is processed only by Cloudflare,
          which hosts the application (Workers and Durable Objects storage) and
          provides sign-in (Cloudflare Access), TLS and logs. Your chosen
          identity provider (such as Google) processes your sign-in under its
          own policy. If you connect an AI assistant, data is shared with that
          assistant&apos;s provider as described above.
        </p>
      </DocumentSection>

      <DocumentSection title="Security">
        <ul>
          <li>All traffic uses HTTPS.</li>
          <li>
            Every request to the application passes through Cloudflare Access,
            which only admits the authorized account.
          </li>
          <li>
            Garage data and photos are stored in private Cloudflare storage that
            is not publicly reachable.
          </li>
        </ul>
      </DocumentSection>

      <DocumentSection title="Retention and deletion">
        <p>
          Records and photos are kept while you use Garagem, because they make
          up the vehicle&apos;s history. You can delete records and photos in
          the app and export a backup at any time. To delete the account and all
          of its data, contact the address below; the data is permanently
          removed from storage.
        </p>
      </DocumentSection>

      <DocumentSection title="Children">
        <p>
          Garagem is not directed to children. It is a vehicle maintenance tool
          intended for adults.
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
          This policy may be updated when Garagem changes how it handles data,
          permissions, infrastructure, third-party services or platform
          requirements. The latest version will be published on this page.
        </p>
      </DocumentSection>
    </DocumentLayout>
  );
}
