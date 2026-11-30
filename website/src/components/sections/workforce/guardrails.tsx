import { Container, Grid, Heading, Section, SectionIntro, Stack, Text } from '@/components/primitives';

const items = [
  {
    title: 'Approval cards',
    body: 'Every save, spend, send and publish waits in #approvals until you answer it. The runtime holds the change itself until you answer.',
  },
  {
    title: 'One company document',
    body: 'Positioning, messaging, buyers and the offer live in one file every agent reads. When you change the story, every agent changes with it.',
  },
  {
    title: 'A quality gate',
    body: 'A check fails any document with an unsourced figure, a dangling citation or a banned phrase. It exits with an error, so it cannot be skipped quietly.',
  },
  {
    title: 'Budgets you set',
    body: 'Runs bill your own Claude plan. You set a daily budget for each person and for scheduled jobs, and a cap on any single paid run.',
  },
];

export function WorkforceGuardrails() {
  return (
    <Section tone="sunken">
      <Container>
        <Stack gap="turn">
          <SectionIntro
            eyebrow="How do the agents avoid making things up?"
            heading="Four guardrails, built into the engine rather than asked of the model."
            lede="Every claim the team writes is tagged to a source, reasoned and labelled, or marked as an assumption to test. Anything less fails the gate before it reaches you."
          />
          <Grid cols={4}>
            {items.map((item) => (
              <Stack key={item.title} gap="within">
                <Heading level={3} role="heading">
                  {item.title}
                </Heading>
                <Text role="caption">{item.body}</Text>
              </Stack>
            ))}
          </Grid>
        </Stack>
      </Container>
    </Section>
  );
}
