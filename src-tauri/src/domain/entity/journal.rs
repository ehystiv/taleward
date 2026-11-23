use crate::domain::calendar::GameTime;
use crate::error::AppError;
use serde::{Deserialize, Serialize};
use specta::Type;

/// When a journal entry happened: in the game world or in real life (ISO `YYYY-MM-DD`).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(tag = "kind", rename_all = "snake_case", deny_unknown_fields)]
pub enum JournalDate {
    Game(GameTime),
    Real { date: String },
}

/// Journal `data`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(deny_unknown_fields)]
pub struct JournalData {
    pub date: JournalDate,
}

impl JournalData {
    /// Checks a real date; a game date is checked against the calendar by the caller.
    pub fn validate(&self) -> Result<(), AppError> {
        match &self.date {
            JournalDate::Real { date } if !is_iso_date(date) => Err(AppError::InvalidInput(
                "the date is not a valid YYYY-MM-DD".into(),
            )),
            _ => Ok(()),
        }
    }
}

fn is_iso_date(text: &str) -> bool {
    let parts: Vec<&str> = text.split('-').collect();
    let [year, month, day] = parts[..] else {
        return false;
    };
    let number = |s: &str, len: usize| {
        (s.len() == len && s.bytes().all(|b| b.is_ascii_digit()))
            .then(|| s.parse::<u32>().ok())
            .flatten()
    };
    let (Some(year), Some(month), Some(day)) = (number(year, 4), number(month, 2), number(day, 2))
    else {
        return false;
    };
    let leap = year % 4 == 0 && (year % 100 != 0 || year % 400 == 0);
    let last = match month {
        1 | 3 | 5 | 7 | 8 | 10 | 12 => 31,
        4 | 6 | 9 | 11 => 30,
        2 if leap => 29,
        2 => 28,
        _ => return false,
    };
    (1..=last).contains(&day)
}

#[cfg(test)]
mod tests {
    use super::*;
    use rstest::rstest;
    use serde_json::json;

    fn real(date: &str) -> JournalData {
        JournalData {
            date: JournalDate::Real { date: date.into() },
        }
    }

    #[rstest]
    #[case("2026-11-23")]
    #[case("2024-02-29")]
    #[case("2000-02-29")]
    #[case("1999-12-31")]
    fn accepts_real_iso_dates(#[case] date: &str) {
        assert!(real(date).validate().is_ok());
    }

    #[rstest]
    #[case::not_a_date("yesterday")]
    #[case::empty("")]
    #[case::month_13("2026-13-01")]
    #[case::month_0("2026-00-10")]
    #[case::day_0("2026-01-00")]
    #[case::day_32("2026-01-32")]
    #[case::april_31("2026-04-31")]
    #[case::not_leap("2026-02-29")]
    #[case::century_not_leap("1900-02-29")]
    #[case::short_year("26-01-01")]
    #[case::slashes("2026/01/01")]
    #[case::signs("+026-01-01")]
    #[case::extra_part("2026-01-01-01")]
    fn rejects_bad_real_dates(#[case] date: &str) {
        assert!(matches!(
            real(date).validate(),
            Err(AppError::InvalidInput(_))
        ));
    }

    #[test]
    fn game_dates_are_left_to_the_calendar_check() {
        let data = JournalData {
            date: JournalDate::Game(GameTime::start()),
        };

        assert!(data.validate().is_ok());
    }

    #[rstest]
    #[case::game(json!({"date":{"kind":"game","year":1,"month":2,"day":3,"hour":4,"minute":5}}))]
    #[case::real(json!({"date":{"kind":"real","date":"2026-01-01"}}))]
    fn the_stored_shape_round_trips(#[case] value: serde_json::Value) {
        let data: JournalData = serde_json::from_value(value.clone()).unwrap();

        assert_eq!(serde_json::to_value(data).unwrap(), value);
    }

    #[rstest]
    #[case::missing_date(json!({}))]
    #[case::unknown_kind(json!({"date":{"kind":"lunar","date":"x"}}))]
    #[case::extra_field(json!({"date":{"kind":"real","date":"2026-01-01","x":1}}))]
    fn rejects_malformed_shapes(#[case] value: serde_json::Value) {
        assert!(serde_json::from_value::<JournalData>(value).is_err());
    }
}
