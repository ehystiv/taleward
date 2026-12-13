import { $, expect } from '@wdio/globals';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createCampaign, expectCampaignOpen, goToSection, pickFolder } from '../helpers';

const parent = path.join(os.tmpdir(), `taleward-e2e-backups-${process.pid}`);
const campaignDir = path.join(parent, 'Backup Campaign');

// `aria/` matches substrings, so match labels exactly.
const byLabel = (label: string) => $(`//*[@aria-label="${label}"]`);
const dialogButton = (text: string) =>
  $(`//*[@role="dialog"]//button[normalize-space()="${text}"]`);
const card = (name: string) => $(`//article//button[@title="${name}"]`);
const restoreButton = () => $('//ul//button[starts-with(@aria-label, "Restore the backup of")]');
// The newest backup may be the safety copy of a restore; the manual one holds the original.
const manualRestoreButton = () =>
  $(
    '//li[.//span[normalize-space()="manual"]]//button[starts-with(@aria-label, "Restore the backup of")]',
  );
const confirmRestore = () => $('//*[@role="alertdialog"]//button[normalize-space()="Restore"]');
const dashboard = () => $('//section[@aria-labelledby="dashboard-counts"]');

// Only a restore leads to the Dashboard from Settings, so seeing it proves one happened.
async function expectRestored() {
  await expect(dashboard()).toBeDisplayed();
  await expectCampaignOpen('Backup Campaign');
  await goToSection('NPCs');
  await expect(card('Original NPC')).toBeDisplayed();
  await expect(card('Later NPC')).not.toBeExisting();
}

async function createNpc(name: string) {
  await byLabel('New NPC').click();
  await $('#entity-name').setValue(name);
  await dialogButton('Save').click();
  await expect(card(name)).toBeDisplayed();
}

async function openBackupsPage() {
  await byLabel('Settings').click();
  await $('//nav[@aria-label="Settings pages"]//a[normalize-space()="Backups"]').click();
  await expect($('//h1[normalize-space()="Backups"]')).toBeDisplayed();
}

describe('backups', () => {
  before(async () => {
    fs.mkdirSync(parent, { recursive: true });
    await createCampaign(parent, 'Backup Campaign');
  });

  after(() => {
    // Windows keeps campaign.sqlite locked until the app exits, so cleanup is best effort.
    try {
      fs.rmSync(parent, { recursive: true, force: true });
    } catch {
      /* left in the OS temp dir */
    }
  });

  it('restores a backup from Settings and brings back the original NPC', async () => {
    await goToSection('NPCs');
    await createNpc('Original NPC');
    await openBackupsPage();
    await expect($('//p[contains(., "No backups yet")]')).toBeDisplayed();
    await $('//button[normalize-space()="Back up now"]').click();
    await expect(restoreButton()).toBeDisplayed();

    await goToSection('NPCs');
    await createNpc('Later NPC');
    await openBackupsPage();
    await restoreButton().click();
    await confirmRestore().click();

    await expectRestored();
  });

  it('offers the backups of a campaign whose database is damaged', async () => {
    await byLabel('Switch campaign').click();
    await expect($('aria/Choose folder…')).toBeDisplayed();
    fs.writeFileSync(path.join(campaignDir, 'campaign.sqlite'), Buffer.alloc(8192, 7));

    await pickFolder(campaignDir);
    await $('aria/Choose folder…').click();
    await expect($('//*[@role="alert"]')).toBeDisplayed();
    await expect(manualRestoreButton()).toBeDisplayed();
    await manualRestoreButton().click();
    await confirmRestore().click();

    await expectRestored();
    expect(fs.readdirSync(campaignDir).some((n) => n.startsWith('campaign.damaged-'))).toBe(true);
  });
});
