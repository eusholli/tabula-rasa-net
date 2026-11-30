import type { ReactNode } from 'react';
import { Container, Heading, Section, Stack, Text } from '@/components/primitives';
import { ApplyButton } from '@/components/site/apply-button';

/*
 * The page's one ask, and its one inverted region (brand-contract.md 5.3) and one use of
 * Ignition Amber (5.5). Every page closes on it.
 */
export function ClosingAsk({ heading, body }: { heading: ReactNode; body: ReactNode }) {
  return (
    <Section tone="contrast">
      <Container width="narrow">
        <Stack gap="between" className="items-start">
          <Heading level={2} role="title">
            {heading}
          </Heading>
          <Text role="lede">{body}</Text>
          <ApplyButton variant="ask">Apply for the design partnership</ApplyButton>
        </Stack>
      </Container>
    </Section>
  );
}
