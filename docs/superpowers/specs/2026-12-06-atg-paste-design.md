# ATG import by paste — design (short)

**Intent:** let the user paste ATG's game JSON into a text field instead of
saving a file first, for both the startup import and the toolbar update.

**Goals:** a dialog with a text field, a "Välj fil…" button that fills it
from a file, a live check line, and a confirm button enabled only when the
text is valid. **Non-goals:** fetching from ATG; changing what import or
update do. **Anti-goals:** the file route getting worse than one extra click.

**Approaches:**
1. *One dialog for both routes (chosen).* Both "Importera från ATG"
   (startup) and "Uppdatera från ATG" (toolbar) open it; title and button
   say Importera/Uppdatera. Mirrors the existing "Importera färger" dialog.
2. Separate "Välj fil" and "Klistra in" buttons. No extra click for files,
   but crowds the toolbar.

**Decided:**
- Live check: valid → `V86 · 8 lopp · 9 dec Jägersro/Solvalla`; invalid →
  the same Swedish error the import/update would give (including "Filen
  gäller en annan omgång." for an update).
- Dropping a file on the startup screen still imports directly.
- Parsing moves from a `File` to text: `parseAtgText(text)` in
  `src/lib/atg.ts`, shared by paste and file.

**Left to the builder:** dialog layout and copy within the existing styles.
