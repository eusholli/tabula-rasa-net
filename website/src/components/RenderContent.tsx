import { DocumentRenderer, type DocumentRendererProps } from '@keystatic/core/renderer';
import {
  HeroBlock,
  PillarsBlock,
  FeatureGridBlock,
  ComparisonTableBlock,
  CtaBlock,
  TestimonialBlock,
  FaqBlock,
  TechSpecBlock,
  StatHighlightBlock,
  StatTrioBlock,
  AnswerSnippetBlock,
  CalloutBlock,
} from '@/blocks';
import { SectionHeadingLinker } from './SectionHeadingLinker';

function buildComponentBlocks(
  showAgentPanel: boolean,
): DocumentRendererProps['componentBlocks'] {
  return {
    hero: (props) => <HeroBlock {...props} transparent showAgentPanel={showAgentPanel} />,
    pillars: (props) => <PillarsBlock {...props} />,
    featureGrid: (props) => <FeatureGridBlock {...props} />,
    comparisonTable: (props) => <ComparisonTableBlock {...props} />,
    cta: (props) => <CtaBlock {...props} />,
    testimonial: (props) => <TestimonialBlock {...props} />,
    faq: (props) => <FaqBlock {...props} />,
    techSpec: (props) => <TechSpecBlock {...props} />,
    statHighlight: (props) => <StatHighlightBlock {...props} />,
    statTrio: (props) => <StatTrioBlock {...props} />,
    answerSnippet: (props) => <AnswerSnippetBlock {...props} />,
    callout: (props) => <CalloutBlock {...props} />,
  };
}

export function RenderContent({
  document,
  pageType,
}: {
  document: DocumentRendererProps['document'];
  pageType?: string;
}) {
  const componentBlocks = buildComponentBlocks(pageType === 'home');
  return (
    <div className="prose-content">
      <SectionHeadingLinker />
      <DocumentRenderer document={document} componentBlocks={componentBlocks} />
    </div>
  );
}
