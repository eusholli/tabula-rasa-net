import { Container, Grid, Heading, Section, SectionIntro, Stack, Text } from '@/components/primitives';

const columns = [
  {
    title: 'You bring',
    items: [
      'A Slack workspace, where the team works and asks',
      'A Claude plan, which the team’s runs bill to',
      'An owner who makes the final calls and answers the cards',
    ],
  },
  {
    title: 'We set up',
    items: [
      'The eight agents, their channels and their schedule',
      'Your company document, brand contract and source ledgers',
      'The control panel, and the gates every document passes',
    ],
  },
  {
    title: 'We work together on',
    items: [
      'Positioning and category, with a Tabula Rasa advisor',
      'What the team should run next, and what to stop',
      'What the engine needs, which ships to every deployment',
    ],
  },
];

export function EngagementSplit() {
  return (
    <Section tone="sunken">
      <Container>
        <Stack gap="turn">
          <SectionIntro eyebrow="What it takes" heading="What you bring, what we run, what we decide together." />
          <Grid cols={3}>
            {columns.map((col) => (
              <Stack key={col.title} gap="within">
                <Heading level={3} role="heading">
                  {col.title}
                </Heading>
                <ul className="flex flex-col gap-within">
                  {col.items.map((item) => (
                    <li key={item} className="border-t border-border-subtle pt-within">
                      <Text role="caption">{item}</Text>
                    </li>
                  ))}
                </ul>
              </Stack>
            ))}
          </Grid>
        </Stack>
      </Container>
    </Section>
  );
}
