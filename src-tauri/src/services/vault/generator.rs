use rand::rngs::OsRng;
use rand::seq::SliceRandom;
use serde::Deserialize;
use zeroize::{Zeroize, Zeroizing};

use super::error::{VaultError, VaultResult};
use super::types::Strength;

const LOWERCASE: &str = "abcdefghijklmnopqrstuvwxyz";
const UPPERCASE: &str = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
const DIGITS: &str = "0123456789";
const SYMBOLS: &str = "!@#$%^&*()-_=+[]{};:,.?/";
const AMBIGUOUS: &str = "0O1lI|";

pub const MIN_LENGTH: usize = 8;
pub const MAX_LENGTH: usize = 128;

#[derive(Deserialize)]
pub struct GeneratorOptions {
    pub length: usize,
    pub lowercase: bool,
    pub uppercase: bool,
    pub digits: bool,
    pub symbols: bool,
    pub exclude_ambiguous: bool,
}

pub fn generate(options: &GeneratorOptions) -> VaultResult<Zeroizing<String>> {
    if !(MIN_LENGTH..=MAX_LENGTH).contains(&options.length) {
        return Err(VaultError::invalid(format!("密码长度需在 {MIN_LENGTH} 到 {MAX_LENGTH} 之间")));
    }
    let classes: Vec<Vec<char>> = [
        (options.lowercase, LOWERCASE),
        (options.uppercase, UPPERCASE),
        (options.digits, DIGITS),
        (options.symbols, SYMBOLS),
    ]
    .into_iter()
    .filter(|(enabled, _)| *enabled)
    .map(|(_, charset)| charset.chars().filter(|c| !(options.exclude_ambiguous && AMBIGUOUS.contains(*c))).collect())
    .collect();
    if classes.is_empty() {
        return Err(VaultError::invalid("至少选择一种字符类型"));
    }

    let pool: Vec<char> = classes.concat();
    let mut rng = OsRng;
    let mut chars: Vec<char> = classes.iter().filter_map(|class| class.choose(&mut rng).copied()).collect();
    while chars.len() < options.length {
        chars.extend(pool.choose(&mut rng));
    }
    chars.shuffle(&mut rng);
    let password = Zeroizing::new(chars.iter().collect::<String>());
    chars.zeroize();
    Ok(password)
}

fn humanize_duration(seconds: f64) -> String {
    const MINUTE: f64 = 60.0;
    const HOUR: f64 = MINUTE * 60.0;
    const DAY: f64 = HOUR * 24.0;
    const MONTH: f64 = DAY * 30.0;
    const YEAR: f64 = DAY * 365.0;
    match seconds {
        s if s < 1.0 => "不到 1 秒".to_string(),
        s if s < MINUTE => format!("{} 秒", s as u64),
        s if s < HOUR => format!("{} 分钟", (s / MINUTE) as u64),
        s if s < DAY => format!("{} 小时", (s / HOUR) as u64),
        s if s < MONTH => format!("{} 天", (s / DAY) as u64),
        s if s < YEAR => format!("{} 个月", (s / MONTH) as u64),
        s if s < YEAR * 100.0 => format!("{} 年", (s / YEAR) as u64),
        _ => "数百年以上".to_string(),
    }
}

pub fn estimate_strength(password: &str) -> Strength {
    let entropy = zxcvbn::zxcvbn(password, &[]);
    let guesses_log10 = entropy.guesses_log10();
    let seconds = if guesses_log10.is_finite() { 10f64.powf(guesses_log10 - 4.0) } else { 0.0 };
    Strength { score: u8::from(entropy.score()), crack_time: humanize_duration(seconds) }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn options(length: usize) -> GeneratorOptions {
        GeneratorOptions { length, lowercase: true, uppercase: true, digits: true, symbols: true, exclude_ambiguous: false }
    }

    #[test]
    fn generates_requested_length_with_every_class() {
        for length in [MIN_LENGTH, 20, MAX_LENGTH] {
            for _ in 0..50 {
                let password = generate(&options(length)).unwrap();
                assert_eq!(password.chars().count(), length);
                for charset in [LOWERCASE, UPPERCASE, DIGITS, SYMBOLS] {
                    assert!(password.chars().any(|c| charset.contains(c)), "missing a class from {charset}");
                }
            }
        }
    }

    #[test]
    fn honours_class_selection_and_ambiguous_exclusion() {
        let digits_only = GeneratorOptions { lowercase: false, uppercase: false, symbols: false, ..options(64) };
        assert!(generate(&digits_only).unwrap().chars().all(|c| c.is_ascii_digit()));

        let unambiguous = GeneratorOptions { exclude_ambiguous: true, ..options(MAX_LENGTH) };
        for _ in 0..50 {
            assert!(!generate(&unambiguous).unwrap().chars().any(|c| AMBIGUOUS.contains(c)));
        }
    }

    #[test]
    fn rejects_bad_options() {
        assert!(generate(&options(MIN_LENGTH - 1)).is_err());
        assert!(generate(&options(MAX_LENGTH + 1)).is_err());
        let nothing = GeneratorOptions { lowercase: false, uppercase: false, digits: false, symbols: false, ..options(16) };
        assert!(generate(&nothing).is_err());
    }

    #[test]
    fn consecutive_passwords_differ() {
        assert_ne!(*generate(&options(24)).unwrap(), *generate(&options(24)).unwrap());
    }

    #[test]
    fn strength_separates_weak_from_strong() {
        let weak = estimate_strength("password123");
        let strong = estimate_strength(&generate(&options(24)).unwrap());
        assert!(weak.score <= 1, "weak score was {}", weak.score);
        assert_eq!(strong.score, 4);
        assert_eq!(estimate_strength("").score, 0);
        assert_eq!(strong.crack_time, "数百年以上");
    }
}
