import { config, fields, collection, singleton, component } from '@keystatic/core';

const iconOptions = [
  { label: 'Layers (whole department)', value: 'layers' },
  { label: 'Users (named roster)', value: 'users' },
  { label: 'Shield (quality gate)', value: 'shield' },
  { label: 'Cpu (agent workforce)', value: 'cpu' },
  { label: 'Target (positioning)', value: 'target' },
  { label: 'Zap (execution speed)', value: 'zap' },
  { label: 'Book (playbook / skills)', value: 'book' },
  { label: 'Search (AI-search measurement)', value: 'search' },
] as const;

const componentBlocks = {
  hero: component({
    label: 'Hero',
    schema: {
      heading: fields.text({ label: 'Heading' }),
      definition: fields.text({
        label: 'Definition (40-60 words, self-contained, quotable)',
        multiline: true,
        validation: { length: { min: 150, max: 420 } },
      }),
      secondParagraph: fields.text({
        label: 'Second paragraph (optional)',
        multiline: true,
      }),
      ctaLabel: fields.text({ label: 'CTA label' }),
      ctaHref: fields.text({ label: 'CTA href', defaultValue: '/engagement' }),
    },
    preview: (props) => (
      <div style={{ padding: 8, border: '1px solid #ccc' }}>
        <strong>Hero:</strong> {props.fields.heading.value || '(heading)'}
      </div>
    ),
  }),
  pillars: component({
    label: 'Pillars',
    schema: {
      items: fields.array(
        fields.object({
          title: fields.text({ label: 'Pillar title' }),
          body: fields.text({ label: 'Pillar body', multiline: true }),
        }),
        { label: 'Pillars', itemLabel: (props) => props.fields.title.value || 'Pillar' }
      ),
    },
    preview: (props) => (
      <div style={{ padding: 8, border: '1px solid #ccc' }}>
        <strong>Pillars:</strong> {props.fields.items.elements.length} item(s)
      </div>
    ),
  }),
  featureGrid: component({
    label: 'Feature grid',
    schema: {
      title: fields.text({ label: 'Section title (optional, renders inside the bordered panel)' }),
      items: fields.array(
        fields.object({
          icon: fields.select({ label: 'Icon', options: [...iconOptions], defaultValue: 'layers' }),
          title: fields.text({ label: 'Title' }),
          body: fields.text({ label: 'Body', multiline: true }),
        }),
        { label: 'Features', itemLabel: (props) => props.fields.title.value || 'Feature' }
      ),
      linkText: fields.text({ label: 'Link text (optional)' }),
      linkHref: fields.text({ label: 'Link href (optional)' }),
    },
    preview: (props) => (
      <div style={{ padding: 8, border: '1px solid #ccc' }}>
        <strong>Feature grid:</strong> {props.fields.items.elements.length} item(s)
      </div>
    ),
  }),
  comparisonTable: component({
    label: 'Comparison table',
    schema: {
      alternativeLabel: fields.text({ label: 'Alternative column label', defaultValue: 'A point-tool stack' }),
      rows: fields.array(
        fields.object({
          axis: fields.text({ label: 'Axis' }),
          tabulaRasa: fields.text({ label: 'Tabula Rasa', multiline: true }),
          alternative: fields.text({ label: 'Alternative', multiline: true }),
        }),
        { label: 'Rows', itemLabel: (props) => props.fields.axis.value || 'Row' }
      ),
    },
    preview: (props) => (
      <div style={{ padding: 8, border: '1px solid #ccc' }}>
        <strong>Comparison table:</strong> {props.fields.rows.elements.length} row(s)
      </div>
    ),
  }),
  cta: component({
    label: 'CTA',
    schema: {
      heading: fields.text({ label: 'Heading' }),
      body: fields.text({ label: 'Body', multiline: true }),
      buttonLabel: fields.text({ label: 'Button label' }),
      buttonHref: fields.text({ label: 'Button href', defaultValue: '/engagement' }),
    },
    preview: (props) => (
      <div style={{ padding: 8, border: '1px solid #ccc' }}>
        <strong>CTA:</strong> {props.fields.heading.value || '(heading)'}
      </div>
    ),
  }),
  testimonial: component({
    label: 'Testimonial',
    schema: {
      quote: fields.text({ label: 'Quote', multiline: true }),
      attribution: fields.text({ label: 'Attribution' }),
      role: fields.text({ label: 'Role / company' }),
    },
    preview: (props) => (
      <div style={{ padding: 8, border: '1px solid #ccc' }}>
        <strong>Testimonial:</strong> {props.fields.attribution.value || '(attribution)'}
      </div>
    ),
  }),
  faq: component({
    label: 'FAQ',
    schema: {
      items: fields.array(
        fields.object({
          question: fields.text({ label: 'Question' }),
          answer: fields.text({ label: 'Answer', multiline: true }),
        }),
        { label: 'Questions', itemLabel: (props) => props.fields.question.value || 'Question' }
      ),
    },
    preview: (props) => (
      <div style={{ padding: 8, border: '1px solid #ccc' }}>
        <strong>FAQ:</strong> {props.fields.items.elements.length} item(s)
      </div>
    ),
  }),
  techSpec: component({
    label: 'Tech spec block',
    schema: {
      functionName: fields.text({ label: 'Function name' }),
      protocolStandard: fields.text({ label: 'Protocol / standard (optional)' }),
      displayAs: fields.select({
        label: 'Display as',
        options: [
          { label: 'Definition list', value: 'definitionList' },
          { label: 'Table', value: 'table' },
        ],
        defaultValue: 'definitionList',
      }),
      specs: fields.array(
        fields.object({
          label: fields.text({ label: 'Label' }),
          value: fields.text({ label: 'Value' }),
        }),
        { label: 'Specs', itemLabel: (props) => props.fields.label.value || 'Spec' }
      ),
    },
    preview: (props) => (
      <div style={{ padding: 8, border: '1px solid #ccc' }}>
        <strong>Tech spec:</strong> {props.fields.functionName.value || '(function)'}
      </div>
    ),
  }),
  statHighlight: component({
    label: 'Stat highlight',
    schema: {
      primaryMetric: fields.text({ label: 'Primary metric' }),
      descriptor: fields.text({ label: 'Descriptor' }),
      context: fields.text({ label: 'Context', multiline: true }),
      sourceLabel: fields.text({ label: 'Source label' }),
    },
    preview: (props) => (
      <div style={{ padding: 8, border: '1px solid #ccc' }}>
        <strong>Stat highlight:</strong> {props.fields.primaryMetric.value || '(metric)'}
      </div>
    ),
  }),
  statTrio: component({
    label: 'Stat trio',
    schema: {
      title: fields.text({ label: 'Section title (optional, renders below the top rule)' }),
      items: fields.array(
        fields.object({
          value: fields.text({ label: 'Value (e.g. "1", "10", "0")' }),
          label: fields.text({ label: 'Label' }),
        }),
        { label: 'Stats', itemLabel: (props) => props.fields.value.value || 'Stat', validation: { length: { min: 3, max: 3 } } }
      ),
      caption: fields.text({ label: 'Caption (optional)', multiline: true }),
      linkText: fields.text({ label: 'Link text (optional)' }),
      linkHref: fields.text({ label: 'Link href (optional)' }),
    },
    preview: (props) => (
      <div style={{ padding: 8, border: '1px solid #ccc' }}>
        <strong>Stat trio:</strong> {props.fields.items.elements.length} item(s)
      </div>
    ),
  }),
  answerSnippet: component({
    label: 'Answer snippet (GEO)',
    schema: {
      userQuery: fields.text({ label: 'Buyer query' }),
      directAnswer: fields.text({
        label: 'Direct answer (40-60 words)',
        multiline: true,
        validation: { length: { min: 150, max: 420 } },
      }),
    },
    preview: (props) => (
      <div style={{ padding: 8, border: '1px solid #ccc' }}>
        <strong>Answer snippet:</strong> {props.fields.userQuery.value || '(query)'}
      </div>
    ),
  }),
  callout: component({
    label: 'Callout (honest admission)',
    schema: {
      label: fields.text({ label: 'Label (e.g. "Not yet")', defaultValue: 'Not yet' }),
      body: fields.text({ label: 'Body', multiline: true }),
    },
    preview: (props) => (
      <div style={{ padding: 8, border: '1px solid #ccc' }}>
        <strong>Callout:</strong> {props.fields.label.value || '(label)'}
      </div>
    ),
  }),
};

