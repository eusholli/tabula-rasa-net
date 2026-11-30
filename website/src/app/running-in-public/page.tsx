import { PublicHero } from '@/components/sections/running-in-public/hero';
import { PublicRepository } from '@/components/sections/running-in-public/repository';
import { ClosingAsk } from '@/components/sections/shared/closing-ask';
import { JsonLd } from '@/components/site/json-ld';
import { pageJsonLd, pageMetadata } from '@/lib/metadata';

const TITLE = 'Running in public: the repository behind Tabula Rasa';
const DESCRIPTION =
  'The public repository Tabula Rasa runs its own marketing from: the company document, every source a claim cites, every decision and the gates that check them.';

export const metadata = pageMetadata('/running-in-public', TITLE, DESCRIPTION);

export default function RunningInPublicPage() {
  return (
    <>
      <JsonLd data={pageJsonLd('/running-in-public', TITLE, DESCRIPTION)} />
      <PublicHero />
      <PublicRepository />
      <ClosingAsk
        heading="Run your marketing the same way."
        body="A design partner gets this engine set up for their own company: the agent team in their Slack, the panel, and the same gates on every document."
      />
    </>
  );
}
