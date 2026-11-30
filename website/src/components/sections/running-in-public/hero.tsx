import { Container, Heading, Section, Stack, Text } from '@/components/primitives';

export function PublicHero() {
  return (
    <Section rhythm="hero">
      <Container width="narrow">
        <Stack gap="between">
          <Text role="eyebrow" tone="muted">
            Running in public
          </Text>
          <Heading level={1} role="display">
            Our own marketing runs on the engine we sell.
          </Heading>
          <Text role="lede">
            Tabula Rasa is marketed with the engine a design partner gets: the same skills, the same
            company document and the same quality gates. The company document, its sources, every decision and this site
            live in a public repository, so you can check how the work is done before you ask us
            to do it for you.
          </Text>
        </Stack>
      </Container>
    </Section>
  );
}
