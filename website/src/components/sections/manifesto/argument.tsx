import { Container, Heading, Prose, Section, Stack } from '@/components/primitives';

export function ManifestoArgument() {
  return (
    <Section>
      <Container>
        <Prose>
          <Stack gap="turn">
            <Stack gap="between">
              <Heading level={2}>The problem is not unproductive marketers</Heading>
              <p>
                A new company does not fail at marketing because the founder writes bad copy at
                night. It fails because a marketing organization cannot be hired at the speed the
                company now ships. AI collapsed the cost of building software, so every category
                fills with credible alternatives fast, and the buyer&rsquo;s question changes from
                &ldquo;which of these can do the job&rdquo; to &ldquo;which one do I
                remember&rdquo;.
              </p>
              <p>
                The first marketing hire takes months to find, longer to ramp, and leaves with the
                playbook in their head. Every AI marketing vendor sells tools for a team, and their
                pricing depends on the team existing: seats, hubs, licences. None of them can say
                the team itself is the cost problem, because the team is their revenue.
              </p>
            </Stack>
            <Stack gap="between">
              <Heading level={2}>Two jobs, not one</Heading>
              <p>
                Marketing splits into two kinds of work. One kind can be written down, run by
                software and improved every time it runs: research, content, brand execution, the
                website, campaigns, AI-search measurement. The other stays human: positioning,
                category, and the endorsement of others, the coverage and word of mouth no software
                can manufacture.
              </p>
              <p>
                Codify the first kind as skills and the improvements stop living in one
                person&rsquo;s head. They live in the platform, and every gain ships to every
                deployment. The second kind stays the founder&rsquo;s job: decide what category to
                win, hold the position, earn the coverage no agent can ask for on your behalf.
              </p>
              <p>
                OpenAI and Anthropic forward-deploy engineers to make their models work inside
                customer companies. Palantir did the same with human engineers before them. We run
                the pattern in reverse: we forward-deploy the marketers, and the marketers are
                software.
              </p>
            </Stack>
          </Stack>
        </Prose>
      </Container>
    </Section>
  );
}