// NEXT_PUBLIC_ so this decision is identical in the server route handler and the client
// admin bundle — the private KEYSTATIC_* secrets below are never visible client-side, so
// branching storage.kind on their presence would let the client and server disagree.
const useGithubStorage = process.env.NEXT_PUBLIC_KEYSTATIC_GITHUB_MODE === 'true';

export default config({
  storage: useGithubStorage
    ? {
        kind: 'github',
        repo: { owner: 'eusholli', name: 'tabula-rasa-net' },
      }
    : { kind: 'local' },
  ui: {
    brand: { name: 'Tabula Rasa' },
  },
  collections: {
    pages: collection({
      label: 'Pages',
      slugField: 'title',
      path: 'content/pages/*',
      format: { contentField: 'content' },
      schema: {
        title: fields.slug({ name: { label: 'Title' } }),
        navLabel: fields.text({ label: 'Nav label (short)', description: 'Header/footer nav text, blank hides from nav' }),
        seo: fields.object({
          title: fields.text({ label: 'SEO title' }),
          description: fields.text({ label: 'SEO description', multiline: true }),
        }),
        pageType: fields.select({
          label: 'Page type (for JSON-LD)',
          options: [
            { label: 'Home', value: 'home' },
            { label: 'Definitional / POV', value: 'definitional' },
            { label: 'Standard', value: 'standard' },
          ],
          defaultValue: 'standard',
        }),
        content: fields.document({
          label: 'Content',
          formatting: {
            headingLevels: [2, 3, 4],
            inlineMarks: true,
            listTypes: true,
            alignment: true,
            blockTypes: true,
            softBreaks: true,
          },
          dividers: true,
          links: true,
          images: { directory: 'public/images/pages', publicPath: '/images/pages/' },
          componentBlocks,
        }),
      },
    }),
  },
  singletons: {
    siteSettings: singleton({
      label: 'Site settings',
      path: 'content/siteSettings',
      schema: {
        organization: fields.object(
          {
            legalName: fields.text({ label: 'Legal name', defaultValue: 'Tabula Rasa' }),
            url: fields.text({ label: 'URL', defaultValue: 'https://tabula-rasa.net' }),
            foundingDate: fields.text({ label: 'Founding date', defaultValue: '2026' }),
            sameAs: fields.array(fields.text({ label: 'Profile URL' }), {
              label: 'Same-as profile URLs',
              itemLabel: (props) => props.value || 'URL',
            }),
          },
          { label: 'Organization' }
        ),
        brand: fields.object(
          {
            wordmarkText: fields.text({ label: 'Wordmark text', defaultValue: 'TABULA RASA' }),
            tagText: fields.text({ label: 'Companion tag (optional)', defaultValue: 'M-FDE' }),
            primaryColor: fields.text({ label: 'Primary accent hex', defaultValue: '#2F5CFF' }),
            secondaryColor: fields.text({ label: 'Secondary accent hex', defaultValue: '#FF5A1F' }),
            inkColor: fields.text({ label: 'Ink hex', defaultValue: '#0B0E14' }),
          },
          { label: 'Brand' }
        ),
        header: fields.object(
          {
            ctaLabel: fields.text({ label: 'Header CTA label', defaultValue: 'Get early access' }),
            ctaHref: fields.text({ label: 'Header CTA href', defaultValue: '/engagement' }),
          },
          { label: 'Header' }
        ),
        footer: fields.object(
          {
            tagline: fields.text({
              label: 'Footer tagline',
              multiline: true,
              defaultValue: 'One accountable human. A forward-deployed workforce over one shared memory.',
            }),
            legalLine: fields.text({
              label: 'Footer legal line',
              defaultValue: '© 2026 Tabula Rasa. Every claim on this site traces to a source.',
            }),
          },
          { label: 'Footer' }
        ),
      },
    }),
  },
});
