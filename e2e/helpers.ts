import { browser, $, expect } from '@wdio/globals';

type E2eWindow = { __TALEWARD_E2E_PICK__?: string; __TALEWARD_E2E_PICK_FILES__?: string[] };

/** Answers the next native folder dialog (see src/features/start/pickFolder.ts). */
export async function pickFolder(dir: string) {
  await browser.execute((value) => {
    (window as E2eWindow).__TALEWARD_E2E_PICK__ = value;
  }, dir);
}

/** Answers the next native image dialog (see src/features/entities/pickImages.ts). */
export async function pickFiles(files: string[]) {
  await browser.execute((value) => {
    (window as E2eWindow).__TALEWARD_E2E_PICK_FILES__ = value;
  }, files);
}

export async function expectCampaignOpen(name: string) {
  await expect($(`//header//*[text()="${name}"]`)).toBeDisplayed();
}

/** From the start screen: creates a campaign called `name` inside `parent`. */
export async function createCampaign(parent: string, name: string) {
  await expect($('aria/Create campaign')).toBeDisplayed();
  await pickFolder(parent);
  await $('aria/Choose a folder').click();
  await expect($(`//*[text()="${parent}"]`)).toBeDisplayed();
  await $('aria/Campaign name').setValue(name);
  await $('aria/Create campaign').click();
  await expectCampaignOpen(name);
}

/** From the start screen: opens the campaign stored in `dir`. */
export async function openCampaign(dir: string, name: string) {
  await expect($('aria/Choose folder…')).toBeDisplayed();
  await pickFolder(dir);
  await $('aria/Choose folder…').click();
  await expectCampaignOpen(name);
}

export async function goToSection(label: string) {
  await $(`//nav[@aria-label="Sections"]//a[normalize-space()="${label}"]`).click();
  await expect($(`//h2[@id="section-title"][contains(., "${label}")]`)).toBeDisplayed();
}
