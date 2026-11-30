import { HomeHero } from '@/components/sections/home/hero';
import { HomeHowItWorks } from '@/components/sections/home/how-it-works';
import { HomeInPublic } from '@/components/sections/home/in-public';
import { HomePillars } from '@/components/sections/home/pillars';
import { HomeTeam } from '@/components/sections/home/team';
import { ClosingAsk } from '@/components/sections/shared/closing-ask';
import { JsonLd } from '@/components/site/json-ld';
import { pageJsonLd, pageMetadata } from '@/lib/metadata';

const TITLE = 'Tabula Rasa: Own your market. At machine speed.';
const DESCRIPTION =
  'A team of eight marketing agents that works in your Slack and asks before it acts, under one accountable human. Research, brand, site, campaigns, content and reporting on one shared memory.';

export const metadata = pageMetadata('/', TITLE, DESCRIPTION);

export default function HomePage() {
  return (
    <>
      <JsonLd data={pageJsonLd('/', TITLE, DESCRIPTION)} />
      <HomeHero />
      <HomeHowItWorks />
      <HomeTeam />
      <HomePillars />
      <HomeInPublic />
      <ClosingAsk
        heading="Run marketing before you would otherwise hire."
        body="The design partnership is the agent team in your own Slack, plus a Tabula Rasa advisor on positioning, category and messaging. It starts with a conversation with the founder."
      />
    </>
  );
}
