import { browser, $, $$, expect } from '@wdio/globals';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createCampaign, goToSection } from '../helpers';

const parent = path.join(os.tmpdir(), `taleward-e2e-quests-factions-${process.pid}`);

// `aria/` matches substrings, so match labels exactly.
const byLabel = (label: string) => $(`//*[@aria-label="${label}"]`);
const dialogButton = (text: string) =>
  $(`//*[@role="dialog"]//button[normalize-space()="${text}"]`);
const sheetTitle = (name: string) => $(`//*[@role="dialog"]//h2[normalize-space()="${name}"]`);
const card = (name: string) => $(`//article//button[@title="${name}"]`);

async function createEntry(singular: string, name: string) {
  await byLabel(`New ${singular}`).click();
  await $('#entity-name').setValue(name);
  await dialogButton('Save').click();
  await expect(card(name)).toBeDisplayed();
}

async function openQuest(name: string) {
  // Tabs read "Active 1", so match the start of the text.
  await $('//*[@role="tab"][starts-with(normalize-space(), "Active")]').click();
  await card(name).click();
  await expect(sheetTitle(name)).toBeDisplayed();
}

/** Completes the open quest with "Complete and continue" and renames the quest it creates. */
async function continueChain(next: string) {
  await $(
    '//*[@role="dialog"]//*[@role="group"][@aria-label="Status"]//button[normalize-space()="Completed"]',
  ).click();
  // The choice button also holds a description, so match its title.
  await $('//button[.//b[normalize-space()="Complete and continue"]]').click();
  await $('#entity-name').setValue(next);
  await dialogButton('Save').click();
  await expect($('#entity-name')).not.toBeExisting();
}

// The direction label is its own span inside the chain link button.
const chainLink = (direction: 'Previous' | 'Next') =>
  $(`//*[@role="dialog"]//button[.//span[normalize-space()="${direction}"]]`);

const members = () => $$('//section[@aria-label="Members"]//li');

describe('quests and factions', () => {
  before(async () => {
    fs.mkdirSync(parent, { recursive: true });
    await createCampaign(parent, 'Quests Factions Campaign');
  });

  after(() => {
    // Windows keeps campaign.sqlite locked until the app exits, so cleanup is best effort.
    try {
      fs.rmSync(parent, { recursive: true, force: true });
    } catch {
      /* left in the OS temp dir */
    }
  });

  it('builds a three-quest chain and walks it with Previous and Next', async () => {
    await goToSection('Quests');
    await createEntry('quest', 'Part One');
    await openQuest('Part One');
    await continueChain('Part Two');
    await openQuest('Part Two');
    await continueChain('Part Three');

    await openQuest('Part Three');
    await chainLink('Previous').click();
    await expect(sheetTitle('Part Two')).toBeDisplayed();
    await chainLink('Previous').click();
    await expect(sheetTitle('Part One')).toBeDisplayed();
    await chainLink('Next').click();
    await expect(sheetTitle('Part Two')).toBeDisplayed();
    await chainLink('Next').click();
    await expect(sheetTitle('Part Three')).toBeDisplayed();
    // An open sheet covers the sidebar the next test navigates with.
    await browser.keys(['Escape']);
    await expect(sheetTitle('Part Three')).not.toBeExisting();
  });

  it('keeps five members of a faction with their roles', async () => {
    const roles: Record<string, string> = {
      Mira: 'Captain',
      Torin: 'Quartermaster',
      Eda: 'Scout',
      Bram: 'Smith',
      Sela: 'Medic',
    };
    await goToSection('NPCs');
    for (const name of Object.keys(roles)) await createEntry('NPC', name);

    await goToSection('Factions');
    await createEntry('faction', 'Lantern Wardens');
    await card('Lantern Wardens').click();
    await expect(sheetTitle('Lantern Wardens')).toBeDisplayed();

    await $('//button[normalize-space()="Add existing NPCs"]').click();
    for (const name of Object.keys(roles)) {
      await $(`//*[@role="dialog"]//button[@role="checkbox"][.//span[text()="${name}"]]`).click();
    }
    await dialogButton('Add 5 members').click();
    await expect(members()).toBeElementsArrayOfSize(5);

    // Enter blurs the input, which saves the role.
    for (const [name, role] of Object.entries(roles)) {
      await $(`//input[@aria-label="Role of ${name}"]`).setValue(role);
      await browser.keys(['Enter']);
    }

    await browser.keys(['Escape']);
    await expect(sheetTitle('Lantern Wardens')).not.toBeExisting();
    await card('Lantern Wardens').click();
    await expect(members()).toBeElementsArrayOfSize(5);
    for (const [name, role] of Object.entries(roles)) {
      await expect($(`//input[@aria-label="Role of ${name}"]`)).toHaveValue(role);
    }
  });
});
