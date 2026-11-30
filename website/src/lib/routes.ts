/*
 * The route manifest: the only list of routes on the site. The header, the footer, sitemap.ts,
 * robots.ts and llms.txt read it. A route here is published; an unfinished page stays on a branch.
 * `serves` is "company" for a page that renders the one story to every buyer.
 */
export type Route = {
  path: string;
  label: string;
  purpose: string;
  serves: string;
  nav: boolean;
};

export const routes: Route[] = [
  {
    path: '/',
    label: 'Home',
    purpose:
      'Says what Tabula Rasa is in one screen: a team of eight marketing agents in your Slack that asks before it acts, under one accountable human.',
    serves: 'company',
    nav: false,
  },
  {
    path: '/manifesto',
    label: 'Manifesto',
    purpose:
      'Defines the Marketing Department of One and the M-FDE, and argues why marketing splits into work software can run and judgment it cannot.',
    serves: 'company',
    nav: true,
  },
  {
    path: '/workforce',
    label: 'The team',
    purpose:
      'Shows each of the eight agents: what it owns, what it runs on a schedule, and what it asks you before it acts.',
    serves: 'company',
    nav: true,
  },
  {
    path: '/running-in-public',
    label: 'Running in public',
    purpose:
      'Shows the control panel and repository Tabula Rasa runs its own marketing from, with dated screenshots and what each one shows.',
    serves: 'company',
    nav: true,
  },
  {
    path: '/alternatives',
    label: 'Alternatives',
    purpose:
      'Compares the agent team with a stack of AI marketing tools, a fractional CMO and a first hire, conceding where each wins.',
    serves: 'company',
    nav: true,
  },
  {
    path: '/engagement',
    label: 'Early access',
    purpose:
      'Explains the design partnership, what a partner brings and keeps, and takes an application.',
    serves: 'company',
    nav: true,
  },
];

export const navRoutes = routes.filter((r) => r.nav);

export function routeFor(path: string): Route {
  const route = routes.find((r) => r.path === path);
  if (!route) throw new Error(`No route ${path} in src/lib/routes.ts`);
  return route;
}
