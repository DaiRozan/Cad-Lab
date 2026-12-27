import { IconLogo } from '../components/icons'

export type LegalDoc = 'terms' | 'privacy' | 'acceptable-use'

interface Props {
  doc: LegalDoc
  onNavigate: (doc: LegalDoc) => void
  onBack: () => void
}

const EFFECTIVE_DATE = 'December 27, 2026'

const NAV_ITEMS: { id: LegalDoc; label: string }[] = [
  { id: 'terms', label: 'Terms & Conditions' },
  { id: 'privacy', label: 'Privacy Policy' },
  { id: 'acceptable-use', label: 'Acceptable Use' },
]

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-2.5 border-t border-white/[0.07] pt-6 first:border-t-0 first:pt-0">
      <h2 className="text-base font-semibold tracking-tight text-[#f1f3f4]">{title}</h2>
      <div className="space-y-2.5 text-[13.5px] leading-relaxed text-[#b7bdc7]">{children}</div>
    </section>
  )
}

function TermsContent() {
  return (
    <>
      <Section title="1. Acceptance of Terms">
        <p>
          By accessing, browsing, signing in to, or using <strong className="text-[#f1f3f4]">Cad-Lab</strong> (&ldquo;the
          Service&rdquo;), operated by <strong className="text-[#f1f3f4]">niss</strong>, you agree to be bound by these Terms
          &amp; Conditions, our Privacy Policy, and our Acceptable Use &amp; Anti-Reverse-Engineering Policy. If you do not
          agree, you must stop using the Service immediately.
        </p>
      </Section>

      <Section title="2. Strict Prohibition on Reverse Engineering, Cloning &amp; Automated Extraction">
        <p>
          Except to the narrow extent mandatory applicable law cannot be waived, or where an underlying third-party
          open-source library expressly grants separate rights under its own license, you agree that you will{' '}
          <strong className="text-[#f1f3f4]">not</strong> — directly or indirectly, manually or using any software, script,
          repository, browser extension, headless browser, scraper, crawler, or AI agent (including reverse-engineering
          toolkits or automated interface-extraction agents such as REA):
        </p>
        <ul className="list-disc space-y-1.5 pl-5">
          <li>
            Reverse engineer, decompile, disassemble, unminify, deobfuscate, decode, decrypt, or attempt to derive the
            source code, algorithms, CAD planning heuristics, 3D shaders, scene pipelines, prompts, internal APIs, or
            architecture of the hosted Service.
          </li>
          <li>
            Extract, scrape, mirror, clone, replicate, or harvest the Service&rsquo;s UI/UX layout, visual composition,
            design tokens, CSS stylesheets, 3D animations, interactive editing workflows, or assets to build a competing,
            look-alike, or substantially similar product or service.
          </li>
          <li>
            Use the Service, its outputs, DOM structure, network responses, or screenshots to train, fine-tune, distill,
            or evaluate any competing AI model, code generator, or automated design tool without prior written permission.
          </li>
          <li>
            Bypass, probe, weaken, or circumvent any authentication gate, rate limit, CORS restriction, security header,
            OAuth flow, or access control protecting the Service.
          </li>
        </ul>
      </Section>

      <Section title="3. Intellectual Property &amp; Brand Rights">
        <p>
          All rights, title, and interest in and to the Cad-Lab brand, name, logo, hosted interface, proprietary visual
          assets, 3D animations, prompt-to-CAD workflows, documentation, and service integrations are and remain the
          exclusive property of <strong className="text-[#f1f3f4]">niss</strong> and its respective licensors. No license or
          ownership right is granted to you other than a limited, revocable, non-exclusive, non-transferable right to use
          the Service for lawful personal or internal engineering work.
        </p>
        <p className="text-[#9aa0a6]">
          Third-party open-source packages (such as React, Three.js, FastAPI, and Open CASCADE) remain governed solely by
          their respective open-source licenses. Where a separate repository license expressly applies to specific source
          files, those specific license terms govern those files only and do not grant trademark rights or permission to
          clone the hosted Cad-Lab service, branding, or proprietary extensions.
        </p>
      </Section>

      <Section title="4. User Content &amp; CAD Ownership">
        <p>
          You retain full ownership of the prompts, dimensions, floor plans, mechanical specifications, and CAD files you
          create or upload (&ldquo;User Content&rdquo;). You grant Cad-Lab only the limited technical right to process,
          validate, render, and export your User Content as required to provide the features you request. You represent
          that you have the necessary rights to upload any CAD files you submit.
        </p>
      </Section>

      <Section title="5. Accounts &amp; Authentication">
        <p>
          Access to Studio generation features requires signing in or creating an account. You are responsible for keeping
          your credentials secure and for all activity occurring under your account. We reserve the right to suspend or
          terminate accounts that violate these Terms, abuse automated endpoints, or attempt unauthorized inspection or
          extraction.
        </p>
      </Section>

      <Section title="6. Engineering, Safety &amp; Precision Disclaimer">
        <p>
          Cad-Lab generates AI-assisted architectural layouts, DXF exports, 3D previews, interoperability recommendations,
          and verification diagnostics for <strong className="text-[#f1f3f4]">planning and informational purposes only</strong>.
          Outputs do not constitute stamped architectural, structural, civil, MEP, or mechanical engineering approval.
          Every drawing, tolerance, fit, load path, code compliance item, and manufacturing export must be independently
          reviewed and verified by a qualified, licensed engineer before construction, fabrication, or production.
        </p>
      </Section>

      <Section title="7. Disclaimer of Warranties &amp; Limitation of Liability">
        <p>
          The Service is provided on an &ldquo;AS IS&rdquo; and &ldquo;AS AVAILABLE&rdquo; basis without warranties of any
          kind, express or implied, including merchantability, fitness for a particular purpose, uninterrupted uptime, or
          error-free geometric accuracy. To the maximum extent permitted by law, <strong className="text-[#f1f3f4]">niss</strong>{' '}
          and Cad-Lab contributors shall not be liable for any indirect, incidental, consequential, special, or punitive
          damages, lost profits, material waste, fabrication errors, or data loss arising from your use of the Service.
        </p>
      </Section>

      <Section title="8. Enforcement, Injunctive Relief &amp; Governing Law">
        <p>
          Any unauthorized reverse engineering, cloning, scraping, or IP infringement may cause irreparable harm for which
          monetary damages alone are inadequate. Cad-Lab reserves the right to seek immediate injunctive or equitable
          relief, account termination, hosting takedowns, and damages under applicable copyright, trademark, trade-secret,
          contract, and cyber-law statutes.
        </p>
        <p>
          These Terms are governed by the applicable laws of India, without regard to conflict-of-law principles, subject
          to competent courts in the operator&rsquo;s jurisdiction.
        </p>
      </Section>

      <Section title="9. Updates &amp; Contact">
        <p>
          We may update these Terms from time to time by revising the effective date below. Continued use of the Service
          after an update constitutes acceptance. For legal inquiries, licensing permissions, or infringement reports,
          contact the Cad-Lab operator via the official Cad-Lab repository channel (<span className="text-[#aecbfa]">github.com/Niss54/Cad-Lab</span>).
        </p>
      </Section>
    </>
  )
}

