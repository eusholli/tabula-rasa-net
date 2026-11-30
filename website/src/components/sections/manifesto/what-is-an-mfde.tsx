import { Container, Section, SectionIntro } from '@/components/primitives';

export function ManifestoMfde() {
  return (
    <Section tone="sunken" rhythm="compact">
      <Container>
        <SectionIntro
          eyebrow="Definition"
          heading="What is a Marketing Forward Deployed Engineer (M-FDE)?"
          lede="An M-FDE is an AI agent deployed inside a company to run part of its marketing, the way forward deployed engineers sit inside customers to make software work. Tabula Rasa deploys eight of them as one team in the company's Slack. They research, write, build and measure; one accountable human approves what lands."
        />
      </Container>
    </Section>
  );
}
