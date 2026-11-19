import { browser, expect } from '@wdio/globals';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createCampaign, openCampaign } from '../helpers';

const parent = path.join(os.tmpdir(), `taleward-e2e-${process.pid}`);
const campaignDir = path.join(parent, 'E2E Campaign');

describe('campaign', () => {
  before(() => {
    fs.rmSync(parent, { recursive: true, force: true });
    fs.mkdirSync(parent, { recursive: true });
  });

  after(() => {
    // Windows keeps campaign.sqlite locked until the app exits, so cleanup is best effort.
    try {
      fs.rmSync(parent, { recursive: true, force: true });
    } catch {
      /* left in the OS temp dir */
    }
  });

  it('creates a campaign, restarts the app and reopens it', async () => {
    await createCampaign(parent, 'E2E Campaign');
    expect(fs.existsSync(path.join(campaignDir, 'campaign.sqlite'))).toBe(true);

    await browser.reloadSession();

    await openCampaign(campaignDir, 'E2E Campaign');
  });
});
