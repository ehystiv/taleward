import { browser, $, $$, expect } from '@wdio/globals';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createCampaign, goToSection, openCampaign, pickFiles } from '../helpers';

const parent = path.join(os.tmpdir(), `taleward-e2e-combat-${process.pid}`);
const campaignDir = path.join(parent, 'Combat Campaign');
const imagePath = path.join(parent, 'arena.png');
// A valid 1x1 PNG.
const png = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);

// `aria/` matches substrings, so match labels exactly.
const byLabel = (label: string) => $(`//*[@aria-label="${label}"]`);
const dialogButton = (text: string) =>
  $(`//*[@role="dialog"]//button[normalize-space()="${text}"]`);
const panel = '//aside[@aria-label="Initiative"]';
const row = (name: string) => `${panel}//li[.//strong[normalize-space()="${name}"]]`;
const activeRow = (name: string) =>
  `${panel}//li[@aria-current="true"][.//strong[normalize-space()="${name}"]]`;
// WebKitGTK reads some buttons' text as empty, so the panel buttons are only clicked, never read.
const panelButton = (text: string) => $(`${panel}//button[contains(., "${text}")]`);
const sectionLink = (label: string) =>
  $(`//nav[@aria-label="Sections"]//a[normalize-space()="${label}"]`);

async function expectNoDialog() {
  await expect($('//*[@role="dialog"]')).not.toBeExisting();
}

async function createNpc(name: string, hp: number) {
  await byLabel('New NPC').click();
  await $('#entity-name').setValue(name);
  await $('#stat-hp_max').setValue(String(hp));
  await expect($('#stat-hp_max')).toHaveValue(String(hp));
  await dialogButton('Save').click();
  await expect($(`//article//button[@title="${name}"]`)).toBeDisplayed();
}

async function openMap(name: string) {
  await sectionLink('Map Mode').click();
  await $(`//article//button[@title="${name}"]`).click();
  await expect($(panel)).toBeDisplayed();
}

async function placeUnit(name: string) {
  await $(`//*[@role="dialog"]//button[.//span[normalize-space()="${name}"]]`).click();
  await expect($(`//*[text()="Added ${name}"]`)).toBeDisplayed();
}

async function order() {
  const names: string[] = [];
  // WebKitGTK reads truncated (ellipsis) text as empty, so use the DOM text instead.
  for (const el of await $$(`${panel}//li//strong`))
    names.push(String(await el.getProperty('textContent')).trim());
  return names.join();
}

async function expectRound(round: number) {
  await expect($(`${panel}//h3/span`)).toHaveText(String(round));
}

async function nextTurn(activeName: string) {
  await panelButton('Next turn').click();
  await expect($(activeRow(activeName))).toBeExisting();
}

async function setInitiative(name: string, value: number) {
  await byLabel(`Initiative of ${name}`).setValue(String(value));
  await browser.keys(['Enter']);
}

describe('combat', () => {
  before(async () => {
    fs.mkdirSync(parent, { recursive: true });
    fs.writeFileSync(imagePath, png);
    await createCampaign(parent, 'Combat Campaign');
  });

  after(() => {
    // Windows keeps campaign.sqlite locked until the app exits, so cleanup is best effort.
    try {
      fs.rmSync(parent, { recursive: true, force: true });
    } catch {
      /* left in the OS temp dir */
    }
  });

  it('sets up two NPCs with HP and a combat map', async () => {
    await goToSection('NPCs');
    await createNpc('Ogre', 20);
    await createNpc('Bandit', 7);

    await sectionLink('Map Mode').click();
    await $('//button[normalize-space()="New map"]').click();
    await pickFiles([imagePath]);
    await $('//*[@role="dialog"]//button[normalize-space()="Upload image"]').click();
    // The import runs in the core; create only once the dialog shows the new image.
    await expect($('//*[@role="dialog"]//img[@alt="Selected image"]')).toBeExisting();
    await $('#map-name').setValue('Arena');
    await $('#map-combat').click();
    await dialogButton('Create map').click();
    await expect($(panel)).toBeDisplayed();
  });

  it('puts both NPCs in the initiative, Bandit first so the order has to change', async () => {
    await byLabel('Add unit').click();
    await placeUnit('Bandit');
    await placeUnit('Ogre');
    await browser.keys(['Escape']);
    await expectNoDialog();

    await panelButton('Add all tokens').click();
    await browser.waitUntil(async () => (await order()) === 'Bandit,Ogre');
  });

  it('runs the turns and rounds in initiative order', async () => {
    await setInitiative('Ogre', 15);
    await setInitiative('Bandit', 10);
    await browser.waitUntil(async () => (await order()) === 'Ogre,Bandit');

    await nextTurn('Ogre');
    await nextTurn('Bandit');
    await expectRound(1);
    await nextTurn('Ogre');
    await expectRound(2);
  });

  it('skips a defeated combatant', async () => {
    await byLabel('Damage or healing for Bandit').setValue('7');
    await byLabel('Damage Bandit').click();
    await expect($(`${row('Bandit')}//span[normalize-space()="0/7"]`)).toBeDisplayed();
    await expect($(`${row('Bandit')}//span[normalize-space()="Defeated"]`)).toBeDisplayed();

    await nextTurn('Ogre');
    await expectRound(3);
  });

  it('ends a timed condition at the start of its owner turn', async () => {
    await byLabel('Add condition to Ogre').click();
    await $('//*[@aria-label="Conditions of Ogre"]//button[normalize-space()="Prone"]').click();
    await byLabel('Rounds of Prone').setValue('1');
    await expect($(`${row('Ogre')}//span[text()="Prone"]/span[text()="1"]`)).toBeDisplayed();
    await browser.keys(['Escape']);
    await expect(byLabel('Conditions of Ogre')).not.toBeExisting();

    await nextTurn('Ogre');
    await expectRound(4);
    await expect($(`${row('Ogre')}//span[text()="Prone"]`)).not.toBeExisting();
  });

  it('restores the encounter after a restart', async () => {
    await browser.reloadSession();

    await openCampaign(campaignDir, 'Combat Campaign');
    await openMap('Arena');
    await browser.waitUntil(async () => (await order()) === 'Ogre,Bandit');
    await expectRound(4);
    await expect($(activeRow('Ogre'))).toBeExisting();
    await expect($(`${row('Ogre')}//span[normalize-space()="20/20"]`)).toBeDisplayed();
    await expect($(`${row('Bandit')}//span[normalize-space()="0/7"]`)).toBeDisplayed();
  });

  it('ends the encounter and resets the combatants', async () => {
    await panelButton('End encounter').click();
    await dialogButton('Reset them').click();
    await expectNoDialog();
    await expect($(`${panel}//p[contains(., "Drag tokens here")]`)).toBeDisplayed();
  });
});