function PrivacyContent() {
  return (
    <>
      <Section title="1. Overview">
        <p>
          This Privacy Policy explains clearly and honestly how <strong className="text-[#f1f3f4]">Cad-Lab</strong>{' '}
          collects, uses, stores, and protects your information when you use{' '}
          <span className="text-[#aecbfa]">cad-lab-gamma.vercel.app</span> and its companion API service. We do not sell
          your personal data and we do not run third-party advertising trackers.
        </p>
      </Section>

      <Section title="2. Information We Process">
        <ul className="list-disc space-y-1.5 pl-5">
          <li>
            <strong className="text-[#f1f3f4]">Google Sign-In (when enabled &amp; chosen by you):</strong> We request only
            standard <code className="rounded bg-white/[0.06] px-1 text-xs">openid</code>,{' '}
            <code className="rounded bg-white/[0.06] px-1 text-xs">email</code>, and{' '}
            <code className="rounded bg-white/[0.06] px-1 text-xs">profile</code> scopes (display name, verified email
            address, and profile avatar URL). We do not access your Google Drive, Gmail, Contacts, or Calendar.
          </li>
          <li>
            <strong className="text-[#f1f3f4]">Local Email/Password Workspace Session:</strong> When you use the local
            email/password sign-in or sign-up form, that session profile is stored directly inside your browser&rsquo;s{' '}
            <code className="rounded bg-white/[0.06] px-1 text-xs">localStorage</code> and is not transmitted to an
            external account database by the frontend.
          </li>
          <li>
            <strong className="text-[#f1f3f4]">Prompts &amp; CAD Inputs:</strong> Floor plan Studio prompts and inline
            edits execute locally in your browser by default. When you actively use backend engineering tools (such as
            Performance Profiler, Collaboration, Interoperability, or Verification), the file or parameters you submit are
            processed by our backend API to generate your requested diagnostic or export.
          </li>
          <li>
            <strong className="text-[#f1f3f4]">Operational &amp; Security Logs:</strong> Standard server/CDN request
            metadata (such as timestamp, HTTP status, route path, and IP address for rate-limiting and abuse prevention)
            may be logged automatically by our hosting infrastructure.
          </li>
        </ul>
      </Section>

      <Section title="3. Cookies &amp; Session Security">
        <p>Cad-Lab uses only strictly necessary functional cookies — no ad-tech, fingerprinting, or cross-site tracking cookies:</p>
        <ul className="list-disc space-y-1.5 pl-5">
          <li>
            <code className="rounded bg-white/[0.06] px-1 text-xs">cadlab_oauth</code> — Short-lived (10-minute),{' '}
            <code className="rounded bg-white/[0.06] px-1 text-xs">HttpOnly; SameSite=Lax; Secure</code> cookie used
            strictly for CSRF <code className="rounded bg-white/[0.06] px-1 text-xs">state</code> and PKCE verification
            during Google Sign-In, then cleared immediately.
          </li>
          <li>
            <code className="rounded bg-white/[0.06] px-1 text-xs">cadlab_session</code> — 7-day, HMAC-SHA256 signed,{' '}
            <code className="rounded bg-white/[0.06] px-1 text-xs">HttpOnly; SameSite=Lax; Secure</code> cookie storing
            your signed-in profile. Raw Google access tokens and ID tokens are never stored in{' '}
            <code className="rounded bg-white/[0.06] px-1 text-xs">localStorage</code>.
          </li>
          <li>
            <code className="rounded bg-white/[0.06] px-1 text-xs">sessionStorage</code> — Temporarily holds your pending
            prompt during sign-in so you return seamlessly to what you typed, and is cleared right after execution.
          </li>
        </ul>
      </Section>

      <Section title="4. Infrastructure &amp; Third-Party Processors">
        <p>To deliver the Service, data transits only the essential infrastructure providers below:</p>
        <ul className="list-disc space-y-1.5 pl-5">
          <li><strong className="text-[#f1f3f4]">Vercel</strong> — Frontend hosting, CDN edge delivery, and same-origin serverless OAuth/status functions.</li>
          <li><strong className="text-[#f1f3f4]">Render</strong> — Hosted Python/FastAPI backend service for CAD profiling, interoperability, collaboration, and verification endpoints.</li>
          <li><strong className="text-[#f1f3f4]">Google Identity Services</strong> — Used exclusively if you click &ldquo;Continue with Google&rdquo;.</li>
        </ul>
      </Section>

      <Section title="5. How We Use Information">
        <ul className="list-disc space-y-1.5 pl-5">
          <li>Authenticate you and restore your signed-in workspace session securely.</li>
          <li>Generate requested CAD floor plans, DXF exports, diagnostics, and verification reports.</li>
          <li>Enforce rate limits, prevent abuse, and detect unauthorized scraping or reverse-engineering attempts.</li>
          <li>Maintain service reliability, security, and error recovery.</li>
        </ul>
      </Section>

      <Section title="6. Data Retention, Deletion &amp; Your Rights">
        <p>
          Clicking <strong className="text-[#f1f3f4]">Sign out</strong> immediately clears your{' '}
          <code className="rounded bg-white/[0.06] px-1 text-xs">cadlab_session</code> cookie and local browser profile.
          Because we do not run a permanent third-party ad profile on you, clearing cookies/browser storage removes local
          account data immediately. Depending on your jurisdiction (including India&rsquo;s DPDP Act, GDPR, or similar
          laws), you may request access, correction, or deletion of any backend records associated with your email or
          project by contacting the operator.
        </p>
      </Section>

      <Section title="7. Security Safeguards">
        <p>
          We protect the Service with HTTPS/HSTS encryption in transit, PKCE + CSRF state validation on OAuth, HMAC-SHA256
          signed <code className="rounded bg-white/[0.06] px-1 text-xs">HttpOnly</code> session cookies, strict frame
          protection (<code className="rounded bg-white/[0.06] px-1 text-xs">X-Frame-Options: DENY</code>), disabled
          production source maps, and per-client API rate limiting. No online system can guarantee absolute security, so
          please avoid uploading classified or trade-secret files without a separate enterprise agreement.
        </p>
      </Section>

      <Section title="8. Children&rsquo;s Privacy &amp; Policy Updates">
        <p>
          Cad-Lab is not intended for children under 13 years of age (or the applicable minimum age in your jurisdiction).
          We may update this Privacy Policy as features evolve; changes take effect when posted with an updated effective
          date. Privacy questions can be raised through the official Cad-Lab repository channel (
          <span className="text-[#aecbfa]">github.com/Niss54/Cad-Lab</span>).
        </p>
      </Section>
    </>
  )
}

