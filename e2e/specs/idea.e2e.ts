import { browser, $, $$, expect } from '@wdio/globals';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createCampaign, goToSection, openCampaign } from '../helpers';

const parent = path.join(os.tmpdir(), `taleward-e2e-idea-${process.pid}`);
const campaignDir = path.join(parent, 'Idea Campaign');

const setting = { name: 'Hollow Vale', text: 'A flooded valley with rooftops above the water' };
const incident = { name: 'The Bitter Well', text: 'The only well turns bitter overnight' };
const antagonist = { name: 'Warden Vesk', motivation: 'Wants back what was taken' };
const outcomes = ['Seal the Well', 'Drink Deep'];
const dungeon = { name: 'Drowned Vault', firstRoom: 'Flooded Gate' };
const rooms = [dungeon.firstRoom, 'Room 2', 'Room 3', 'Room 4', 'Room 5'];

// `aria/` matches substrings, so match labels exactly.
const byLabel = (label: string) => $(`//*[@aria-label="${label}"]`);
const sheetTitle = (name: string) => $(`//*[@role="dialog"]//h2[normalize-space()="${name}"]`);
const stepButton = (title: string) =>
  $(`//ol[@aria-label="Steps"]//button[.//span[normalize-space()="${title}"]]`);
// The label wraps its input, so find the field through the label's own span.
const field = (label: string) =>
  $(`//label[span[normalize-space()="${label}"]]//*[self::input or self::textarea]`);
const transferred = (name: string) => $(`//span[normalize-space()="Transferred to ${name}"]`);

async function openGuidedPath(title: string) {
  await goToSection('Idea');
  await $('//*[@role="tab"][normalize-space()="Guided path"]').click();
  await stepButton(title).click();
  await expect($(`//h3[normalize-space()="${title}"]`)).toBeDisplayed();
}

async function fill(label: string, value: string) {
  await field(label).setValue(value);
  await expect(field(label)).toHaveValue(value);
}

async function transfer(name: string) {
  const button = $('//button[normalize-space()="Transfer"]');
  await expect(button).toBeEnabled();
  await button.click();
  await expect(transferred(name)).toBeDisplayed();
}

async function openFromStep(title: string, name: string) {
  await openGuidedPath(title);
  await byLabel(`Open ${name}`).click();
  await expect(sheetTitle(name)).toBeDisplayed();
}

async function closeSheet(name: string) {
  await browser.keys(['Escape']);
  await expect(sheetTitle(name)).not.toBeExisting();
}

// WebKitGTK reads truncated text as empty, so read the DOM text.
async function textsOf(xpath: string) {
  const texts: string[] = [];
  for (const el of await $$(xpath)) texts.push(String(await el.getProperty('textContent')).trim());
  return texts;
}

describe('idea', () => {
  before(async () => {
    fs.mkdirSync(parent, { recursive: true });
    await createCampaign(parent, 'Idea Campaign');
  });

  after(() => {
    // Windows keeps campaign.sqlite locked until the app exits, so cleanup is best effort.
    try {
      fs.rmSync(parent, { recursive: true, force: true });
    } catch {
      /* left in the OS temp dir */
    }
  });

  it('transfers the setting, the inciting incident and the antagonist', async () => {
    await openGuidedPath('Setting');
    await fill('Name', setting.name);
    await fill('Description', setting.text);
    await transfer(setting.name);

    await stepButton('Inciting incident').click();
    await fill('Name', incident.name);
    await fill('Description', incident.text);
    await transfer(incident.name);

    await stepButton('Antagonist').click();
    await fill('Name', antagonist.name);
    await fill('Motivation', antagonist.motivation);
    await transfer(antagonist.name);
  });

  it('mentions the setting in the quest and lists both under "Referenced by" on the place', async () => {
    await openFromStep('Inciting incident', incident.name);
    // In a sheet a chip is a button, as in links.e2e.ts.
    await expect(
      $(`//*[@role="dialog"]//button[normalize-space()="${setting.name}"]`),
    ).toBeDisplayed();
    await closeSheet(incident.name);

    await openFromStep('Setting', setting.name);
    const referencedBy = (name: string) =>
      $(`//section[.//*[normalize-space()="Referenced by"]]//button[normalize-space()="${name}"]`);
    await expect(referencedBy(incident.name)).toBeDisplayed();
    await expect(referencedBy(antagonist.name)).toBeDisplayed();
    await closeSheet(setting.name);
  });

  it('turns the fork into two sub-quests of the inciting incident', async () => {
    await openGuidedPath('Fork in the story');
    await fill('First outcome name', outcomes[0]!);
    await fill('Second outcome name', outcomes[1]!);
    await transfer(outcomes[0]!);
    await expect(transferred(outcomes[1]!)).toBeDisplayed();

    await openFromStep('Inciting incident', incident.name);
    // "Referenced by" lists the same quests; only the sub-quest rows hold a status span.
    for (const name of outcomes) {
      await expect(
        $(`//*[@role="dialog"]//button[span][text()[normalize-space()="${name}"]]`),
      ).toBeDisplayed();
    }
    await closeSheet(incident.name);
  });

  it('puts a five-room dungeon inside the setting, with fallback room names', async () => {
    await openGuidedPath('Five-room dungeon');
    await fill('Dungeon name', dungeon.name);
    await fill('Room 1 name', dungeon.firstRoom);
    await transfer(dungeon.name);
    for (const room of rooms) await expect(transferred(room)).toBeDisplayed();

    await byLabel(`Open ${dungeon.name}`).click();
    await expect(sheetTitle(dungeon.name)).toBeDisplayed();
    await expect(
      $(`//section[@aria-label="Located in"]//button[normalize-space()="${setting.name}"]`),
    ).toBeDisplayed();
    const contained = '//section[@aria-label="Contains"]//li/button';
    await browser.waitUntil(async () => (await textsOf(contained)).join() === rooms.join());
    await closeSheet(dungeon.name);
  });

  it('shows the transferred steps and their text after a restart', async () => {
    await browser.reloadSession();

    await openCampaign(campaignDir, 'Idea Campaign');
    await openGuidedPath('Setting');
    for (const title of ['Setting', 'Inciting incident', 'Antagonist', 'Fork in the story']) {
      await expect(
        $(
          `//ol[@aria-label="Steps"]//button[.//span[normalize-space()="${title}"]][.//span[normalize-space()="Transferred"]]`,
        ),
      ).toBeExisting();
    }
    await expect(transferred(setting.name)).toBeDisplayed();
    await expect(field('Name')).toHaveValue(setting.name);
    await expect(field('Description')).toHaveValue(setting.text);
  });
});
