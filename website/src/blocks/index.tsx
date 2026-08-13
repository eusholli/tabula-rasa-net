import {
  FiLayers,
  FiUsers,
  FiShield,
  FiCpu,
  FiTarget,
  FiZap,
  FiBook,
  FiSearch,
  FiArrowRight,
} from 'react-icons/fi';
import type { IconType } from 'react-icons';
import Link from 'next/link';
import { OrgChartToAgentsPanel } from '@/components/OrgChartToAgentsPanel';
import { Container } from '@/components/Container';
import { Section } from '@/components/Section';
import { CtaTrigger } from '@/components/CtaTrigger';

const ICON_MAP: Record<string, IconType> = {
  layers: FiLayers,
  users: FiUsers,
  shield: FiShield,
  cpu: FiCpu,
  target: FiTarget,
  zap: FiZap,
  book: FiBook,
  search: FiSearch,
};

export function HeroBlock({
  heading,
  definition,
  secondParagraph,
  ctaLabel,
  ctaHref,
  transparent,
  showAgentPanel,
}: {
  heading: string;
  definition: string;
  secondParagraph?: string;
  ctaLabel: string;
  ctaHref: string;
  transparent?: boolean;
  showAgentPanel?: boolean;
}) {
  if (showAgentPanel) {
    return (
      <Section
        spacing="lg"
        className={`border-b-2 border-neutral-400 ${transparent ? '' : 'bg-panel'}`}
      >
        <Container className="grid items-center gap-12 lg:grid-cols-[3fr_2fr]">
          <div>
            <h1 className="text-h1 md:text-display font-medium tracking-tight text-ink">
              {heading}
            </h1>
            <p className="mt-6 max-w-2xl text-body-lg text-neutral-600">{definition}</p>
            {secondParagraph && (
              <p className="mt-4 max-w-2xl text-body-lg text-neutral-600">{secondParagraph}</p>
            )}
            <CtaTrigger
              href={ctaHref}
              label={ctaLabel}
              className="cta-link mt-10 inline-block rounded-md bg-primary px-8 py-3 text-sm font-semibold transition-colors hover:bg-ink"
            />
          </div>
          <OrgChartToAgentsPanel />
        </Container>
      </Section>
    );
  }

  return (
    <Section
      spacing="lg"
      className={`border-b-2 border-neutral-400 ${transparent ? '' : 'bg-panel'}`}
    >
      <div className="mx-auto max-w-4xl px-6 text-center">
        <h1 className="text-h1 md:text-display font-medium tracking-tight text-ink">{heading}</h1>
        <p className="mx-auto mt-6 max-w-2xl text-body-lg text-neutral-600">{definition}</p>
        {secondParagraph && (
          <p className="mx-auto mt-4 max-w-2xl text-body-lg text-neutral-600">
            {secondParagraph}
          </p>
        )}
        <CtaTrigger
          href={ctaHref}
          label={ctaLabel}
          className="cta-link mt-10 inline-block rounded-md bg-primary px-8 py-3 text-sm font-semibold transition-colors hover:bg-ink"
        />
      </div>
    </Section>
  );
}

export function PillarsBlock({ items }: { items: { title: string; body: string }[] }) {
  return (
    <Section spacing="md">
      <Container className="grid gap-8 md:grid-cols-3">
        {items.map((item, i) => (
          <div key={item.title + i} className="border-t-2 border-primary pt-4">
            <h3 className="text-h3 font-medium text-ink">{item.title}</h3>
            <p className="mt-2 text-body text-neutral-600">{item.body}</p>
          </div>
        ))}
      </Container>
    </Section>
  );
}

