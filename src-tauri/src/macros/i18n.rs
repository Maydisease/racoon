/// Pick a static localized string slice based on the active desktop locale.
#[macro_export]
macro_rules! tr {
    ($cn:expr, $tw:expr, $en:expr) => {
        $crate::controller::locale::pick($cn, $tw, $en)
    };
}

/// Format a localized `String` with compile-time format-argument verification across all 3 locales.
#[macro_export]
macro_rules! tr_fmt {
    ($cn:expr, $tw:expr, $en:expr, $($arg:tt)*) => {
        match $crate::controller::locale::current_locale() {
            $crate::controller::locale::Locale::ZhCn => format!($cn, $($arg)*),
            $crate::controller::locale::Locale::ZhTw => format!($tw, $($arg)*),
            $crate::controller::locale::Locale::En => format!($en, $($arg)*),
        }
    };
}
