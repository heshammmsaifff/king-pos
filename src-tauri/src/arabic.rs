//! Arabic text preparation for ESC/POS thermal printers.
//!
//! Thermal printers have no Unicode shaping engine: they print one byte per
//! glyph, left to right, from a single code page. Sending raw UTF-8 Arabic
//! therefore comes out as garbage. To print readable Arabic we must:
//!   1. Shape  — replace each Arabic letter with its contextual presentation
//!      form (isolated / initial / medial / final) and join لا ligatures.
//!   2. Reorder — reverse the Arabic runs so that printing them left-to-right
//!      renders right-to-left text correctly (digits/Latin stay in order).
//!   3. Encode — map the resulting characters onto the printer's code page
//!      (CP864 or Windows-1256), since it cannot accept UTF-8.

/// Per-letter joining behaviour and presentation forms.
/// (base, isolated, final, initial, medial, joins_to_next)
/// `joins_to_next == false` marks the right-joining-only letters
/// (ا د ذ ر ز و and friends) which never connect to the following character.
const LETTERS: &[(char, char, char, char, char, bool)] = &[
    ('\u{0621}', '\u{FE80}', '\u{FE80}', '\u{FE80}', '\u{FE80}', false), // ء
    ('\u{0622}', '\u{FE81}', '\u{FE82}', '\u{FE81}', '\u{FE82}', false), // آ
    ('\u{0623}', '\u{FE83}', '\u{FE84}', '\u{FE83}', '\u{FE84}', false), // أ
    ('\u{0624}', '\u{FE85}', '\u{FE86}', '\u{FE85}', '\u{FE86}', false), // ؤ
    ('\u{0625}', '\u{FE87}', '\u{FE88}', '\u{FE87}', '\u{FE88}', false), // إ
    ('\u{0626}', '\u{FE89}', '\u{FE8A}', '\u{FE8B}', '\u{FE8C}', true),  // ئ
    ('\u{0627}', '\u{FE8D}', '\u{FE8E}', '\u{FE8D}', '\u{FE8E}', false), // ا
    ('\u{0628}', '\u{FE8F}', '\u{FE90}', '\u{FE91}', '\u{FE92}', true),  // ب
    ('\u{0629}', '\u{FE93}', '\u{FE94}', '\u{FE93}', '\u{FE94}', false), // ة
    ('\u{062A}', '\u{FE95}', '\u{FE96}', '\u{FE97}', '\u{FE98}', true),  // ت
    ('\u{062B}', '\u{FE99}', '\u{FE9A}', '\u{FE9B}', '\u{FE9C}', true),  // ث
    ('\u{062C}', '\u{FE9D}', '\u{FE9E}', '\u{FE9F}', '\u{FEA0}', true),  // ج
    ('\u{062D}', '\u{FEA1}', '\u{FEA2}', '\u{FEA3}', '\u{FEA4}', true),  // ح
    ('\u{062E}', '\u{FEA5}', '\u{FEA6}', '\u{FEA7}', '\u{FEA8}', true),  // خ
    ('\u{062F}', '\u{FEA9}', '\u{FEAA}', '\u{FEA9}', '\u{FEAA}', false), // د
    ('\u{0630}', '\u{FEAB}', '\u{FEAC}', '\u{FEAB}', '\u{FEAC}', false), // ذ
    ('\u{0631}', '\u{FEAD}', '\u{FEAE}', '\u{FEAD}', '\u{FEAE}', false), // ر
    ('\u{0632}', '\u{FEAF}', '\u{FEB0}', '\u{FEAF}', '\u{FEB0}', false), // ز
    ('\u{0633}', '\u{FEB1}', '\u{FEB2}', '\u{FEB3}', '\u{FEB4}', true),  // س
    ('\u{0634}', '\u{FEB5}', '\u{FEB6}', '\u{FEB7}', '\u{FEB8}', true),  // ش
    ('\u{0635}', '\u{FEB9}', '\u{FEBA}', '\u{FEBB}', '\u{FEBC}', true),  // ص
    ('\u{0636}', '\u{FEBD}', '\u{FEBE}', '\u{FEBF}', '\u{FEC0}', true),  // ض
    ('\u{0637}', '\u{FEC1}', '\u{FEC2}', '\u{FEC3}', '\u{FEC4}', true),  // ط
    ('\u{0638}', '\u{FEC5}', '\u{FEC6}', '\u{FEC7}', '\u{FEC8}', true),  // ظ
    ('\u{0639}', '\u{FEC9}', '\u{FECA}', '\u{FECB}', '\u{FECC}', true),  // ع
    ('\u{063A}', '\u{FECD}', '\u{FECE}', '\u{FECF}', '\u{FED0}', true),  // غ
    ('\u{0641}', '\u{FED1}', '\u{FED2}', '\u{FED3}', '\u{FED4}', true),  // ف
    ('\u{0642}', '\u{FED5}', '\u{FED6}', '\u{FED7}', '\u{FED8}', true),  // ق
    ('\u{0643}', '\u{FED9}', '\u{FEDA}', '\u{FEDB}', '\u{FEDC}', true),  // ك
    ('\u{0644}', '\u{FEDD}', '\u{FEDE}', '\u{FEDF}', '\u{FEE0}', true),  // ل
    ('\u{0645}', '\u{FEE1}', '\u{FEE2}', '\u{FEE3}', '\u{FEE4}', true),  // م
    ('\u{0646}', '\u{FEE5}', '\u{FEE6}', '\u{FEE7}', '\u{FEE8}', true),  // ن
    ('\u{0647}', '\u{FEE9}', '\u{FEEA}', '\u{FEEB}', '\u{FEEC}', true),  // ه
    ('\u{0648}', '\u{FEED}', '\u{FEEE}', '\u{FEED}', '\u{FEEE}', false), // و
    ('\u{0649}', '\u{FEEF}', '\u{FEF0}', '\u{FEEF}', '\u{FEF0}', false), // ى
    ('\u{064A}', '\u{FEF1}', '\u{FEF2}', '\u{FEF3}', '\u{FEF4}', true),  // ي
];

