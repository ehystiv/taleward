import { browser, $, $$, expect } from '@wdio/globals';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createCampaign, goToSection, openCampaign, pickFiles } from '../helpers';

const parent = path.join(os.tmpdir(), `taleward-e2e-entities-${process.pid}`);
const campaignDir = path.join(parent, 'Entities Campaign');
const imagePath = path.join(parent, 'portrait.png');
// A valid 1x1 PNG.
const png = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);

async function cardTitles() {
  const cards = await $$('//article//button[@title]');
  const titles: string[] = [];
  for (const card of cards) titles.push((await card.getAttribute('title')) ?? '');
  return titles;
}

async function createEntry(singular: string, name: string) {
  await $(`aria/New ${singular}`).click();
  await $('#entity-name').setValue(name);
  await $('aria/Save').click();
  await expect($(`//article//button[@title="${name}"]`)).toBeDisplayed();
}

async function trashEntry(name: string) {
  await $(`aria/Delete ${name}`).click();
  await expect($(`//article//button[@title="${name}"]`)).not.toBeExisting();
}

describe('entities', () => {
  before(() => {
    fs.mkdirSync(parent, { recursive: true });
    fs.writeFileSync(imagePath, png);
  });

  after(() => {
    // Windows keeps campaign.sqlite locked until the app exits, so cleanup is best effort.
    try {
      fs.rmSync(parent, { recursive: true, force: true });
    } catch {
      /* left in the OS temp dir */
    }
  });

  it('manages notes: edit, duplicate, favorite, folder, order, trash and image', async () => {
    await createCampaign(parent, 'Entities Campaign');
    await goToSection('Notes');
    for (const name of ['A', 'B', 'C']) await createEntry('note', name);

    await $('aria/Edit B').click();
    await $('#entity-name').setValue('B2');
    await $('aria/Save').click();
    await expect($('//article//button[@title="B2"]')).toBeDisplayed();

    await $('aria/Duplicate A').click();
    await browser.waitUntil(async () => (await cardTitles()).length === 4);

    await $('aria/Favorite C').click();
    await expect($('aria/Unfavorite C')).toBeDisplayed();

    await $('//button[normalize-space()="New folder"]').click();
    await $('aria/Folder name').setValue('Plans');
    await $('aria/Create').click();
    await $('aria/Move C').click();
    await $('//button[@role="radio" and normalize-space()="Plans"]').click();
    await $('aria/Move').click();
    await expect($('//*[@role="treeitem"][contains(., "Plans")]')).toBeDisplayed();

    // Pick up the first card, move it one place right, drop it.
    const before = await cardTitles();
    await $(`aria/Reorder ${before[0]}`).click();
    await browser.keys([' ']);
    await browser.pause(300);
    await browser.keys(['ArrowRight']);
    await browser.pause(300);
    await browser.keys([' ']);
    await browser.waitUntil(async () => (await cardTitles())[0] !== before[0]);

    await trashEntry('B2');
    const order = await cardTitles();
    expect(order).toHaveLength(3);
    expect(order).not.toEqual(before.filter((title) => title !== 'B2'));

    await pickFiles([imagePath]);
    await $('aria/Edit A').click();
    await $('//button[normalize-space()="Upload image"]').click();
    await $('aria/Save').click();
    const img = $('//article[.//button[@title="A"]]//img');
    await expect(img).toBeDisplayed();
    // Loaded for real: proves the CSP and the asset-protocol scope allow campaign files.
    await browser.waitUntil(() =>
      browser.execute(
        (el) => (el as HTMLImageElement).complete && (el as HTMLImageElement).naturalWidth > 0,
        img,
      ),
    );

    await browser.reloadSession();

    await openCampaign(campaignDir, 'Entities Campaign');
    await goToSection('Notes');
    await browser.waitUntil(async () => (await cardTitles()).length === 3);
    expect(await cardTitles()).toEqual(order);

    await $('//*[@role="treeitem"][contains(., "Plans")]').click();
    await browser.waitUntil(async () => (await cardTitles()).join() === 'C');
    await $('//*[@role="treeitem"][contains(., "All Notes")]').click();

    await $('//footer//a[contains(., "Trash")]').click();
    await $('aria/Restore B2').click();
    await goToSection('Notes');
    await expect($('//article//button[@title="B2"]')).toBeDisplayed();
  });

  for (const [section, singular] of [
    ['NPCs', 'NPC'],
    ['Places', 'place'],
    ['Items', 'item'],
    ['Weapons & Spells', 'weapon or spell'],
    ['Rules', 'rule'],
  ] as const) {
    it(`creates and trashes an entry in ${section}`, async () => {
      await goToSection(section);
      await createEntry(singular, 'E2E entry');

      await trashEntry('E2E entry');
    });
  }
});
