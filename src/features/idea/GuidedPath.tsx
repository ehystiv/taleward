import { useLingui } from '@lingui/react/macro';
import { Check } from 'lucide-react';
import { useState } from 'react';
import { ErrorAlert } from '../../components/ErrorAlert';
import { useGuidedPath } from './api';
import { StepPanel } from './StepPanel';
import { steps } from './stepContent';

/** Seven steps, in any order; a check marks the ones that created entities still alive. */
export function GuidedPath() {
  const { t, i18n } = useLingui();
  const [index, setIndex] = useState(0);
  const { data, error } = useGuidedPath();
  if (error) return <ErrorAlert error={error} />;
  const view = data?.steps[index];
  if (!data || !view) return null;

  return (
    <div className="grid gap-6 md:grid-cols-[14rem_minmax(0,1fr)]">
      <ol aria-label={t`Steps`} className="flex flex-col gap-1">
        {steps.map((step, i) => (
          <li key={step.id}>
            <button
              type="button"
              aria-current={i === index ? 'step' : undefined}
              onClick={() => setIndex(i)}
              className="flex w-full items-center gap-3 rounded-sm border-l-2 border-transparent px-3 py-2 text-left hover:bg-active-bg aria-[current=step]:border-gold aria-[current=step]:bg-active-bg aria-[current=step]:text-gold-light"
            >
              <span aria-hidden="true" className="font-num text-text-muted">
                {i + 1}
              </span>
              <span className="min-w-0 flex-1">{i18n._(step.title)}</span>
              {data.steps[i]!.created.length > 0 && (
                <>
                  <Check aria-hidden="true" size={16} className="text-gold" />
                  <span className="sr-only">{t`Transferred`}</span>
                </>
              )}
            </button>
          </li>
        ))}
      </ol>
      <StepPanel key={index} index={index} view={view} />
    </div>
  );
}
