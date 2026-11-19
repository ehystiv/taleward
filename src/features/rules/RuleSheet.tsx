import { DescriptionText } from '../../components/section/DescriptionText';
import type { Entity } from '../entities/types';

export function RuleSheet({ rule }: { rule: Entity }) {
  return <DescriptionText doc={rule.body} />;
}