fn lookup(c: char) -> Option<&'static (char, char, char, char, char, bool)> {
    LETTERS.iter().find(|e| e.0 == c)
}

/// True for Arabic diacritics (harakat), which don't affect joining and are
/// dropped before printing (most thermal fonts can't render them).
fn is_diacritic(c: char) -> bool {
    matches!(c, '\u{064B}'..='\u{0652}' | '\u{0653}'..='\u{065F}' | '\u{0670}')
}

fn is_arabic(c: char) -> bool {
    matches!(c, '\u{0600}'..='\u{06FF}' | '\u{FB50}'..='\u{FEFF}')
}

/// Invisible bidi/formatting control marks that locale-aware date/number
/// formatting inserts (LRM/RLM, isolates, Arabic letter mark…). They must be
/// dropped before printing, otherwise they map to '?' on the code page.
fn is_ignorable(c: char) -> bool {
    matches!(c,
        '\u{200B}'..='\u{200F}' | // ZWSP, ZWNJ, ZWJ, LRM, RLM
        '\u{202A}'..='\u{202E}' | // LRE, RLE, PDF, LRO, RLO
        '\u{2066}'..='\u{2069}' | // LRI, RLI, FSI, PDI
        '\u{061C}' |              // Arabic letter mark
        '\u{FEFF}'                // ZWNBSP / BOM
    )
}

/// Whether a character forces right-to-left reordering. Arabic LETTERS do;
/// Arabic-Indic DIGITS (and numeric separators) do NOT — numbers/dates should
/// keep their natural left-to-right order inside a line.
fn is_rtl(c: char) -> bool {
    is_arabic(c) && !matches!(c, '\u{0660}'..='\u{0669}' | '\u{066B}' | '\u{066C}')
}