function AcceptableUseContent() {
  return (
    <>
      <Section title="1. Purpose">
        <p>
          This Acceptable Use &amp; Anti-Reverse-Engineering Policy supplements our Terms &amp; Conditions and protects
          Cad-Lab, its users, and its intellectual property from cloning, automated extraction, and malicious abuse.
        </p>
      </Section>

      <Section title="2. Prohibited Automated, AI &amp; Reverse-Engineering Activities">
        <p>Without prior signed written authorization from <strong className="text-[#f1f3f4]">niss</strong>, you must NOT:</p>
        <ul className="list-disc space-y-1.5 pl-5">
          <li>Run automated reverse-engineering tools, site-cloning repositories, REA-style UI extraction agents, AST analyzers, or headless browser scripts (e.g., Playwright/Puppeteer/Selenium scrapers) against the Service.</li>
          <li>Systematically copy, export, or index layout structures, CSS tokens, color palettes, 3D geometries, shader code, API schemas, or prompt-response pairs to recreate Cad-Lab.</li>
          <li>Frame, embed, proxy, resell, white-label, or redistribute the Service under another brand or domain.</li>
          <li>Perform load testing, fuzzing, vulnerability scanning, credential stuffing, or unauthorized penetration testing against our Vercel or Render endpoints.</li>
          <li>Use AI coding or design agents to inspect live production pages or bundles for the purpose of generating a clone or derivative SaaS product.</li>
        </ul>
      </Section>

      <Section title="3. Permitted Use">
        <p>
          Legitimate engineers, architects, students, and teams may use Cad-Lab interactively to draft floor plans, export
          DXF files for their own projects, run CAD diagnostics and verification checks, and share links to the official
          site.
        </p>
      </Section>

      <Section title="4. Enforcement">
        <p>
          Violations may result in immediate IP/rate blocking, account revocation, takedown notices to upstream hosting
          providers or code platforms, and pursuit of all available civil and statutory legal remedies.
        </p>
      </Section>
    </>
  )
}

