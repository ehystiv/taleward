use crate::domain::settings::Locale;
use crate::error::AppError;
use serde::{Deserialize, Serialize};
use specta::Type;

/// Limits that keep every date computation far from integer overflow.
const MAX_YEAR: i32 = 100_000;
const MAX_ITEMS: usize = 100;
const MAX_MONTH_DAYS: u32 = 1_000;
const HOURS_PER_DAY: i64 = 24;
const MINUTES_PER_HOUR: i64 = 60;
const MINUTES_PER_DAY: i64 = HOURS_PER_DAY * MINUTES_PER_HOUR;

fn invalid(message: &str) -> AppError {
    AppError::InvalidInput(message.into())
}

/// One month of the in-game calendar.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(deny_unknown_fields)]
pub struct Month {
    pub name: String,
    pub days: u32,
}

/// In-game calendar, stored as JSON in `campaign.calendar`.
/// Months have the same length every year and weekdays cycle continuously from the first day
/// of the epoch year.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Calendar {
    pub months: Vec<Month>,
    pub weekdays: Vec<String>,
    pub epoch_year: i32,
}

/// An in-game date and time, stored as JSON in `campaign.game_time`, `events.game_date`
/// and in game-dated journal entries.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(deny_unknown_fields)]
pub struct GameTime {
    pub year: i32,
    pub month: u32,
    pub day: u32,
    pub hour: u32,
    pub minute: u32,
}

impl GameTime {
    /// Starting date of a new campaign: year 1, January 1st, 08:00.
    pub fn start() -> Self {
        Self {
            year: 1,
            month: 1,
            day: 1,
            hour: 8,
            minute: 0,
        }
    }

    /// Chronological sort key.
    pub fn key(&self) -> (i32, u32, u32, u32, u32) {
        (self.year, self.month, self.day, self.hour, self.minute)
    }
}

impl Calendar {
    /// Gregorian-like calendar used until the GM configures one, named in the app language.
    pub fn gregorian(locale: Locale) -> Self {
        const DAYS: [u32; 12] = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
        let (months, weekdays): ([&str; 12], [&str; 7]) = match locale {
            Locale::En => (
                [
                    "January",
                    "February",
                    "March",
                    "April",
                    "May",
                    "June",
                    "July",
                    "August",
                    "September",
                    "October",
                    "November",
                    "December",
                ],
                [
                    "Monday",
                    "Tuesday",
                    "Wednesday",
                    "Thursday",
                    "Friday",
                    "Saturday",
                    "Sunday",
                ],
            ),
            Locale::It => (
                [
                    "Gennaio",
                    "Febbraio",
                    "Marzo",
                    "Aprile",
                    "Maggio",
                    "Giugno",
                    "Luglio",
                    "Agosto",
                    "Settembre",
                    "Ottobre",
                    "Novembre",
                    "Dicembre",
                ],
                [
                    "Lunedì",
                    "Martedì",
                    "Mercoledì",
                    "Giovedì",
                    "Venerdì",
                    "Sabato",
                    "Domenica",
                ],
            ),
        };
        Self {
            months: months
                .iter()
                .zip(DAYS)
                .map(|(name, days)| Month {
                    name: (*name).into(),
                    days,
                })
                .collect(),
            weekdays: weekdays.iter().map(|d| (*d).into()).collect(),
            epoch_year: 1,
        }
    }

    /// Checks the rules serde cannot express.
    pub fn validate(&self) -> Result<(), AppError> {
        let in_range = |n: usize| (1..=MAX_ITEMS).contains(&n);
        if !in_range(self.months.len()) || !in_range(self.weekdays.len()) {
            return Err(invalid("a calendar needs 1 to 100 months and weekdays"));
        }
        if self
            .months
            .iter()
            .any(|m| m.name.trim().is_empty() || !(1..=MAX_MONTH_DAYS).contains(&m.days))
        {
            return Err(invalid("every month needs a name and 1 to 1000 days"));
        }
        if self.weekdays.iter().any(|d| d.trim().is_empty()) {
            return Err(invalid("a weekday name is empty"));
        }
        if self.epoch_year.abs() > MAX_YEAR {
            return Err(invalid("the epoch year is out of range"));
        }
        Ok(())
    }

