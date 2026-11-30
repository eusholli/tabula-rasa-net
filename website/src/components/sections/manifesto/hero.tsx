import { Container, Heading, Section, Stack, Text } from '@/components/primitives';

export function ManifestoHero() {
  return (
    <Section rhythm="hero">
      <Container width="narrow">
        <Stack gap="between">
          <Text role="eyebrow" tone="muted">
            The Manifesto
          </Text>
          <Heading level={1} role="display">
            The Marketing Department of One
          </Heading>
          <Text role="lede">
            One accountable human and a team of eight marketing agents, forward-deployed inside the
            company over one shared memory. Positioning, category and earned media stay with the
            human. The agents run the rest, and nothing is saved, spent, sent or published until
            the human approves it.
          </Text>
        </Stack>
      </Container>
    </Section>
  );
}