export function FeatureGridBlock({
  title,
  items,
  linkText,
  linkHref,
}: {
  title?: string;
  items: { icon: string; title: string; body: string }[];
  linkText?: string;
  linkHref?: string;
}) {
  return (
    <Section spacing="md" className={`border-y-2 border-ink bg-panel ${title ? '!pt-8' : ''}`}>
      <Container>
        {title ? (
          <h2 className="mb-14 text-center text-h2 font-medium text-ink">{title}</h2>
        ) : null}
        <div className="flex flex-wrap justify-center gap-6">
          {items.map((item, i) => {
            const Icon = ICON_MAP[item.icon] ?? FiLayers;
            return (
              <div
                key={item.title + i}
                className="w-full rounded-md border-2 border-ink bg-panel p-6 transition-colors hover:border-primary sm:basis-[calc(50%-0.75rem)] lg:basis-[calc(25%-1.125rem)]"
              >
                <Icon className="h-6 w-6 text-primary" aria-hidden />
                <h3 className="mt-4 text-h3 font-medium text-ink">{item.title}</h3>
                <p className="mt-2 text-small text-neutral-600">{item.body}</p>
              </div>
            );
          })}
        </div>
        {linkText && linkHref ? (
          <div className="mt-10 text-center">
            <Link
              href={linkHref}
              className="inline-flex items-center gap-2 font-mono-data text-small uppercase tracking-wide text-primary transition-colors hover:text-ink"
            >
              {linkText}
              <FiArrowRight aria-hidden />
            </Link>
          </div>
        ) : null}
      </Container>
    </Section>
  );
}

export function ComparisonTableBlock({
  alternativeLabel,
  rows,
}: {
  alternativeLabel: string;
  rows: { axis: string; tabulaRasa: string; alternative: string }[];
}) {
  return (
    <Section spacing="md">
      <Container className="overflow-x-auto">
        <table className="w-full border-collapse text-left text-small">
          <thead>
            <tr className="border-b-2 border-ink">
              <th className="py-3 pr-4 font-mono-data text-micro uppercase text-neutral-600">
                Axis
              </th>
              <th className="py-3 pr-4 font-medium text-primary">Tabula Rasa</th>
              <th className="py-3 font-medium text-neutral-600">{alternativeLabel}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row, i) => (
              <tr key={row.axis + i} className="border-b border-neutral-400">
                <td className="py-4 pr-4 font-mono-data text-micro text-neutral-600">
                  {row.axis}
                </td>
                <td className="py-4 pr-4 text-ink">{row.tabulaRasa}</td>
                <td className="py-4 text-neutral-600">{row.alternative}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Container>
    </Section>
  );
}

export function CtaBlock({
  heading,
  body,
  buttonLabel,
  buttonHref,
}: {
  heading: string;
  body: string;
  buttonLabel: string;
  buttonHref: string;
}) {
  return (
    <Section spacing="md" className="border-y-2 border-ink bg-neutral-100">
      <Container size="narrow" className="text-center">
        <h2 className="text-h2 font-medium text-ink">{heading}</h2>
        <p className="mt-4 text-body text-neutral-600">{body}</p>
        <CtaTrigger
          href={buttonHref}
          label={buttonLabel}
          className="mt-8 inline-block rounded-md bg-secondary px-8 py-3 text-sm font-semibold text-ink transition-colors hover:bg-ink hover:text-panel"
        />
      </Container>
    </Section>
  );
}

export function TestimonialBlock({
  quote,
  attribution,
  role,
}: {
  quote: string;
  attribution: string;
  role: string;
}) {
  return (
    <Section spacing="md">
      <Container size="narrow">
        <blockquote className="border-l-2 border-secondary pl-6">
          <p className="text-h3 text-ink">&ldquo;{quote}&rdquo;</p>
          <footer className="mt-4 text-small text-neutral-600">
            <span className="font-medium text-ink">{attribution}</span>
            {role ? <span>, {role}</span> : null}
          </footer>
        </blockquote>
      </Container>
    </Section>
  );
}

export function FaqBlock({ items }: { items: { question: string; answer: string }[] }) {
  return (
    <Section spacing="md" className="border-y-2 border-ink bg-panel">
      <Container size="narrow">
        {items.map((item, i) => (
          <details key={item.question + i} className="border-b-2 border-neutral-400 py-4">
            <summary className="cursor-pointer font-medium text-ink">{item.question}</summary>
            <p className="mt-3 text-small text-neutral-600">{item.answer}</p>
          </details>
        ))}
      </Container>
    </Section>
  );
}

