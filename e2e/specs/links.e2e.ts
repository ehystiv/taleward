import { browser, $, expect } from '@wdio/globals';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createCampaign, goToSection } from '../helpers';

const parent = path.join(os.tmpdir(), `taleward-e2e-links-${process.pid}`);

// `aria/` matches substrings, so match labels exactly.
const byLabel = (label: string) => $(`//*[@aria-label="${label}"]`);
const dialogButton = (text: string) =>
  $(`//*[@role="dialog"]//button[normalize-space()="${text}"]`);
const sheetTitle = (name: string) => $(`//*[@role="dialog"]//h2[normalize-space()="${name}"]`);
const card = (name: string) => $(`//article//button[@title="${name}"]`);

async function openSheet(section: string, name: string) {
  await goToSection(section);
  await card(name).click();
  await expect(sheetTitle(name)).toBeDisplayed();
}

async function closeSheet(name: string) {
  await browser.keys(['Escape']);
  await expect(sheetTitle(name)).not.toBeExisting();
}

describe('links', () => {
  before(async () => {
    fs.mkdirSync(parent, { recursive: true });
    await createCampaign(parent, 'Links Campaign');
    await goToSection('Places');
    await byLabel('New place').click();
    await $('#entity-name').setValue('Lantern Tower');
    await dialogButton('Save').click();
    await expect(card('Lantern Tower')).toBeDisplayed();
  });

  after(() => {
    // Windows keeps campaign.sqlite locked until the app exits, so cleanup is best effort.
    try {
      fs.rmSync(parent, { recursive: true, force: true });
    } catch {
      /* left in the OS temp dir */
    }
  });

  it('lists a note that mentions a place under "Referenced by" on the place', async () => {
    await goToSection('Notes');
    await byLabel('New note').click();
    await $('#entity-name').setValue('Watch Log');
    await $('//*[@role="textbox"]').click();
    // The toolbar button inserts the "@" trigger, which opens the popup.
    await byLabel('Link an entity').click();
    await browser.keys(['L', 'a', 'n', 't']);
    await expect(
      $('//*[@role="listbox"]//*[@role="option"][contains(., "Lantern Tower")]'),
    ).toBeDisplayed();
    await browser.keys(['Enter']);
    // Match the chip itself (its own text node), not every ancestor that contains it.
    await expect($('//*[@role="textbox"]//span[text()="Lantern Tower"]')).toBeDisplayed();
    await browser.keys([' ', 's', 'e', 'n', 't', 'i', 'n', 'e', 'l']);
    await dialogButton('Save').click();
    await expect(card('Watch Log')).toBeDisplayed();

    await openSheet('Places', 'Lantern Tower');
    const reference = $(
      '//section[.//*[normalize-space()="Referenced by"]]//button[normalize-space()="Watch Log"]',
    );
    await expect(reference).toBeDisplayed();
    await reference.click();
    await expect(sheetTitle('Watch Log')).toBeDisplayed();
    await closeSheet('Watch Log');
  });

  it('keeps the link after a rename and opens the place from the quick view', async () => {
    await goToSection('Places');
    await byLabel('Edit Lantern Tower').click();
    await $('#entity-name').setValue('Beacon Tower');
    await dialogButton('Save').click();
    await expect(card('Beacon Tower')).toBeDisplayed();

    await openSheet('Notes', 'Watch Log');
    await $('//*[@role="dialog"]//button[normalize-space()="Beacon Tower"]').click();
    await expect($('//*[@role="dialog"][@aria-label="Beacon Tower"]')).toBeDisplayed();
    await $(
      '//*[@role="dialog"][@aria-label="Beacon Tower"]//button[normalize-space()="Open"]',
    ).click();
    await expect(sheetTitle('Beacon Tower')).toBeDisplayed();
    await closeSheet('Beacon Tower');
  });

  it('finds a note by its description in the global search', async () => {
    await $('//header//button[@aria-label="Search everything"]').click();
    await $('//input[@aria-label="Search everything"]').setValue('sentinel');
    await expect($('//*[@role="option"][contains(., "Watch Log")]')).toBeDisplayed();
    await browser.keys(['Enter']);
    await expect(sheetTitle('Watch Log')).toBeDisplayed();
  });
});
