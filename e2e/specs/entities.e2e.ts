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

// `aria/` matches substrings ("Edit A" also hits "Edit A copy"), so match labels exactly.
const byLabel = (label: string) => $(`//*[@aria-label="${label}"]`);
const dialogButton = (text: string) =>
  $(`//*[@role="dialog"]//button[normalize-space()="${text}"]`);

const imageState = () =>
  browser.execute(() => {
    const img = document.querySelector<HTMLImageElement>('article img');
    return { src: img?.getAttribute('src') ?? null, naturalWidth: img?.naturalWidth ?? 0 };
  });

async function createEntry(singular: string, name: string) {
  await byLabel(`New ${singular}`).click();
  await $('#entity-name').setValue(name);
  await dialogButton('Save').click();
  await expect($(`//article//button[@title="${name}"]`)).toBeDisplayed();
}

async function trashEntry(name: string) {
  await byLabel(`Delete ${name}`).click();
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

    await byLabel('Edit B').click();
    await $('#entity-name').setValue('B2');
    await dialogButton('Save').click();
    await expect($('//article//button[@title="B2"]')).toBeDisplayed();

    await byLabel('Duplicate A').click();
    await browser.waitUntil(async () => (await cardTitles()).length === 4);

    await byLabel('Favorite C').click();
    await expect(byLabel('Unfavorite C')).toBeDisplayed();

    // Manual order only works while all cards share a folder, so reorder before filing C.
    // Pick up the first card, move it one place right, drop it.
    const before = await cardTitles();
    await byLabel(`Reorder ${before[0]}`).click();
    await browser.keys([' ']);
    await browser.pause(300);
    await browser.keys(['ArrowRight']);
    await browser.pause(300);
    await browser.keys([' ']);
    await browser.waitUntil(async () => (await cardTitles())[0] !== before[0]);

    await $('//button[normalize-space()="New folder"]').click();
    await $('#folder-name').setValue('Plans');
    await dialogButton('Create').click();
    await byLabel('Move C').click();
    await $('//button[@role="radio" and normalize-space()="Plans"]').click();
    await dialogButton('Move').click();
    await expect($('//*[@role="treeitem"][contains(., "Plans")]')).toBeDisplayed();

    await trashEntry('B2');
    const order = await cardTitles();
    expect(order).toHaveLength(3);

    await pickFiles([imagePath]);
    await byLabel('Edit A').click();
    await $('//button[normalize-space()="Upload image"]').click();
    // The import runs in the core; save only once the form shows the new image.
    await expect($('//*[@role="dialog"]//img')).toBeExisting();
    await dialogButton('Save').click();
    const img = $('//article[.//button[@title="A"]]//img');
    // An <img> has no size, so is "not displayed", until it loads: wait for the load first.
    await expect(img).toBeExisting();
    // Loaded for real: proves the CSP and the asset-protocol scope allow campaign files.
    await browser
      .waitUntil(async () => (await imageState()).naturalWidth > 0, { timeout: 10_000 })
      .catch(async () => {
        throw new Error(`Image did not load: ${JSON.stringify(await imageState())}`);
      });
    await expect(img).toBeDisplayed();

    await browser.reloadSession();

    await openCampaign(campaignDir, 'Entities Campaign');
    await goToSection('Notes');
    await browser.waitUntil(async () => (await cardTitles()).length === 3);
    expect(await cardTitles()).toEqual(order);

    await $('//*[@role="treeitem"][contains(., "Plans")]').click();
    await browser.waitUntil(async () => (await cardTitles()).join() === 'C');
    await $('//*[@role="treeitem"][contains(., "All Notes")]').click();

    await $('//footer//a[contains(., "Trash")]').click();
    await byLabel('Restore B2').click();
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