    /// Checks that a date exists in this calendar.
    pub fn validate_time(&self, t: &GameTime) -> Result<(), AppError> {
        let month = usize::try_from(t.month)
            .ok()
            .and_then(|m| self.months.get(m.wrapping_sub(1)));
        let fits = month.is_some_and(|m| (1..=m.days).contains(&t.day))
            && t.year.abs() <= MAX_YEAR
            && i64::from(t.hour) < HOURS_PER_DAY
            && i64::from(t.minute) < MINUTES_PER_HOUR;
        if fits {
            Ok(())
        } else {
            Err(invalid("the date does not exist in the calendar"))
        }
    }

    /// Pulls a date back into the calendar: a month past the end becomes the last month,
    /// a day past the end of its month becomes its last day.
    pub fn clamp(&self, t: GameTime) -> GameTime {
        let month = t.month.clamp(1, self.months.len().max(1) as u32);
        let last_day = self.months.get(month as usize - 1).map_or(1, |m| m.days);
        GameTime {
            month,
            day: t.day.clamp(1, last_day),
            ..t
        }
    }

    /// Days in one year.
    fn year_days(&self) -> i64 {
        self.months.iter().map(|m| i64::from(m.days)).sum()
    }

    /// Minutes since 00:00 of day 1 of month 1 of the epoch year; negative before it.
    fn to_minutes(&self, t: &GameTime) -> i64 {
        let before_month: i64 = self
            .months
            .iter()
            .take((t.month as usize).saturating_sub(1))
            .map(|m| i64::from(m.days))
            .sum();
        let days = (i64::from(t.year) - i64::from(self.epoch_year)) * self.year_days()
            + before_month
            + i64::from(t.day)
            - 1;
        days * MINUTES_PER_DAY + i64::from(t.hour) * MINUTES_PER_HOUR + i64::from(t.minute)
    }

    fn at_minute(&self, total: i64) -> Result<GameTime, AppError> {
        let days = total.div_euclid(MINUTES_PER_DAY);
        let minutes = total.rem_euclid(MINUTES_PER_DAY);
        let year_days = self.year_days();
        let mut day_of_year = days.rem_euclid(year_days);
        let mut month = 1;
        for m in &self.months {
            if day_of_year < i64::from(m.days) {
                break;
            }
            day_of_year -= i64::from(m.days);
            month += 1;
        }
        let time = GameTime {
            year: i32::try_from(i64::from(self.epoch_year) + days.div_euclid(year_days))
                .map_err(|_| invalid("the date is out of range"))?,
            month,
            day: day_of_year as u32 + 1,
            hour: (minutes / MINUTES_PER_HOUR) as u32,
            minute: (minutes % MINUTES_PER_HOUR) as u32,
        };
        self.validate_time(&time).map(|()| time)
    }

    /// The time `minutes` later, rolling hours, days, months and years over.
    pub fn advance(&self, t: &GameTime, minutes: u32) -> Result<GameTime, AppError> {
        self.at_minute(self.to_minutes(t) + i64::from(minutes))
    }

