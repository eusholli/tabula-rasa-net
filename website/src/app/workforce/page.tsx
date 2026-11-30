import { WorkforceGuardrails } from '@/components/sections/workforce/guardrails';
import { WorkforceHero } from '@/components/sections/workforce/hero';
import { WorkforceRoster } from '@/components/sections/workforce/roster';
import { WorkforceWeek } from '@/components/sections/workforce/week';
import { ClosingAsk } from '@/components/sections/shared/closing-ask';
import { JsonLd } from '@/components/site/json-ld';
import { pageJsonLd, pageMetadata } from '@/lib/metadata';

const TITLE = 'The agent team: eight AI marketing agents in your Slack';
const DESCRIPTION =
  'What each of Tabula Rasa’s eight marketing agents owns, what it runs on a schedule, and what it asks you before it saves, spends, sends or publishes.';

export const metadata = pageMetadata('/workforce', TITLE, DESCRIPTION);

export default function WorkforcePage() {
  return (
    <>
      <JsonLd data={pageJsonLd('/workforce', TITLE, DESCRIPTION)} />
      <WorkforceHero />
      <WorkforceRoster />
      <WorkforceWeek />
      <WorkforceGuardrails />
      <ClosingAsk
        heading="Put the team in your Slack."
        body="A design partner brings a Slack workspace, a Claude plan and an owner who makes the calls. We set up the team and work the judgment with you."
      />
    </>
  );
}
