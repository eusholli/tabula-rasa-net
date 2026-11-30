import { Container, EvidenceTable, Section, SectionIntro, Stack } from '@/components/primitives';

const rows = [
  {
    who: 'You keep',
    what: 'Positioning, category, earned media, and every call about what the company says and to whom.',
  },
  {
    who: 'The team runs',
    what: 'Research and competitor watch, the company story’s upkeep, brand, the site and its search measurement, campaigns, content, and the weekly numbers.',
  },
  {
    who: 'Nobody does',
    what: 'Save, spend, send or publish without your approval. Each of those waits on an approval card in Slack.',
  },
];

export function ManifestoDivision() {
  return (
    <Section tone="sunken">
      <Container>
        <Stack gap="turn">
          <SectionIntro
            eyebrow="The division of labour"
            heading="Who does what in a Marketing Department of One."
          />
          <EvidenceTable
            caption="The split between the accountable human and the agent team"
            columns={[
              { key: 'who', label: 'Who' },
              { key: 'what', label: 'What' },
            ]}
            rows={rows}
          />
        </Stack>
      </Container>
    </Section>
  );
}
