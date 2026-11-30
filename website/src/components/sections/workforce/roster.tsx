import { Container, Grid, Heading, Section, SectionIntro, Stack, Text } from '@/components/primitives';
import { agents } from '@/lib/team';

export function WorkforceRoster() {
  return (
    <Section tone="sunken">
      <Container>
        <Stack gap="turn">
          <SectionIntro
            eyebrow="The roster"
            heading="What each agent owns, runs, and asks you first."
            lede="The agents share one company document and one memory, so a finding from Intelligence reaches Content, Campaigns and Web without you passing it along. A new team starts with six; Brand and Web switch on once there is a brand and a site for them to look after."
          />
          <Grid cols={2}>
            {agents.map((agent) => (
              <Stack
                key={agent.tag}
                gap="within"
                className="rounded-panel border border-border-subtle bg-surface-raised p-between"
              >
                <div className="flex items-baseline justify-between gap-within">
                  <Heading level={3} role="heading">
                    {agent.name}
                  </Heading>
                  <Text role="eyebrow" className="text-action-primary">
                    {agent.tag}
                  </Text>
                </div>
                <Text>{agent.owns}</Text>
                <dl className="grid gap-within border-t border-border-subtle pt-within sm:grid-cols-2">
                  <div>
                    <dt className="font-mono text-micro uppercase tracking-label text-ink-muted">Runs</dt>
                    <dd className="text-caption text-ink-body">{agent.runs}</dd>
                  </div>
                  <div>
                    <dt className="font-mono text-micro uppercase tracking-label text-ink-muted">Asks you</dt>
                    <dd className="text-caption text-ink-primary">{agent.asks}</dd>
                  </div>
                </dl>
              </Stack>
            ))}
          </Grid>
        </Stack>
      </Container>
    </Section>
  );
}
