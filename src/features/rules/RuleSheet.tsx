import { RichText } from '../../editor/RichText';
import type { Entity } from '../entities/types';

export function RuleSheet({ rule }: { rule: Entity }) {
  return <RichText doc={rule.body} />;
}
