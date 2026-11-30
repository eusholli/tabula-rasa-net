import { Container, Heading, Section, Stack, Text } from '@/components/primitives';

export function AlternativesHero() {
  return (
    <Section rhythm="hero">
      <Container width="narrow">
        <Stack gap="between">
          <Text role="eyebrow" tone="muted">
            Alternatives
          </Text>
          <Heading level={1} role="display">
            AI marketing tools, a fractional CMO, a first hire, or the department
          </Heading>
          <Text role="lede">
            A specialist tool beats us on any single task, and a good fractional CMO brings lessons
            from many clients. We are not built to win a feature comparison. We are built to give a
            founder the whole marketing function, run by an agent team that asks before it acts,
            before they would otherwise hire.
          </Text>
        </Stack>
      </Container>
    </Section>
  );
}
