import { Container, Section, SectionIntro } from '@/components/primitives';

export function AlternativesAnswer() {
  return (
    <Section tone="sunken" rhythm="compact">
      <Container>
        <SectionIntro
          eyebrow="In one answer"
          heading="What is the difference between an AI marketing tool and an AI marketing department?"
          lede="An AI marketing tool does one task, such as writing content or running outbound, and assumes a team exists to direct it. An AI marketing department runs the whole function: research, the company story, brand, the website, campaigns, content and reporting, under one accountable human who approves what lands. Tabula Rasa is the second."
        />
      </Container>
    </Section>
  );
}
