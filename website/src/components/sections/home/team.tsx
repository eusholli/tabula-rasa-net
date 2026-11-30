import Link from 'next/link';
import { Container, Grid, Heading, Section, SectionIntro, Stack, Text } from '@/components/primitives';
import { agents } from '@/lib/team';

export function HomeTeam() {
  return (
    <Section>
      <Container>
        <Stack gap="turn">
          <SectionIntro
            eyebrow="The agent team"
            heading="Eight agents. Seven areas. One company story."
            lede="Each agent owns an area of the department and reads the same company document, so research, brand, site and campaigns all say one thing."
          >
            <Link
              href="/workforce"
              className="text-caption font-semibold text-action-primary transition-colors duration-150 hover:text-action-primary-hover"
            >
              What each agent does, and what it asks you first →
            </Link>
          </SectionIntro>
          <Grid cols={4}>
            {agents.map((agent) => (
              <Stack key={agent.tag} gap="within" className="border-t border-border-strong pt-within">
                <Text role="eyebrow" tone="muted">
                  {agent.tag}
                </Text>
                <Heading level={3} role="heading">
                  {agent.name}
                </Heading>
                <Text role="caption">{agent.owns}</Text>
                <Text role="caption" tone="primary">
                  Asks you: {agent.asks.charAt(0).toLowerCase() + agent.asks.slice(1)}
                </Text>
              </Stack>
            ))}
          </Grid>
        </Stack>
      </Container>
    </Section>
  );
}