export function TechSpecBlock({
  functionName,
  protocolStandard,
  displayAs,
  specs,
}: {
  functionName: string;
  protocolStandard: string;
  displayAs: string;
  specs: { label: string; value: string }[];
}) {
  return (
    <Section spacing="md">
      <Container size="narrow">
        <div className="rounded-md border-2 border-ink bg-panel p-8">
          {protocolStandard ? (
            <p className="font-mono-data text-micro uppercase text-primary">{protocolStandard}</p>
          ) : null}
          <h3 className="mt-2 text-h2 font-medium text-ink">{functionName}</h3>
          {displayAs === 'table' ? (
            <table className="mt-6 w-full text-left text-small">
              <tbody>
                {specs.map((spec, i) => (
                  <tr key={spec.label + i} className="border-b border-neutral-400">
                    <td className="py-2 pr-4 font-mono-data text-neutral-600">{spec.label}</td>
                    <td className="py-2 text-ink">{spec.value}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <dl className="mt-6 space-y-3 text-small">
              {specs.map((spec, i) => (
                <div key={spec.label + i}>
                  <dt className="font-mono-data text-micro uppercase text-neutral-600">
                    {spec.label}
                  </dt>
                  <dd className="mt-1 text-ink">{spec.value}</dd>
                </div>
              ))}
            </dl>
          )}
        </div>
      </Container>
    </Section>
  );
}

export function StatHighlightBlock({
  primaryMetric,
  descriptor,
  context,
  sourceLabel,
}: {
  primaryMetric: string;
  descriptor: string;
  context: string;
  sourceLabel: string;
}) {
  return (
    <Section spacing="sm">
      <Container size="narrow">
        <div className="rounded-md border-2 border-ink bg-panel p-8 text-center">
          <p className="font-mono-data text-6xl font-bold text-primary">{primaryMetric}</p>
          <p className="mt-3 text-body-lg font-medium text-ink">{descriptor}</p>
          <p className="mt-3 text-small text-neutral-600">{context}</p>
          {sourceLabel ? (
            <p className="mt-4 font-mono-data text-micro uppercase text-neutral-600">
              {sourceLabel}
            </p>
          ) : null}
        </div>
      </Container>
    </Section>
  );
}

export function StatTrioBlock({
  title,
  items,
  caption,
  linkText,
  linkHref,
}: {
  title?: string;
  items: { value: string; label: string }[];
  caption: string;
  linkText?: string;
  linkHref?: string;
}) {
  return (
    <Section spacing="sm" className={`border-t-2 border-ink ${title ? '!pt-6' : ''}`}>
      <Container size="narrow">
        {title ? (
          <h2 className="mb-10 text-center text-h2 font-medium text-ink">{title}</h2>
        ) : null}
        <div className="rounded-md border-2 border-ink bg-panel">
          <div className="grid grid-cols-1 divide-y-2 divide-neutral-300 sm:grid-cols-3 sm:divide-x-2 sm:divide-y-0">
            {items.map((item, i) => (
              <div key={item.label + i} className="p-6 text-center sm:p-8">
                <p className="font-mono-data text-5xl font-bold text-primary">{item.value}</p>
                <p className="mt-2 text-small font-medium text-ink">{item.label}</p>
              </div>
            ))}
          </div>
          {caption ? (
            <p className="border-t-2 border-neutral-300 p-4 text-center text-small text-neutral-600">
              {caption}
            </p>
          ) : null}
        </div>
        {linkText && linkHref ? (
          <div className="mt-8 text-center">
            <Link
              href={linkHref}
              className="inline-flex items-center gap-2 font-mono-data text-small uppercase tracking-wide text-primary transition-colors hover:text-ink"
            >
              {linkText}
              <FiArrowRight aria-hidden />
            </Link>
          </div>
        ) : null}
      </Container>
    </Section>
  );
}

export function CalloutBlock({ label, body }: { label: string; body: string }) {
  return (
    <Section spacing="sm">
      <Container size="narrow">
        <div className="rounded-md border-2 border-secondary/40 bg-secondary/5 p-6">
          <p className="font-mono-data text-micro uppercase text-secondary">{label}</p>
          <p className="mt-3 text-ink">{body}</p>
        </div>
      </Container>
    </Section>
  );
}

export function AnswerSnippetBlock({
  userQuery,
  directAnswer,
}: {
  userQuery: string;
  directAnswer: string;
}) {
  return (
    <Section spacing="sm">
      <Container size="narrow">
        <div className="rounded-md border-2 border-primary/40 bg-primary/5 p-6">
          <p className="font-mono-data text-micro uppercase text-primary">{userQuery}</p>
          <p className="mt-3 text-ink">{directAnswer}</p>
        </div>
      </Container>
    </Section>
  );
}
