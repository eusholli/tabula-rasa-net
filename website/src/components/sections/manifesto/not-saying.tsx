import { Container, Section, SectionIntro } from '@/components/primitives';

export function ManifestoNotSaying() {
  return (
    <Section>
      <Container>
        <SectionIntro
          eyebrow="What we are not saying"
          heading="Not autonomous. Not a replacement for your judgment."
          lede="The team runs set jobs on a schedule you choose, and anything that would change your company waits for you. It replaces the organization you would otherwise hire to execute your judgment, never the judgment itself."
        />
      </Container>
    </Section>
  );
}
