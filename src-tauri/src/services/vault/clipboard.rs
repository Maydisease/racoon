#[cfg(target_os = "macos")]
#[allow(unexpected_cfgs)]
mod imp {
    use cocoa::appkit::{NSPasteboard, NSPasteboardTypeString};
    use cocoa::base::{id, nil, BOOL, NO};
    use cocoa::foundation::{NSAutoreleasePool, NSString};
    use objc::{msg_send, sel, sel_impl};

    pub(super) const CONCEALED_TYPE: &str = "org.nspasteboard.ConcealedType";

    pub(super) unsafe fn ns_string(text: &str) -> id {
        NSString::alloc(nil).init_str(text).autorelease()
    }

    pub(super) unsafe fn write_to(pasteboard: id, text: &str, concealed: bool) -> Option<i64> {
        pasteboard.clearContents();
        let written: BOOL = pasteboard.setString_forType(ns_string(text), NSPasteboardTypeString);
        if concealed {
            pasteboard.setString_forType(ns_string(""), ns_string(CONCEALED_TYPE));
        }
        (written != NO).then(|| change_count_of(pasteboard))
    }

    pub(super) unsafe fn change_count_of(pasteboard: id) -> i64 {
        msg_send![pasteboard, changeCount]
    }

    pub(super) unsafe fn clear_if_unchanged_on(pasteboard: id, expected_count: i64) -> bool {
        let unchanged = change_count_of(pasteboard) == expected_count;
        if unchanged {
            pasteboard.clearContents();
        }
        unchanged
    }

    fn with_general<T>(f: impl FnOnce(id) -> T) -> T {
        unsafe {
            let pool = NSAutoreleasePool::new(nil);
            let result = f(NSPasteboard::generalPasteboard(nil));
            pool.drain();
            result
        }
    }

    pub fn write(text: &str, concealed: bool) -> Option<i64> {
        with_general(|pasteboard| unsafe { write_to(pasteboard, text, concealed) })
    }

    pub fn clear_if_unchanged(expected_count: i64) -> bool {
        with_general(|pasteboard| unsafe { clear_if_unchanged_on(pasteboard, expected_count) })
    }
}

#[cfg(not(target_os = "macos"))]
mod imp {
    pub fn write(_text: &str, _concealed: bool) -> Option<i64> {
        None
    }

    pub fn clear_if_unchanged(_expected_count: i64) -> bool {
        false
    }
}

pub use imp::{clear_if_unchanged, write};

#[cfg(all(test, target_os = "macos"))]
#[allow(unexpected_cfgs)]
mod tests {
    use std::ffi::CStr;
    use std::os::raw::c_char;

    use cocoa::appkit::{NSPasteboard, NSPasteboardTypeString};
    use cocoa::base::{id, nil, BOOL, NO};
    use cocoa::foundation::NSAutoreleasePool;
    use objc::{msg_send, sel, sel_impl};

    use super::imp::{change_count_of, clear_if_unchanged_on, ns_string, write_to, CONCEALED_TYPE};

    unsafe fn read_string(pasteboard: id) -> Option<String> {
        let value: id = pasteboard.stringForType(NSPasteboardTypeString);
        if value == nil {
            return None;
        }
        let utf8: *const c_char = msg_send![value, UTF8String];
        Some(CStr::from_ptr(utf8).to_str().unwrap().to_string())
    }

    unsafe fn is_concealed(pasteboard: id) -> bool {
        let types: id = msg_send![pasteboard, types];
        let contains: BOOL = msg_send![types, containsObject: ns_string(CONCEALED_TYPE)];
        contains != NO
    }

    #[test]
    fn writes_concealed_text_and_clears_only_when_unchanged() {
        unsafe {
            let pool = NSAutoreleasePool::new(nil);
            let pasteboard = NSPasteboard::pasteboardWithUniqueName(nil);

            let secret_count = write_to(pasteboard, "pässword-密码-🔑", true).expect("write should succeed");
            assert_eq!(read_string(pasteboard).as_deref(), Some("pässword-密码-🔑"));
            assert_eq!(change_count_of(pasteboard), secret_count);
            assert!(is_concealed(pasteboard));

            let other_count = write_to(pasteboard, "someone-else-copied-this", false).unwrap();
            assert_ne!(other_count, secret_count);
            assert!(!is_concealed(pasteboard));
            assert!(!clear_if_unchanged_on(pasteboard, secret_count), "must not clear after another copy");
            assert_eq!(read_string(pasteboard).as_deref(), Some("someone-else-copied-this"));

            assert!(clear_if_unchanged_on(pasteboard, other_count));
            assert_eq!(read_string(pasteboard), None);

            pasteboard.releaseGlobally();
            pool.drain();
        }
    }
}
