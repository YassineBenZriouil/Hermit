//! Installed monospace font families, for the Settings font picker.

/// Bundled with the app (src/assets/fonts), so it's listed even though it isn't installed.
const BUNDLED: &str = "IBM Plex Mono";

/// Sorted, de-duplicated family names, the bundled font first. Scans the system font folders,
/// which takes a moment, so call it off the main thread.
pub fn monospace_families() -> Vec<String> {
    let mut db = fontdb::Database::new();
    db.load_system_fonts();
    let mut families: Vec<String> = db
        .faces()
        .filter(|face| face.monospaced)
        .filter_map(|face| face.families.first().map(|(name, _)| name.clone()))
        .filter(|name| name != BUNDLED && !name.starts_with('.'))
        .collect();
    families.sort_by_key(|name| name.to_lowercase());
    families.dedup();
    families.insert(0, BUNDLED.into());
    families
}
