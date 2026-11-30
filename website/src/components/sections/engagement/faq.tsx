import { Container, Heading, Section, SectionIntro, Stack, Text } from '@/components/primitives';

export const faqs = [
  {
    q: 'What does early access mean?',
    a: 'You work directly with the founder while the approach is still being shaped, not through a support queue. What your marketing needs changes what the team does next, and first partners keep the terms they start on.',
  },
  {
    q: 'Will the output sound like my company?',
    a: 'The Brand agent builds a brand contract from your own material, or from a brief you set, and every agent writes against it. A change to that contract waits for your approval like everything else.',
  },
  {
    q: 'Who fixes it when an agent is wrong?',
    a: 'You see it before it lands: every save, spend, send and publish is an approval card you can change or turn down. The quality gate catches unsourced claims before a card reaches you, and our advisor works the judgment calls with you.',
  },
  {
    q: 'What does it cost against one hire?',
    a: 'We price the engagement against the marketing organization it replaces, never per seat. The team’s runs bill your own Claude plan, under daily budgets you set. Ask us for a number and we will work it through with you.',
  },
  {
    q: 'Who is it not for?',
    a: 'A team that already has marketers and wants tools, a buyer who wants marketing handled with no involvement, or an enterprise whose procurement a young vendor cannot pass. Each is better served elsewhere, and we will say who.',
  },
];

export function EngagementFaq() {
  return (
    <Section>
      <Container>
        <SectionIntro eyebrow="Questions" heading="What partners ask before they apply.">
          <dl className="flex flex-col gap-between">
            {faqs.map((f) => (
              <Stack key={f.q} gap="within" className="border-t border-border-subtle pt-between">
                <dt>
                  <Heading level={3} role="heading">
                    {f.q}
                  </Heading>
                </dt>
                <dd>
                  <Text>{f.a}</Text>
                </dd>
              </Stack>
            ))}
          </dl>
        </SectionIntro>
      </Container>
    </Section>
  );
}
