//! Backup stamps such as `20261124T142200Z`: building, validating and reading them.

use crate::db;
use crate::error::AppError;
use rusqlite::Connection;

/// The date and time in a stamp such as `20261124T142200Z`, when they are possible.
pub(super) fn fields(stamp: &str) -> Option<[u32; 6]> {
    let bytes = stamp.as_bytes();
    if bytes.len() != 16 || bytes[8] != b'T' || bytes[15] != b'Z' {
        return None;
    }
    let num = |range: std::ops::Range<usize>| {
        let digits = stamp.get(range)?;
        if digits.bytes().all(|b| b.is_ascii_digit()) {
            digits.parse::<u32>().ok()
        } else {
            None
        }
    };
    let [y, mo, d, h, mi, s] = [
        num(0..4)?,
        num(4..6)?,
        num(6..8)?,
        num(9..11)?,
        num(11..13)?,
        num(13..15)?,
    ];
    let leap = y % 4 == 0 && (y % 100 != 0 || y % 400 == 0);
    let days = match mo {
        1 | 3 | 5 | 7 | 8 | 10 | 12 => 31,
        4 | 6 | 9 | 11 => 30,
        2 if leap => 29,
        2 => 28,
        _ => return None,
    };
    (d >= 1 && d <= days && h < 24 && mi < 60 && s < 60).then_some([y, mo, d, h, mi, s])
}

/// Seconds since the Unix epoch of a stamp.
pub(super) fn stamp_secs(stamp: &str) -> Option<u64> {
    let [y, mo, d, h, mi, s] = fields(stamp)?.map(u64::from);
    // Days since 1970-01-01 (proleptic Gregorian calendar).
    let y = if mo <= 2 { y - 1 } else { y };
    let era = y / 400;
    let yoe = y - era * 400;
    let doy = (153 * (if mo > 2 { mo - 3 } else { mo + 9 }) + 2) / 5 + d - 1;
    let doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
    let days = (era * 146_097 + doe).checked_sub(719_468)?;
    Some(days * 86_400 + h * 3600 + mi * 60 + s)
}

/// `20261124T142200Z` from an ISO 8601 time; safe in file names on every OS.
pub(super) fn stamp_of(iso: &str) -> String {
    let digits: String = iso
        .chars()
        .take(19)
        .filter(char::is_ascii_alphanumeric)
        .collect();
    format!("{digits}Z")
}

pub(super) fn iso_of(stamp: &str) -> String {
    format!(
        "{}-{}-{}T{}:{}:{}Z",
        &stamp[..4],
        &stamp[4..6],
        &stamp[6..8],
        &stamp[9..11],
        &stamp[11..13],
        &stamp[13..15]
    )
}

/// The stamp of the current time.
pub(super) fn now_stamp() -> Result<String, AppError> {
    Ok(stamp_of(&db::now(&Connection::open_in_memory()?)?))
}
