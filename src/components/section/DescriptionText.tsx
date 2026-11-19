import type { Doc } from '../../features/entities/types';
import { docToText } from '../../features/entities/doc';

/** A description as paragraphs; empty lines are dropped. */
export function DescriptionText({ doc }: { doc: Doc | null }) {
  const lines = docToText(doc)
    .split('\n')
    .filter((line) => line.trim() !== '');
  return (
    <div className="flex flex-col gap-3 leading-relaxed">
      {lines.map((line, i) => (
        <p key={i}>{line}</p>
      ))}
    </div>
  );
}
