import { ManifestoArgument } from '@/components/sections/manifesto/argument';
import { ManifestoDivision } from '@/components/sections/manifesto/division';
import { ManifestoHero } from '@/components/sections/manifesto/hero';
import { ManifestoMfde } from '@/components/sections/manifesto/what-is-an-mfde';
import { ManifestoNotSaying } from '@/components/sections/manifesto/not-saying';
import { ClosingAsk } from '@/components/sections/shared/closing-ask';
import { JsonLd } from '@/components/site/json-ld';
import { pageJsonLd, pageMetadata } from '@/lib/metadata';

const TITLE = 'The Marketing Department of One';
const DESCRIPTION =
  'Tabula Rasa’s founding argument: marketing splits into work software can run, done by a team of eight marketing agents, and the judgment that stays with one accountable human.';

export const metadata = pageMetadata('/manifesto', TITLE, DESCRIPTION);

export default function ManifestoPage() {
  return (
    <>
      <JsonLd data={pageJsonLd('/manifesto', TITLE, DESCRIPTION)} />
      <ManifestoHero />
      <ManifestoMfde />
      <ManifestoArgument />
      <ManifestoDivision />
      <ManifestoNotSaying />
      <ClosingAsk
        heading="Keep the judgment. Hand over the work."
        body="Design partners get the agent team in their own Slack and a Tabula Rasa advisor on positioning, category and messaging. Tell us where marketing is slowing you down."
      />
    </>
  );
}
