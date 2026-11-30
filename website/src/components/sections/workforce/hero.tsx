import { Container, Heading, Section, Stack, Text } from '@/components/primitives';

export function WorkforceHero() {
  return (
    <Section rhythm="hero">
      <Container width="narrow">
        <Stack gap="between">
          <Text role="eyebrow" tone="muted">
            The agent team
          </Text>
          <Heading level={1} role="display">
            Eight marketing agents that ask before they act.
          </Heading>
          <Text role="lede">
            Each agent owns one area of a marketing department and works in your Slack. Some jobs
            run on a schedule you set; the rest start when you ask. Whatever an agent finds or
            makes, it raises an approval card before anything is saved, spent, sent or published.
          </Text>
        </Stack>
      </Container>
    </Section>
  );
}
