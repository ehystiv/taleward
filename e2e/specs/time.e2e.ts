import { $, $$, expect } from '@wdio/globals';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createCampaign, goToSection } from '../helpers';

const parent = path.join(os.tmpdir(), `taleward-e2e-time-${process.pid}`);

// `aria/` matches substrings, so match labels exactly.
const byLabel = (label: string) => $(`//*[@aria-label="${label}"]`);
// The Dashboard's time strip repeats the header's labels, so header controls are scoped to it.
const headerButton = (label: string) => `//header//button[@aria-label="${label}"]`;
const dialogButton = (text: string) =>
  $(`//*[@role="dialog"]//button[normalize-space()="${text}"]`);
const dialog = () => $('//*[@role="dialog"]');
const clock = () => $(headerButton('Change date, time and weather'));
// WebKitGTK reads this button's text as empty, so match the date span by its own text.
const clockShows = (text: string) =>
  $(`${headerButton('Change date, time and weather')}/span[normalize-space()="${text}"]`);

interface Moment {
  day: number;
  month: number;
  year: number;
  hour: number;
  minute?: number;
}

/** Fills the in-game date fields (ids `${prefix}-day|month|year|hour|minute`). */
async function fillDate(prefix: string, { day, month, year, hour, minute = 0 }: Moment) {
  await $(`#${prefix}-month`).selectByAttribute('value', String(month));
  const numbers = { day, year, hour, minute };
  for (const [field, value] of Object.entries(numbers)) {
    await $(`#${prefix}-${field}`).setValue(String(value));
    await expect($(`#${prefix}-${field}`)).toHaveValue(String(value));
  }
}

async function createEntry(name: string, when: Moment) {
  await byLabel('New journal entry').click();
  await $('#entity-name').setValue(name);
  await fillDate('journal-date', when);
  await dialogButton('Save').click();
  await expect($(`//button[@title="${name}"]`)).toBeDisplayed();
}

async function createEvent(title: string, kind: string, when: Moment) {
  await $('//button[normalize-space()="New event"]').click();
  await $('#event-title').setValue(title);
  await $('#event-kind').selectByAttribute('value', kind);
  await fillDate('event-date', when);
  await dialogButton('Save').click();
  await expect(dialog()).not.toBeExisting();
}

describe('time and timeline', () => {
  before(async () => {
    fs.mkdirSync(parent, { recursive: true });
    await createCampaign(parent, 'Time Campaign');
  });

  after(() => {
    // Windows keeps campaign.sqlite locked until the app exits, so cleanup is best effort.
    try {
      fs.rmSync(parent, { recursive: true, force: true });
    } catch {
      /* left in the OS temp dir */
    }
  });

  it('advances time across a month boundary', async () => {
    await clock().click();
    await fillDate('time', { day: 31, month: 1, year: 1, hour: 23 });
    await dialogButton('Save').click();
    await expect(dialog()).not.toBeExisting();
    await expect(clockShows('Wednesday, 31 January 1, 23:00')).toBeDisplayed();

    await $(headerButton('Advance 1 hour')).click();
    await expect(clockShows('Thursday, 1 February 1, 00:00')).toBeDisplayed();

    await $(headerButton('Advance 1 day')).click();
    await expect(clockShows('Friday, 2 February 1, 00:00')).toBeDisplayed();
  });

  it('sorts the timeline by in-game date around the now line', async () => {
    // Past items sit on the first day, before the current time whatever the test order.
    await goToSection('Journal');
    await createEntry('Later entry', { day: 1, month: 1, year: 1, hour: 6 });
    await createEntry('Earlier entry', { day: 1, month: 1, year: 1, hour: 3 });
    await byLabel('Timeline view').click();
    await createEvent('Old battle', 'history', { day: 1, month: 1, year: 1, hour: 1 });
    await createEvent('Deadline day', 'deadline', { day: 20, month: 2, year: 1, hour: 12 });

    const titles = ['Old battle', 'Earlier entry', 'Later entry', 'Deadline day'];
    const rows = await $$('//ul[@aria-label="Timeline"]/li').map((li) => li.getText());
    const order = rows
      .map((text) => (text.includes('Now ·') ? 'Now' : titles.find((t) => text.includes(t))))
      .filter(Boolean);

    expect(order).toEqual(['Old battle', 'Earlier entry', 'Later entry', 'Now', 'Deadline day']);
  });
});
