mod common;

use common::*;
use rstest::rstest;
use taleward_lib::commands::campaign::current;
use taleward_lib::commands::time::{advance, set_calendar_to, set_time, set_weather_to};
use taleward_lib::domain::calendar::{Calendar, GameTime, Month};
use taleward_lib::domain::campaign::{Weather, WeatherKind};
use taleward_lib::domain::settings::Locale;
use taleward_lib::error::AppError;
use taleward_lib::undo::undo;

fn at(year: i32, month: u32, day: u32, hour: u32, minute: u32) -> GameTime {
    GameTime {
        year,
        month,
        day,
        hour,
        minute,
    }
}

fn weather(kind: WeatherKind, note: Option<&str>) -> Weather {
    Weather {
        kind,
        note: note.map(Into::into),
    }
}

#[rstest]
fn a_new_campaign_starts_at_the_default_time_on_a_monday(world: World) {
    let campaign = current(&world.state).unwrap().unwrap();

    assert_eq!(campaign.game_time, GameTime::start());
    assert_eq!(campaign.weekday, 0);
    assert_eq!(campaign.weather, None);
}

#[rstest]
#[case::one_hour(60, at(1, 1, 1, 9, 0))]
#[case::one_day(1440, at(1, 1, 2, 8, 0))]
fn time_advance_moves_the_clock_and_the_weekday(
    world: World,
    #[case] minutes: u32,
    #[case] expected: GameTime,
) {
    let campaign = advance(&world.state, minutes).unwrap();

    assert_eq!(campaign.game_time, expected);
    assert_eq!(campaign.weekday, u32::from(minutes == 1440));
}

#[rstest]
fn advance_persists_across_reads(world: World) {
    advance(&world.state, 60).unwrap();

    let stored = current(&world.state).unwrap().unwrap();

    assert_eq!(stored.game_time, at(1, 1, 1, 9, 0));
}

#[rstest]
#[case::month_zero(at(1, 0, 1, 0, 0))]
#[case::month_past_end(at(1, 13, 1, 0, 0))]
#[case::day_zero(at(1, 1, 0, 0, 0))]
#[case::day_past_month(at(1, 2, 29, 0, 0))]
#[case::hour_24(at(1, 1, 1, 24, 0))]
#[case::minute_60(at(1, 1, 1, 0, 60))]
#[case::year_out_of_range(at(200_000, 1, 1, 0, 0))]
fn set_game_time_rejects_dates_that_do_not_exist(world: World, #[case] time: GameTime) {
    let result = set_time(&world.state, time);

    assert!(matches!(result, Err(AppError::InvalidInput(_))));
    assert_eq!(
        current(&world.state).unwrap().unwrap().game_time,
        GameTime::start()
    );
}

#[rstest]
fn set_game_time_accepts_dates_before_the_epoch(world: World) {
    let campaign = set_time(&world.state, at(-3, 12, 31, 23, 59)).unwrap();

    assert_eq!(campaign.game_time, at(-3, 12, 31, 23, 59));
}

#[rstest]
fn advance_fails_past_the_supported_years(world: World) {
    set_time(&world.state, at(100_000, 12, 31, 23, 59)).unwrap();

    let result = advance(&world.state, 1);

    assert!(matches!(result, Err(AppError::InvalidInput(_))));
}

#[rstest]
#[case::none(None)]
#[case::preset(Some(weather(WeatherKind::Rain, None)))]
#[case::preset_and_note(Some(weather(WeatherKind::Snow, Some("Heavy drifts"))))]
fn weather_round_trips(world: World, #[case] value: Option<Weather>) {
    set_weather_to(&world.state, Some(weather(WeatherKind::Clear, None))).unwrap();

    set_weather_to(&world.state, value.clone()).unwrap();

    assert_eq!(current(&world.state).unwrap().unwrap().weather, value);
}

#[rstest]
fn a_blank_weather_note_is_dropped(world: World) {
    let campaign =
        set_weather_to(&world.state, Some(weather(WeatherKind::Fog, Some("  ")))).unwrap();

    assert_eq!(campaign.weather, Some(weather(WeatherKind::Fog, None)));
}

fn calendar(months: &[(&str, u32)], weekdays: usize, epoch_year: i32) -> Calendar {
    Calendar {
        months: months
            .iter()
            .map(|(name, days)| Month {
                name: (*name).into(),
                days: *days,
            })
            .collect(),
        weekdays: (1..=weekdays).map(|i| format!("Day {i}")).collect(),
        epoch_year,
    }
}

#[rstest]
fn set_calendar_replaces_it_and_recomputes_the_weekday(world: World) {
    let custom = calendar(&[("Frost", 10), ("Thaw", 20)], 5, 100);
    set_time(&world.state, at(1, 1, 3, 8, 0)).unwrap();

    let campaign = set_calendar_to(&world.state, custom.clone()).unwrap();

    assert_eq!(campaign.calendar, custom);
    // 99 years of 30 days before the epoch, plus 2 days: day -2968, which is 2 modulo 5.
    assert_eq!(campaign.weekday, 2);
}

#[rstest]
fn set_calendar_clamps_the_current_game_time(world: World) {
    set_time(&world.state, at(2, 12, 31, 8, 30)).unwrap();

    let campaign = set_calendar_to(&world.state, calendar(&[("Only", 20)], 3, 1)).unwrap();

    assert_eq!(campaign.game_time, at(2, 1, 20, 8, 30));
}

#[rstest]
#[case::no_months(calendar(&[], 7, 1))]
#[case::empty_month_name(calendar(&[(" ", 10)], 7, 1))]
#[case::zero_day_month(calendar(&[("A", 0)], 7, 1))]
#[case::huge_month(calendar(&[("A", 1001)], 7, 1))]
#[case::no_weekdays(calendar(&[("A", 10)], 0, 1))]
#[case::too_many_weekdays(calendar(&[("A", 10)], 101, 1))]
#[case::epoch_out_of_range(calendar(&[("A", 10)], 7, 100_001))]
fn set_calendar_rejects_invalid_calendars(world: World, #[case] invalid: Calendar) {
    let result = set_calendar_to(&world.state, invalid);

    assert!(matches!(result, Err(AppError::InvalidInput(_))));
}

#[rstest]
fn set_calendar_rejects_blank_weekday_names(world: World) {
    let mut invalid = Calendar::gregorian(Locale::En);
    invalid.weekdays[2] = " ".into();

    assert!(set_calendar_to(&world.state, invalid).is_err());
}

#[rstest]
fn a_failed_time_write_leaves_nothing_to_undo(world: World) {
    let _ = set_time(&world.state, at(1, 13, 1, 0, 0));

    assert!(!undo(&world.state).unwrap());
}
