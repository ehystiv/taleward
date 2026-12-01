import { useLingui } from '@lingui/react/macro';
import { useState } from 'react';
import { label, textInput } from '../../components/styles';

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

/** Name, version, author and license of the system. */
export function SystemMetaFields({ meta, onChange }: SystemMetaFieldsProps) {
  const { t } = useLingui();
  const [otherLicense, setOtherLicense] = useState(!LICENSES.includes(meta.license));

  function chooseLicense(value: string) {
    setOtherLicense(value === OTHER);
    if (value !== OTHER) onChange({ license: value });
    else if (LICENSES.includes(meta.license)) onChange({ license: '' });
  }

  return (
    <div className="grid grid-cols-[repeat(auto-fit,minmax(10.5rem,1fr))] gap-3">
      <Labelled id="system-name" text={t`Name`}>
        <input
          id="system-name"
          className={textInput}
          value={meta.name}
          onChange={(e) => onChange({ name: e.target.value })}
        />
      </Labelled>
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
        <select
          id="system-license"
          className={textInput}
          value={otherLicense ? OTHER : meta.license}
          onChange={(e) => chooseLicense(e.target.value)}
        >
          {LICENSES.map((id) => (
            <option key={id} value={id}>
              {id}
            </option>
          ))}
          <option value={OTHER}>{t`Other…`}</option>
        </select>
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
