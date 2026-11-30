import { Container, Grid, Heading, Section, Stack, Text } from '@/components/primitives';

export function AlternativesConcede() {
  return (
    <Section>
      <Container>
        <Grid cols={2} gap="turn">
          <Stack gap="between">
            <Heading level={2} role="title">
              Where we concede
            </Heading>
            <Text>
              On any single task a specialist wins today. A content tool writes copy for a fraction
              of what our engagement costs, and an outbound tool brings a contact database we do not
              have. If your only problem is one task, buy the tool built for it.
            </Text>
            <Text>
              If you want marketing handled with no involvement from you, hire an agency. The
              approval cards need an owner on your side.
            </Text>
          </Stack>
          <Stack gap="between">
            <Heading level={2} role="title">
              Where the comparison changes
            </Heading>
            <Text>
              The question changes from &ldquo;which tool is best at this task&rdquo; to &ldquo;who
              runs the whole function while I build the company&rdquo;. A stack of the best tools
              still needs someone to decide what to say, when and to whom, and to keep every channel
              telling one story. That is the job the agent team takes, with you approving what
              lands.
            </Text>
          </Stack>
        </Grid>
      </Container>
    </Section>
  );
}
