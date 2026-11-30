import { Container, Heading, Section, Stack, Text } from '@/components/primitives';
import { ApplyButton } from '@/components/site/apply-button';

export function EngagementHero() {
  return (
    <Section rhythm="hero">
      <Container width="narrow">
        <Stack gap="between" className="items-start">
          <Text role="eyebrow" tone="muted">
            The design partnership
          </Text>
          <Heading level={1} role="display">
            Help shape the approach, before it hardens.
          </Heading>
          <Text role="lede">
            A design partnership puts the agent team in your own Slack and repository, with a
            Tabula Rasa advisor working positioning, category and messaging alongside you. You keep
            every judgment call. It is priced as an engagement against the organization it
            replaces, never per seat, and it starts with a conversation with the founder.
          </Text>
          <ApplyButton />
        </Stack>
      </Container>
    </Section>
  );
}
