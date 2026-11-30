import { Container, Grid, Heading, Section, Stack, Text } from '@/components/primitives';
import { ApplyButton } from '@/components/site/apply-button';
import { ButtonLink } from '@/components/site/button';
import { OrgChartToAgentsPanel } from '@/components/site/org-chart-to-agents-panel';

export function HomeHero() {
  return (
    <Section rhythm="hero">
      <Container>
        <Grid cols={2} gap="turn" className="items-center">
          <Stack gap="between">
            <Text role="eyebrow" tone="muted">
              A marketing department, not another tool
            </Text>
            <Heading level={1} role="display">
              Own your market. At machine speed.
            </Heading>
            <Text role="lede">
              Tabula Rasa gives a founder a team of eight marketing agents that works in your
              Slack. They research, write, build and measure; you make the calls. Nothing is
              saved, spent, sent or published until you approve it, and every agent reads the
              same company story.
            </Text>
            <div className="flex flex-wrap gap-within">
              <ApplyButton />
              <ButtonLink href="/workforce" variant="quiet">
                Meet the team
              </ButtonLink>
            </div>
          </Stack>
          <OrgChartToAgentsPanel />
        </Grid>
      </Container>
    </Section>
  );
}
