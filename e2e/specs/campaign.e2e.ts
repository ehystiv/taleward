import { browser, $, expect } from '@wdio/globals';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const parent = path.join(os.tmpdir(), `taleward-e2e-${process.pid}`);
const campaignDir = path.join(parent, 'E2E Campaign');

async function pick(dir: string) {
  await browser.execute((value) => {
    (window as { __TALEWARD_E2E_PICK__?: string }).__TALEWARD_E2E_PICK__ = value;
  }, dir);
}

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
    await expect($('aria/Create campaign')).toBeDisplayed();

    await pick(parent);
    await $('aria/Choose a folder').click();
    await expect($(`//*[text()="${parent}"]`)).toBeDisplayed();
    await $('aria/Campaign name').setValue('E2E Campaign');
    await $('aria/Create campaign').click();

    await expect($('//header//*[text()="E2E Campaign"]')).toBeDisplayed();
    expect(fs.existsSync(path.join(campaignDir, 'campaign.sqlite'))).toBe(true);

    await browser.reloadSession();
    await expect($('aria/Choose folder…')).toBeDisplayed();

    await pick(campaignDir);
    await $('aria/Choose folder…').click();

    await expect($('//header//*[text()="E2E Campaign"]')).toBeDisplayed();
  });
});
