import { Trans, useLingui } from '@lingui/react/macro';
import { useState } from 'react';
import { label, textInput } from '../../components/styles';
import { CollapsibleSection } from './CollapsibleSection';
import { Select } from '../../components/Select';

const LICENSES = ['CC-BY-4.0', 'CC-BY-SA-4.0', 'CC0-1.0', 'MIT', 'OGL-1.0a'];
const OTHER = 'other';

export interface Meta {
  name: string;
  version: string;
  author: string;
  license: string;
}

interface SystemMetaFieldsProps {
  meta: Meta;
  onChange: (changes: Partial<Meta>) => void;
}

/** Name, and the version, author and license shared with the system. */
export function SystemMetaFields({ meta, onChange }: SystemMetaFieldsProps) {
  const { t } = useLingui();
  const [otherLicense, setOtherLicense] = useState(!LICENSES.includes(meta.license));

  function chooseLicense(value: string) {
    setOtherLicense(value === OTHER);
    if (value !== OTHER) onChange({ license: value });
    else if (LICENSES.includes(meta.license)) onChange({ license: '' });
  }

  return (
    <>
      <Labelled id="system-name" text={t`Name`}>
        <input
          id="system-name"
          className={textInput}
          value={meta.name}
          onChange={(e) => onChange({ name: e.target.value })}
        />
      </Labelled>
      <CollapsibleSection id="sharing" title={<Trans>Sharing details</Trans>} hasProblems={false}>
        <div className="grid grid-cols-[repeat(auto-fit,minmax(10.5rem,1fr))] gap-3">
          <Labelled id="system-version" text={t`Version`}>
            <input
              id="system-version"
              className={`${textInput} font-num`}
              value={meta.version}
              onChange={(e) => onChange({ version: e.target.value })}
            />
          </Labelled>
          <Labelled id="system-author" text={t`Author`}>
            <input
              id="system-author"
              className={textInput}
              value={meta.author}
              onChange={(e) => onChange({ author: e.target.value })}
            />
          </Labelled>
          <Labelled id="system-license" text={t`License`}>
            <Select
              id="system-license"
              value={otherLicense ? OTHER : meta.license}
              onChange={chooseLicense}
              options={[
                ...LICENSES.map((id) => ({ value: id, label: id })),
                { value: OTHER, label: t`Other…` },
              ]}
            />
            {otherLicense && (
              <input
                aria-label={t`License identifier`}
                className={textInput}
                value={meta.license}
                onChange={(e) => onChange({ license: e.target.value })}
              />
            )}
          </Labelled>
        </div>
      </CollapsibleSection>
    </>
  );
}

function Labelled({ id, text, children }: { id: string; text: string; children: React.ReactNode }) {
  return (
    <div className="grid content-start gap-1">
      <label htmlFor={id} className={label}>
        {text}
      </label>
      {children}
    </div>
  );
}
