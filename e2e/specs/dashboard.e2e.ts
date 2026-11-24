import { browser, $, expect } from '@wdio/globals';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createCampaign, expectCampaignOpen, goToSection } from '../helpers';

const parent = path.join(os.tmpdir(), `taleward-e2e-dashboard-${process.pid}`);
const campaignDir = path.join(parent, 'Dashboard Campaign');

// `aria/` matches substrings, so match labels exactly.
const byLabel = (label: string) => $(`//*[@aria-label="${label}"]`);
const dialogButton = (text: string) =>
  $(`//*[@role="dialog"]//button[normalize-space()="${text}"]`);
const sheetTitle = (name: string) => $(`//*[@role="dialog"]//h2[normalize-space()="${name}"]`);
const card = (name: string) => $(`//article//button[@title="${name}"]`);
// Header controls: the Dashboard's own sections repeat some labels.
const headerButton = (label: string) => $(`//header//button[@aria-label="${label}"]`);
// The tile of a section: a list item holding the link to it.
const tile = (section: string) =>
  `//section[@aria-labelledby="dashboard-counts"]//li[.//a[normalize-space()="${section}"]]`;

async function goToDashboard() {
  await $('//nav[@aria-label="Sections"]//a[normalize-space()="Dashboard"]').click();
  await expect($('//section[@aria-labelledby="dashboard-counts"]')).toBeDisplayed();
}

async function expectNpcCount(count: number) {
  await expect($(`${tile('NPCs')}/span[normalize-space()="${count}"]`)).toBeDisplayed();
}

async function createPlace(name: string) {
  await byLabel('New place').click();
  await $('#entity-name').setValue(name);
  await dialogButton('Save').click();
  await expect(card(name)).toBeDisplayed();
}

describe('dashboard', () => {
  before(async () => {
    fs.mkdirSync(parent, { recursive: true });
    await createCampaign(parent, 'Dashboard Campaign');
  });

  after(() => {
    // Windows keeps campaign.sqlite locked until the app exits, so cleanup is best effort.
    try {
      fs.rmSync(parent, { recursive: true, force: true });
    } catch {
      /* left in the OS temp dir */
    }
  });

  it('creates an NPC from its tile and counts it', async () => {
    // A new campaign opens on the Dashboard, where an empty tile offers the first entry.
    await expect(
      $(`${tile('NPCs')}/p[normalize-space()="No one has been met yet"]`),
    ).toBeDisplayed();
    await $(`${tile('NPCs')}//a[normalize-space()="Introduce the first NPC"]`).click();
    await $('#entity-name').setValue('Dash NPC');
    await dialogButton('Save').click();
    await expect(card('Dash NPC')).toBeDisplayed();

    await goToDashboard();
    await expectNpcCount(1);
  });

  it('undoes and redoes the NPC from the header', async () => {
    const undo = headerButton('Undo');
    await expect(undo).toBeEnabled();
    await undo.click();
    await expect(
      $(`${tile('NPCs')}/p[normalize-space()="No one has been met yet"]`),
    ).toBeDisplayed();

    const redo = headerButton('Redo');
    await expect(redo).toBeEnabled();
    await redo.click();
    await expectNpcCount(1);
  });

  it('lists the campaign in the recent campaigns after a restart and opens it from there', async () => {
    await browser.reloadSession();

    // Other specs leave their own campaigns in the list, so match this one by its folder.
    const recent = $(
      `//section[@aria-labelledby="recent-title"]//button[.//span[normalize-space()="${campaignDir}"]]`,
    );
    await expect(recent).toBeDisplayed();
    await recent.click();

    await expectCampaignOpen('Dashboard Campaign');
    await expectNpcCount(1);
  });

  it('shows the path of a place created inside another', async () => {
    await goToSection('Places');
    await createPlace('Outer Hall');
    await card('Outer Hall').click();
    await expect(sheetTitle('Outer Hall')).toBeDisplayed();
    await $('//*[@role="dialog"]//button[normalize-space()="New place inside"]').click();
    await $('#entity-name').setValue('Inner Room');
    await dialogButton('Save').click();
    await expect(card('Inner Room')).toBeDisplayed();

    await card('Inner Room').click();
    await expect(sheetTitle('Inner Room')).toBeDisplayed();
    const pathNav = '//*[@role="dialog"]//nav[@aria-label="Place path"]';
    await expect($(`${pathNav}//button[normalize-space()="Outer Hall"]`)).toBeDisplayed();
    await expect($(`${pathNav}/span[normalize-space()="Inner Room"]`)).toBeDisplayed();
    await browser.keys(['Escape']);
    await expect(sheetTitle('Inner Room')).not.toBeExisting();
  });
});
