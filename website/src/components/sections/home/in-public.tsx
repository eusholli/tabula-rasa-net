import { Container, Section, SectionIntro } from '@/components/primitives';
import { ButtonLink } from '@/components/site/button';

export function HomeInPublic() {
  return (
    <Section>
      <Container>
        <SectionIntro
          eyebrow="Running in public"
          heading="We run our own marketing on it, where you can read it."
          lede="This site, the company document behind it, the source ledger and every decision with what would reverse it sit in a public repository. The same engine and the same gates run them."
        >
          <div>
            <ButtonLink href="/running-in-public" variant="quiet">
              Read the repository
            </ButtonLink>
          </div>
        </SectionIntro>
      </Container>
    </Section>
  );
}
