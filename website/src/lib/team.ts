/*
 * The agent team as the site describes it. Read from .cline/agents/*.md and
 * control-panel/team/roster.example.yaml in the engine; company.md §1 and D13 decide the framing.
 */
export type Agent = {
  tag: string;
  name: string;
  owns: string;
  runs: string;
  asks: string;
};

export const agents: Agent[] = [
  {
    tag: 'CO',
    name: 'Company',
    owns: 'The company document: positioning, messaging, buyers, the offer, and who you refuse.',
    runs: 'On request, when the story needs a decision.',
    asks: 'Before any change to the company document.',
  },
  {
    tag: 'INTEL',
    name: 'Intelligence',
    owns: 'Competitors and buyers: the competitor file, battlecards, and what buyers are saying.',
    runs: 'A radar every weekday morning, naming which agent should act on each finding.',
    asks: 'Before any finding changes another document.',
  },
  {
    tag: 'BRAND',
    name: 'Brand',
    owns: 'Voice, look and the site’s design tokens, and whether what ships sounds like you.',
    runs: 'On request, and as a check on what the others ship.',
    asks: 'Before any change to the brand contract.',
  },
  {
    tag: 'WEB',
    name: 'Web',
    owns: 'The marketing site, and how it shows up in search and in AI answers.',
    runs: 'Weekly search reports and a monthly site audit, once the site is live.',
    asks: 'Before any change lands on the site.',
  },
  {
    tag: 'CAMP',
    name: 'Campaigns',
    owns: 'Launch bundles, social, press and analysts, email, and outbound.',
    runs: 'On request, from a brief you or another agent wrote.',
    asks: 'Before every send, every post and every spend.',
  },
  {
    tag: 'CONTENT',
    name: 'Content',
    owns: 'Pieces from the radar, pieces drawn from interviews with you, and short films.',
    runs: 'On request, often from a radar finding.',
    asks: 'Before anything is published.',
  },
  {
    tag: 'PERF',
    name: 'Performance',
    owns: 'The numbers: site, search and posts, read against what you are testing.',
    runs: 'The week in numbers, every Friday afternoon.',
    asks: 'Before any target changes.',
  },
  {
    tag: 'OPS',
    name: 'Operations',
    owns: 'The engine itself: explains every change and keeps its dependencies current.',
    runs: 'A hygiene check every Monday morning.',
    asks: 'Before any upgrade.',
  },
];
