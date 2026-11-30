import { Container, Grid, Heading, Section, SectionIntro, Stack, Text } from '@/components/primitives';

const pillars = [
  {
    title: 'The whole department, not another tool',
    body: 'Research, the company story, brand, the website and AI-search measurement, campaigns, content and reporting, on one engine and one memory. You do not assemble, integrate or manage a stack.',
    concede: 'On any single task a specialist wins today. We win the org chart, not the task.',
  },
  {
    title: 'Your judgment, our workforce',
    body: 'Positioning, category and earned media stay with you. The approval gate sits in the runtime: every save, spend, send and publish waits for your card, and every decision lands in a log with what would reverse it.',
    concede: 'If you want zero involvement, hire an agency. We are the wrong fit.',
  },
  {
    title: 'A playbook that compounds, and that you can audit',
    body: 'Best practice lives in maintained skills, and every improvement ships to every deployment. Every claim is tagged to a source, and a quality gate fails any document that cannot show one.',
    concede: 'An agency carries lessons from dozens of clients. Our loop has to earn that.',
  },
];

export function HomePillars() {
  return (
    <Section tone="sunken">
      <Container>
        <Stack gap="turn">
          <SectionIntro
            eyebrow="Why a department"
            heading="Three things a stack of tools cannot give you."
          />
          <Grid cols={3}>
            {pillars.map((p) => (
              <Stack key={p.title} gap="within">
                <Heading level={3} role="heading">
                  {p.title}
                </Heading>
                <Text>{p.body}</Text>
                <Text role="caption" className="border-l-2 border-border-strong pl-within">
                  Where we concede: {p.concede}
                </Text>
              </Stack>
            ))}
          </Grid>
        </Stack>
      </Container>
    </Section>
  );
}
