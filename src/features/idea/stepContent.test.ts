import { emptyGuidedSteps } from '../../test/builders';
import { steps, toStep, toValues } from './stepContent';

describe('step content', () => {
  it.each(steps)('$id has at least five suggestion chips', ({ chips }) => {
    expect(chips.length).toBeGreaterThanOrEqual(5);
  });

  it.each(steps)('$id has its main and required fields among its fields', (step) => {
    const ids = step.groups.flatMap((g) => g.fields.map((f) => f.id));

    expect(ids).toContain(step.main);
    step.required.forEach((id) => expect(ids).toContain(id));
  });

  it.each(emptyGuidedSteps())('turns the $step step into form values and back', (data) => {
    expect(toStep(data.step, toValues(data))).toEqual(data);
  });
});
