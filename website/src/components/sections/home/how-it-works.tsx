import { Container, Grid, Heading, Section, SectionIntro, Stack, Text } from '@/components/primitives';

const steps = [
  {
    where: '#hq',
    title: 'You ask in Slack',
    body: 'Write to the team the way you would write to a colleague. The right agent picks it up and says what it will do.',
  },
  {
    where: 'schedule',
    title: 'Set jobs run on time',
    body: 'A radar on weekday mornings, an engine check on Mondays, the week in numbers on Fridays. You choose the hours and the budget.',
  },
  {
    where: '#approvals',
    title: 'You approve what lands',
    body: 'Before an agent saves, spends, sends or publishes, it raises an approval card. Approve it, change it or turn it down.',
  },
  {
    where: 'panel',
    title: 'You see the whole department',
    body: 'A control panel shows what ran, what it cost, how the numbers moved, and what is waiting on you.',
  },
];

export function HomeHowItWorks() {
  return (
    <Section tone="sunken">
      <Container>
        <Stack gap="turn">
          <SectionIntro
            eyebrow="How you work with it"
            heading="Your judgment. Their work. One approval in between."
            lede="The team lives where you already work. You keep positioning, category and earned media; the agents do the rest and stop at every point where something would change."
          />
          <Grid cols={4}>
            {steps.map((step) => (
              <Stack
                key={step.title}
                gap="within"
                className="rounded-panel border border-border-subtle bg-surface-raised p-between"
              >
                <Text role="eyebrow" className="text-action-primary">
                  {step.where}
                </Text>
                <Heading level={3} role="heading">
                  {step.title}
                </Heading>
                <Text role="caption">{step.body}</Text>
              </Stack>
            ))}
          </Grid>
        </Stack>
      </Container>
    </Section>
  );
}
