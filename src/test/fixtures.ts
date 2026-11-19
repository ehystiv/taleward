import type { Campaign_Serialize } from '../bindings';

export const campaignFixture: Campaign_Serialize = {
  id: 'c1',
  name: 'The Drowned Lantern',
  locale: 'en',
  calendar: {
    months: [
      { name: 'January', days: 31 },
      { name: 'February', days: 28 },
    ],
    weekdays: ['Monday'],
    epochYear: 1,
  },
  gameTime: { year: 1, month: 1, day: 1, hour: 8, minute: 0 },
  weather: null,
  statTemplateId: 't1',
  createdAt: 'now',
  updatedAt: 'now',
};
