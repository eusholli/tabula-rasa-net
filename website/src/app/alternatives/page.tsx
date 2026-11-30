import { AlternativesAnswer } from '@/components/sections/alternatives/answer';
import { AlternativesComparison } from '@/components/sections/alternatives/comparison';
import { AlternativesConcede } from '@/components/sections/alternatives/concede';
import { AlternativesHero } from '@/components/sections/alternatives/hero';
import { ClosingAsk } from '@/components/sections/shared/closing-ask';
import { JsonLd } from '@/components/site/json-ld';
import { pageJsonLd, pageMetadata } from '@/lib/metadata';

const TITLE = 'AI marketing tools vs a fractional CMO vs the department';
const DESCRIPTION =
  'An honest comparison of Tabula Rasa’s agent team against AI marketing tools, a fractional CMO and a first marketing hire, conceding where each one wins.';

export const metadata = pageMetadata('/alternatives', TITLE, DESCRIPTION);

export default function AlternativesPage() {
  return (
    <>
      <JsonLd data={pageJsonLd('/alternatives', TITLE, DESCRIPTION)} />
      <AlternativesHero />
      <AlternativesComparison />
      <AlternativesConcede />
      <AlternativesAnswer />
      <ClosingAsk
        heading="Weigh it against a hire, with the founder."
        body="Design partnerships are priced against the organization they replace, never per seat. Bring your alternatives and we will work the comparison through with you."
      />
    </>
  );
}
