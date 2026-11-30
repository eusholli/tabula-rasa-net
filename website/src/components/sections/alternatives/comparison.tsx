import { Container, EvidenceTable, Section, SectionIntro, Stack } from '@/components/primitives';

const rows = [
  {
    axis: 'What you get',
    us: 'Eight agents running the whole function, plus an advisor',
    tools: 'One task per tool: content, outbound or CRM',
    cmo: 'A senior person’s time, a few days a month',
    hire: 'One person, who builds the rest over months',
  },
  {
    axis: 'Who operates it',
    us: 'The team, under your approval cards',
    tools: 'You, or the hire you make to run them',
    cmo: 'The CMO directs; someone still executes',
    hire: 'The hire',
  },
  {
    axis: 'Where the playbook lives',
    us: 'In the company document, skills and decision log you keep',
    tools: 'Spread across each tool’s settings',
    cmo: 'In the person, and it leaves with them',
    hire: 'In the person, and it leaves with them',
  },
  {
    axis: 'Pricing shape',
    us: 'An engagement against the org it replaces; runs on your Claude plan',
    tools: 'Per seat, per contact or per credit',
    cmo: 'A monthly retainer',
    hire: 'Salary, plus the tools they buy',
  },
  {
    axis: 'Where it wins',
    us: 'Breadth, speed and a record you can audit',
    tools: 'Depth on its one task',
    cmo: 'Experience across many companies',
    hire: 'Relationships and earned media',
  },
];

export function AlternativesComparison() {
  return (
    <Section tone="sunken">
      <Container>
        <Stack gap="turn">
          <SectionIntro
            eyebrow="Side by side"
            heading="Four ways to run marketing at a young B2B company."
          />
          <EvidenceTable
            caption="Tabula Rasa against the alternatives a founder usually weighs"
            columns={[
              { key: 'axis', label: '' },
              { key: 'us', label: 'Tabula Rasa' },
              { key: 'tools', label: 'AI marketing tools' },
              { key: 'cmo', label: 'Fractional CMO or agency' },
              { key: 'hire', label: 'First marketing hire' },
            ]}
            rows={rows}
          />
        </Stack>
      </Container>
    </Section>
  );
}
