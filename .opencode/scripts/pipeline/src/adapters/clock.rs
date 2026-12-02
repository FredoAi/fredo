//! `SystemClock` — the `Clock` port.

use crate::prelude::*;


/// The real wall clock.
pub(crate) struct SystemClock;


impl Clock for SystemClock {
    fn now_rfc3339(&self) -> String {
        chrono::Utc::now().to_rfc3339()
    }
}
