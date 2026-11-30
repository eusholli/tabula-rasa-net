import { EngagementFaq, faqs } from '@/components/sections/engagement/faq';
import { EngagementHero } from '@/components/sections/engagement/hero';
import { EngagementSplit } from '@/components/sections/engagement/split';
import { ClosingAsk } from '@/components/sections/shared/closing-ask';
import { JsonLd } from '@/components/site/json-ld';
import { pageJsonLd, pageMetadata } from '@/lib/metadata';

const TITLE = 'Early access: the Tabula Rasa design partnership';
const DESCRIPTION =
  'How the design partnership works: the agent team in your Slack, a Tabula Rasa advisor on positioning and category, priced against the organization it replaces.';

export const metadata = pageMetadata('/engagement', TITLE, DESCRIPTION);

const faqJsonLd = {
  '@context': 'https://schema.org',
  '@type': 'FAQPage',
  mainEntity: faqs.map((f) => ({
    '@type': 'Question',
    name: f.q,
    acceptedAnswer: { '@type': 'Answer', text: f.a },
  })),
};

export default function EngagementPage() {
  return (
    <>
      <JsonLd data={[...pageJsonLd('/engagement', TITLE, DESCRIPTION), faqJsonLd]} />
      <EngagementHero />
      <EngagementSplit />
      <EngagementFaq />
      <ClosingAsk
        heading="Start with a conversation, not a form."
        body="Tell us where marketing is slowing you down. The founder replies directly, and together we work out whether this is a fit."
      />
    </>
  );
}
