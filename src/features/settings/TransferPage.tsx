import { Trans } from '@lingui/react/macro';
import { PackCards } from './packs/PackCards';

export function TransferPage() {
  return (
    <>
      <h1 className="text-2xl">
        <Trans>Import and export</Trans>
      </h1>
      <PackCards />
    </>
  );
}
