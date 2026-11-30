import { Container, EvidenceTable, Section, SectionIntro, Stack } from '@/components/primitives';

const rows = [
  { when: 'Weekdays, 07:00', agent: 'Intelligence', job: 'The radar: what competitors and buyers did, and which agent should act on each finding', after: 'A summary in Slack' },
  { when: 'Mondays, 07:30', agent: 'Operations', job: 'The engine check: what drifted, and what needs a decision', after: 'A line in the team log' },
  { when: 'Fridays, 16:00', agent: 'Performance', job: 'The week in numbers: site, search and posts against what you are testing', after: 'A summary in Slack' },
  { when: 'When you ask', agent: 'Any agent', job: 'Anything in its area, from a message in #hq', after: 'An approval card for each change' },
];

export function WorkforceWeek() {
  return (
    <Section>
      <Container>
        <Stack gap="turn">
          <SectionIntro
            eyebrow="A week with the team"
            heading="The default schedule. You change the hours, the jobs and the budget."
            lede="Scheduled jobs report what they found. None of them changes your company on its own: a finding that would change something comes back to you as a card."
          />
          <EvidenceTable
            caption="The team's default weekly schedule, in your company's timezone"
            columns={[
              { key: 'when', label: 'When' },
              { key: 'agent', label: 'Agent' },
              { key: 'job', label: 'Job' },
              { key: 'after', label: 'What you get' },
            ]}
            rows={rows}
          />
        </Stack>
      </Container>
    </Section>
  );
}