/// Replace Arabic letters with their contextual presentation forms and merge
/// lam-alef pairs into their single ligature glyph.
fn shape(input: &str) -> String {
    let chars: Vec<char> = input
        .chars()
        .filter(|c| !is_diacritic(*c) && !is_ignorable(*c))
        .collect();
    let mut out: Vec<char> = Vec::with_capacity(chars.len());
    let mut i = 0;

    while i < chars.len() {
        let c = chars[i];
        let entry = match lookup(c) {
            Some(e) => e,
            None => {
                out.push(c);
                i += 1;
                continue;
            }
        };

        // Lam followed by an Alef variant becomes a single ligature glyph.
        if c == '\u{0644}' && i + 1 < chars.len() {
            let lig = match chars[i + 1] {
                '\u{0622}' => Some(('\u{FEF5}', '\u{FEF6}')), // لآ
                '\u{0623}' => Some(('\u{FEF7}', '\u{FEF8}')), // لأ
                '\u{0625}' => Some(('\u{FEF9}', '\u{FEFA}')), // لإ
                '\u{0627}' => Some(('\u{FEFB}', '\u{FEFC}')), // لا
                _ => None,
            };
            if let Some((isolated, final_form)) = lig {
                // The ligature connects to the right only, so it takes its final
                // form when the preceding letter joins forward.
                let joined_before = i > 0
                    && lookup(chars[i - 1]).map(|p| p.5).unwrap_or(false);
                out.push(if joined_before { final_form } else { isolated });
                i += 2;
                continue;
            }
        }

        // Does the previous letter connect forward into this one?
        let joined_before = i > 0 && lookup(chars[i - 1]).map(|p| p.5).unwrap_or(false);
        // Does this letter connect forward, and is the next one an Arabic letter?
        let joined_after = entry.5 && i + 1 < chars.len() && lookup(chars[i + 1]).is_some();

        let glyph = match (joined_before, joined_after) {
            (false, false) => entry.1, // isolated
            (true, false) => entry.2,  // final
            (false, true) => entry.3,  // initial
            (true, true) => entry.4,   // medial
        };
        out.push(glyph);
        i += 1;
    }

    out.into_iter().collect()
}

/// Reverse the visual order of a shaped line so a left-to-right printer renders
/// it right-to-left. Runs of Latin text and numbers keep their internal order
/// (a simplified bidi pass good enough for receipts).
fn reorder_line(line: &str) -> String {
    // Drop invisible formatting marks first (they'd become '?' on the printer).
    let chars: Vec<char> = line.chars().filter(|c| !is_ignorable(*c)).collect();
    // Lines with no Arabic letters at all are left completely untouched.
    if !chars.iter().any(|c| is_rtl(*c)) {
        return chars.into_iter().collect();
    }

    // Split into runs: "neutral/LTR" vs "Arabic", then emit them reversed while
    // keeping each LTR run's own character order.
    let mut runs: Vec<(bool, Vec<char>)> = Vec::new(); // (is_rtl, chars)
    for c in chars {
        let rtl = is_rtl(c);
        match runs.last_mut() {
            Some((last_rtl, buf)) if *last_rtl == rtl => buf.push(c),
            _ => runs.push((rtl, vec![c])),
        }
    }

    // Trailing spaces of an LTR run belong between runs; simply reverse run
    // order and reverse the characters inside RTL runs.
    let mut out = String::with_capacity(line.len());
    for (rtl, buf) in runs.into_iter().rev() {
        if rtl {
            out.extend(buf.into_iter().rev());
        } else {
            out.extend(buf);
        }
    }
    out
}

/// Shape + visually order one line for rendering to a bitmap (image printing).
/// Returns presentation-form glyphs in left-to-right visual order, so a renderer
/// can lay them out left-to-right and get correct connected RTL Arabic.
pub fn shape_for_display(line: &str) -> String {
    reorder_line(&shape(line))
}
