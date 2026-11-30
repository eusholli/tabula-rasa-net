import { Container, EvidenceTable, Section, SectionIntro, Stack } from '@/components/primitives';
import { ButtonLink } from '@/components/site/button';
import { PUBLIC_REPO } from '@/components/site/footer';

const rows = [
  { file: 'company.md', what: 'Positioning, messaging, the offer, buyers, who we refuse, and what we are testing, each test with the result that would stop it' },
  { file: 'research/tabula-rasa/company/source-ledger.md', what: 'Every source a claim cites, with its tier and the date it was read' },
  { file: 'research/tabula-rasa/company/decision-log.md', what: 'Every decision, why we made it, and what would reverse it' },
  { file: 'research/tabula-rasa/brand-kit/brand-contract.md', what: 'The voice, the visual direction, and the contrast ratios behind every colour' },
  { file: 'website/', what: 'This site, built with the website-builder skill and checked by the design and search gates' },
];

export function PublicRepository() {
  return (
    <Section>
      <Container>
        <Stack gap="turn">
          <SectionIntro
            eyebrow="The repository"
            heading="Read the work, not a case study about it."
            lede="Each file below was written with the engine’s skills and passes its gates. A design partner gets the same files for their own company, in their own repository."
          >
            <div>
              <ButtonLink href={PUBLIC_REPO} variant="quiet">
                Open the repository on GitHub
              </ButtonLink>
            </div>
          </SectionIntro>
          <EvidenceTable
            caption="Files in the public repository and what each one holds"
            columns={[
              { key: 'file', label: 'File' },
              { key: 'what', label: 'What it holds' },
            ]}
            rows={rows.map((r) => ({ ...r, file: <code className="font-mono text-caption">{r.file}</code> }))}
          />
        </Stack>
      </Container>
    </Section>
  );
}