export default function LegalPage({ doc, onNavigate, onBack }: Props) {
  const title =
    doc === 'terms'
      ? 'Terms & Conditions'
      : doc === 'privacy'
        ? 'Privacy Policy'
        : 'Acceptable Use Policy'

  return (
    <div className="flex h-full w-full flex-col overflow-hidden bg-[#111216] text-[#f1f3f4]">
      {/* Minimal Header */}
      <header className="flex h-16 shrink-0 items-center justify-between border-b border-white/[0.07] bg-[#141519] px-6 sm:px-10">
        <button
          type="button"
          onClick={onBack}
          className="flex items-center gap-2.5 text-left transition hover:opacity-90"
        >
          <IconLogo size={22} className="text-[#8ab4f8]" />
          <span className="text-[15px] font-semibold tracking-tight text-[#f1f3f4]">Cad-Lab</span>
        </button>

        <button
          type="button"
          onClick={onBack}
          className="rounded-full border border-white/10 bg-white/[0.04] px-3.5 py-1.5 text-xs font-medium text-[#d4d8df] transition hover:border-white/25 hover:text-white"
        >
          ← Back to Cad-Lab
        </button>
      </header>

      {/* Scrollable Legal Body */}
      <main className="min-h-0 flex-1 overflow-y-auto px-6 py-10 sm:px-10">
        <div className="mx-auto max-w-3xl">
          {/* Clean Segmented Tabs */}
          <nav aria-label="Legal documents" className="mb-8 flex flex-wrap gap-2">
            {NAV_ITEMS.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigate(item.id)}
                className={`rounded-full px-4 py-1.5 text-xs font-medium transition ${
                  doc === item.id
                    ? 'bg-[#f1f3f4] text-[#111216]'
                    : 'border border-white/[0.08] bg-white/[0.03] text-[#9aa0a6] hover:border-white/20 hover:text-white'
                }`}
              >
                {item.label}
              </button>
            ))}
          </nav>

          <div className="rounded-3xl border border-white/[0.08] bg-[#16171d]/90 p-6 sm:p-10 shadow-2xl">
            <h1 className="text-2xl font-semibold tracking-tight text-white sm:text-3xl">{title}</h1>
            <p className="mt-2 text-xs text-[#9aa0a6]">
              Effective Date: {EFFECTIVE_DATE} · Applies to Cad-Lab (cad-lab-gamma.vercel.app)
            </p>

            <div className="mt-8 space-y-6">
              {doc === 'terms' ? (
                <TermsContent />
              ) : doc === 'privacy' ? (
                <PrivacyContent />
              ) : (
                <AcceptableUseContent />
              )}
            </div>
          </div>

          <footer className="mt-8 flex flex-wrap items-center justify-between gap-2 pb-4 text-[11px] text-[#70757a]">
            <span>© 2026 Cad-Lab (niss). All rights reserved.</span>
            <span>Legal template notice — consult qualified counsel before commercial launch.</span>
          </footer>
        </div>
      </main>
    </div>
  )
}