    /// Index into `weekdays` of the day of `t`.
    pub fn weekday(&self, t: &GameTime) -> u32 {
        let days = self.to_minutes(t).div_euclid(MINUTES_PER_DAY);
        days.checked_rem_euclid(self.weekdays.len() as i64)
            .map_or(0, |d| d as u32)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use rstest::{fixture, rstest};

    const fn at(year: i32, month: u32, day: u32, hour: u32, minute: u32) -> GameTime {
        GameTime {
            year,
            month,
            day,
            hour,
            minute,
        }
    }

    #[rstest]
    #[case::english(Locale::En, "January", "Monday")]
    #[case::italian(Locale::It, "Gennaio", "Lunedì")]
    fn gregorian_is_named_in_the_app_language(
        #[case] locale: Locale,
        #[case] month: &str,
        #[case] weekday: &str,
    ) {
        let calendar = Calendar::gregorian(locale);

        assert_eq!(calendar.months[0].name, month);
        assert_eq!(calendar.weekdays[0], weekday);
    }

    /// Months of 3, 1 and 2 days, 4 weekdays, epoch year 10.
    #[fixture]
    fn tiny() -> Calendar {
        Calendar {
            months: [("A", 3), ("B", 1), ("C", 2)]
                .map(|(name, days)| Month {
                    name: name.into(),
                    days,
                })
                .into(),
            weekdays: ["a", "b", "c", "d"].map(String::from).into(),
            epoch_year: 10,
        }
    }

    #[test]
    fn the_default_calendar_is_valid() {
        for locale in [Locale::En, Locale::It] {
            assert!(Calendar::gregorian(locale).validate().is_ok());
        }
    }

    #[rstest]
    #[case::minutes(at(10, 1, 1, 0, 0), 59, at(10, 1, 1, 0, 59))]
    #[case::hour_rollover(at(10, 1, 1, 0, 30), 45, at(10, 1, 1, 1, 15))]
    #[case::day_rollover(at(10, 1, 1, 23, 0), 60, at(10, 1, 2, 0, 0))]
    #[case::month_rollover(at(10, 1, 3, 23, 59), 1, at(10, 2, 1, 0, 0))]
    #[case::one_day_month_is_crossed(at(10, 1, 3, 0, 0), 2 * 1440, at(10, 3, 1, 0, 0))]
    #[case::year_rollover(at(10, 3, 2, 23, 59), 1, at(11, 1, 1, 0, 0))]
    #[case::large_jump(at(10, 1, 1, 0, 0), 1440 * 6 * 1000 + 61, at(1010, 1, 1, 1, 1))]
    #[case::before_the_epoch(at(9, 3, 2, 23, 59), 1, at(10, 1, 1, 0, 0))]
    #[case::zero(at(10, 2, 1, 5, 5), 0, at(10, 2, 1, 5, 5))]
    fn advance_rolls_over(
        tiny: Calendar,
        #[case] from: GameTime,
        #[case] minutes: u32,
        #[case] expected: GameTime,
    ) {
        assert_eq!(tiny.advance(&from, minutes).unwrap(), expected);
    }

    #[rstest]
    #[case::epoch_first_day(at(10, 1, 1, 0, 0), 0)]
    #[case::next_day(at(10, 1, 2, 23, 0), 1)]
    #[case::wraps_after_four_days(at(10, 2, 1, 0, 0), 3)]
    #[case::next_year(at(11, 1, 1, 0, 0), 2)]
    #[case::day_before_the_epoch(at(9, 3, 2, 0, 0), 3)]
    #[case::years_before(at(0, 1, 1, 0, 0), 0)]
    fn weekday_cycles_continuously(tiny: Calendar, #[case] time: GameTime, #[case] expected: u32) {
        assert_eq!(tiny.weekday(&time), expected);
    }

    #[rstest]
    #[case::month_past_the_list(at(10, 9, 1, 8, 0), at(10, 3, 1, 8, 0))]
    #[case::day_past_the_month(at(10, 2, 7, 8, 0), at(10, 2, 1, 8, 0))]
    #[case::both(at(10, 9, 9, 8, 0), at(10, 3, 2, 8, 0))]
    #[case::already_valid(at(10, 1, 3, 8, 0), at(10, 1, 3, 8, 0))]
    #[case::zeros(at(10, 0, 0, 8, 0), at(10, 1, 1, 8, 0))]
    fn clamp_pulls_a_date_into_the_calendar(
        tiny: Calendar,
        #[case] time: GameTime,
        #[case] expected: GameTime,
    ) {
        assert_eq!(tiny.clamp(time), expected);
    }

    #[rstest]
    fn validate_time_checks_every_field(tiny: Calendar) {
        assert!(tiny.validate_time(&at(10, 3, 2, 23, 59)).is_ok());
        assert!(tiny.validate_time(&at(10, 2, 2, 0, 0)).is_err());
    }

    #[test]
    fn weekday_of_a_corrupt_empty_calendar_is_zero() {
        let mut calendar = Calendar::gregorian(Locale::En);
        calendar.weekdays.clear();

        assert_eq!(calendar.weekday(&GameTime::start()), 0);
    }
}
