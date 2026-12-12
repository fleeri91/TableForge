import { useState, useEffect, useRef } from 'react';
import { Save, FolderOpen, FileText, RotateCcw, Sun, Moon, Trash2, Link, Trophy, ClipboardPaste, FileJson, RefreshCw, ListOrdered } from 'lucide-react';
import { toast } from 'sonner';
import { TableEditor } from './components/TableEditor';
import { RankingView } from './components/RankingView';
import { loadTable, matchesSaved, type TableState } from './components/table/tableState';
import { TABLE_TEMPLATES, type TableTemplate } from './config/templates';
import { getGameTypeColor } from './config/gameTypes';
import { decodeShare, encodeShare, readShareToken, shareUrl } from './lib/share';
import { applyAtgUpdate, atgToTable, parseAtgText, removeAtgPart, type AtgGame, type AtgPart } from './lib/atg';
import { AtgImportDialog } from './components/AtgImportDialog';
import { readAtgParts } from './lib/atgParts';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Separator } from '@/components/ui/separator';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Toaster } from '@/components/ui/sonner';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { ButtonGroup } from '@/components/ui/button-group';
import {
  Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList,
} from '@/components/ui/command';

// ── Saved tables registry ────────────────────────────────────────────────────
// Named snapshots live under their own localStorage key; a lightweight
// registry (name, template, timestamp, key) is kept alongside so the UI can
// list and manage them without loading every snapshot's data.

interface SavedTable {
  id: string;
  name: string;
  templateId: string | null;
  dataKey: string;
  savedAt: number;
}

type ActiveSlot =
  | { kind: 'draft'; templateId: string | null }
  | { kind: 'save'; saveId: string }
  | { kind: 'shared' };

const REGISTRY_KEY = 'tableforge:registry';
// Working copy for a table opened from a share link. The link itself stays
// the source of truth (TableEditor is seeded from it, not from this key), so
// this only matters for Save — which copies it into a regular save.
const SHARED_KEY = 'tableforge:shared';

function uid() { return crypto.randomUUID(); }

// A save's own data key holds the last-persisted snapshot; edits made after
// loading it go to this separate working-copy key instead, so typing (or
// Reset) never mutates the snapshot until Save/Update is clicked.
function draftKeyForSave(saveId: string) { return `tableforge:save-draft:${saveId}`; }

// Unsaved working copy for a game type. It survives a page reload, but
// choosing a game type always starts from a fresh table, so it's cleared then.
function draftKeyForTemplate(templateId: string) { return `tableforge-${templateId}`; }

function clearTemplateDraft(templateId: string) {
  try { localStorage.removeItem(draftKeyForTemplate(templateId)); }
  catch { /* storage unavailable */ }
}

// ── Session in the URL ───────────────────────────────────────────────────────
// The open table is mirrored into the URL fragment — `#g=<templateId>` for a
// game-type draft, `#s=<saveId>` for a save (a shared table keeps its own
// `#t=` link) — so a page refresh reopens it instead of the startup screen.
// The table's contents already survive a reload in localStorage; this only
// records which one is open.
const SESSION_TEMPLATE_PARAM = 'g';
const SESSION_SAVE_PARAM = 's';

function sessionHash(slot: ActiveSlot, templateId: string): string {
  return slot.kind === 'save'
    ? `#${SESSION_SAVE_PARAM}=${encodeURIComponent(slot.saveId)}`
    : `#${SESSION_TEMPLATE_PARAM}=${encodeURIComponent(templateId)}`;
}

function restoreSession(
  registry: SavedTable[],
): { template: TableTemplate; slot: ActiveSlot } | null {
  const params = new URLSearchParams(window.location.hash.replace(/^#/, ''));
  const saveId = params.get(SESSION_SAVE_PARAM);
  if (saveId) {
    const entry = registry.find(s => s.id === saveId);
    if (!entry) return null;
    const template = TABLE_TEMPLATES.find(t => t.id === entry.templateId) ?? TABLE_TEMPLATES[0];
    return { template, slot: { kind: 'save', saveId } };
  }
  const templateId = params.get(SESSION_TEMPLATE_PARAM);
  const template = templateId ? TABLE_TEMPLATES.find(t => t.id === templateId) : undefined;
  return template ? { template, slot: { kind: 'draft', templateId: template.id } } : null;
}

function loadRegistry(): SavedTable[] {
  try {
    const raw = JSON.parse(localStorage.getItem(REGISTRY_KEY) ?? '[]');
    return Array.isArray(raw) ? raw : [];
  } catch { return []; }
}

// Per-cell marks a table can hold. Any of them means the user has put work
// into the table.
const MARK_KEYS = [
  'cellColors', 'cellEmojis', 'cellDisabled', 'cellHandicaps',
  'cellTrends', 'cellElite', 'cellEliteTrainer',
] as const;

// Whether an unsaved table differs from a fresh one of its template: any
// cell mark, a race set to another distance or start method, or a deleted
// row.
function hasWork(snapshot: Record<string, unknown> | null, template: TableTemplate): boolean {
  if (!snapshot) return false;
  const marked = MARK_KEYS.some(k => {
    const v = snapshot[k];
    return v !== null && typeof v === 'object' && Object.keys(v).length > 0;
  });
  if (marked) return true;
  const cols = snapshot.columns as { distance?: string; startMethod?: string }[] | undefined;
  if (cols?.some(c => (c.distance ?? 'M') !== 'M' || (c.startMethod ?? 'A') !== 'A')) return true;
  const rows = snapshot.rows as unknown[] | undefined;
  return Array.isArray(rows) && rows.length !== template.rows;
}

function formatRelative(ts: number): string {
  const diff = Date.now() - ts;
  const min = 60_000, hr = 3_600_000, day = 86_400_000;
  if (diff < min) return 'nyss';
  if (diff < hr) return `${Math.floor(diff / min)} min sedan`;
  if (diff < day) return `${Math.floor(diff / hr)} tim sedan`;
  if (diff < day * 7) return `${Math.floor(diff / day)} d sedan`;
  return new Date(ts).toLocaleDateString('sv-SE');
}

export function App() {
  const [isDark, setIsDark] = useState(
    () => window.matchMedia('(prefers-color-scheme: dark)').matches,
  );
  // Read once: the saved-table registry and the session (if any) in the URL.
  const [boot] = useState(() => {
    const registry = loadRegistry();
    return { registry, session: restoreSession(registry) };
  });
  const [activeTemplate, setActiveTemplate] = useState<TableTemplate | null>(
    boot.session?.template ?? null,
  );
  const [resetCount, setResetCount] = useState(0);
  const [activeSlot, setActiveSlot] = useState<ActiveSlot>(
    boot.session?.slot ?? { kind: 'draft', templateId: null },
  );
  const [savedTables, setSavedTables] = useState<SavedTable[]>(boot.registry);
  const [saveOpen, setSaveOpen] = useState(false);
  const [loadOpen, setLoadOpen] = useState(false);
  const [saveName, setSaveName] = useState('');
  // Destructive actions wait for confirmation in an AlertDialog.
  const [resetOpen, setResetOpen] = useState(false);
  // A game type picked in the toolbar while the open table has unsaved work,
  // waiting for confirmation (switching starts a fresh table).
  const [pendingTemplate, setPendingTemplate] = useState<TableTemplate | null>(null);
  const [switchOpen, setSwitchOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [rankImportOpen, setRankImportOpen] = useState(false);
  // Kept after the dialog closes so its text doesn't blank mid-animation.
  const [pendingDelete, setPendingDelete] = useState<SavedTable | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);
  // The ranking view, tied to the table it was opened for: switching
  // template, loading a save or resetting changes the key and so drops back
  // to that table instead of showing a stale ranking.
  const [ranking, setRanking] = useState<{ tableKey: string; snapshot: Record<string, unknown> | null } | null>(null);
  const [started, setStarted] = useState(boot.session !== null);
  const [sharedSnapshot, setSharedSnapshot] = useState<Record<string, unknown> | null>(null);
  // The save name an ATG import suggests, for the table stored under `key`.
  const [atgName, setAtgName] = useState<{ key: string; name: string } | null>(null);
  const [sharePending, setSharePending] = useState(() => readShareToken() !== null);
  const [shareError, setShareError] = useState(false);
  const snapshotRef = useRef<Record<string, unknown> | null>(null);
  // Which way the ATG paste dialog is open, if at all.
  const [atgDialog, setAtgDialog] = useState<'import' | 'update' | null>(null);

  // Open a shared table from the URL fragment — on first load, and again if
  // another share link is pasted into the same tab (only the hash changes,
  // so the page doesn't reload).
  useEffect(() => {
    let cancelled = false;
    function openFromHash() {
      const token = readShareToken();
      if (!token) return;
      setSharePending(true);
      decodeShare(token)
        .then(({ templateId, snapshot }) => {
          if (cancelled) return;
          const t = TABLE_TEMPLATES.find(t => t.id === templateId) ?? TABLE_TEMPLATES[0];
          setActiveTemplate(t);
          setActiveSlot({ kind: 'shared' });
          setSharedSnapshot(snapshot);
          setShareError(false);
          setStarted(true);
          setResetCount(c => c + 1); // remount even if a shared table is already open
        })
        .catch(() => { if (!cancelled) setShareError(true); })
        .finally(() => { if (!cancelled) setSharePending(false); });
    }
    openFromHash();
    window.addEventListener('hashchange', openFromHash);
    return () => {
      cancelled = true;
      window.removeEventListener('hashchange', openFromHash);
    };
  }, []);

  // Keep the URL pointing at the open table (see sessionHash). replaceState
  // doesn't fire hashchange, so this never re-triggers the share loader.
  useEffect(() => {
    if (!started || !activeTemplate || activeSlot.kind === 'shared') return;
    const hash = sessionHash(activeSlot, activeTemplate.id);
    if (window.location.hash !== hash)
      history.replaceState(null, '', window.location.pathname + window.location.search + hash);
  }, [started, activeTemplate, activeSlot]);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', isDark);
  }, [isDark]);

  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const handler = (e: MediaQueryListEvent) => setIsDark(e.matches);
    mq.addEventListener('change', handler);
    return () => mq.removeEventListener('change', handler);
  }, []);

  useEffect(() => {
    try { localStorage.setItem(REGISTRY_KEY, JSON.stringify(savedTables)); }
    catch { /* storage full or unavailable */ }
  }, [savedTables]);

  // Deleting a save works from both the startup screen and the toolbar, so
  // it (and its confirmation dialog) can't depend on a table being open.
  function deleteSave(entry: SavedTable) {
    localStorage.removeItem(entry.dataKey);
    localStorage.removeItem(draftKeyForSave(entry.id));
    setSavedTables(prev => prev.filter(s => s.id !== entry.id));
    if (activeSlot.kind === 'save' && activeSlot.saveId === entry.id) {
      const fallback = TABLE_TEMPLATES.find(t => t.id === entry.templateId)
        ?? activeTemplate ?? TABLE_TEMPLATES[0];
      clearTemplateDraft(fallback.id);
      setActiveTemplate(fallback);
      setActiveSlot({ kind: 'draft', templateId: fallback.id });
      setResetCount(c => c + 1);
      // The open table flushes its working copy as it unmounts, which would
      // re-create the key removed above; remove it again once that's done.
      window.setTimeout(() => localStorage.removeItem(draftKeyForSave(entry.id)), 0);
    }
    toast.success(`"${entry.name}" raderad`);
  }

  function askDeleteSave(entry: SavedTable) {
    setPendingDelete(entry);
    setDeleteOpen(true);
  }

  const overlays = (
    <>
      <AtgImportDialog
        open={atgDialog !== null}
        onOpenChange={open => { if (!open) setAtgDialog(null); }}
        mode={atgDialog ?? 'import'}
        validate={(game, parts) => (atgDialog === 'update' ? checkAtgUpdate(game, parts) : atgToTable(game, parts))}
        onConfirm={(game, parts) => (atgDialog === 'update' ? updateFromAtgGame(game, parts) : importAtgGame(game, parts))}
        onRemovePart={removeAtgPartFromTable}
      />
      <AlertDialog open={deleteOpen} onOpenChange={setDeleteOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Radera "{pendingDelete?.name}"?</AlertDialogTitle>
            <AlertDialogDescription>
              Den sparade tabellen tas bort. Det går inte att ångra.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Avbryt</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => {
                if (pendingDelete) deleteSave(pendingDelete);
                setDeleteOpen(false);
              }}
            >
              Radera
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <Toaster theme={isDark ? 'dark' : 'light'} position="bottom-center" />
    </>
  );

  // Avoids flashing the startup screen while a share link decodes.
  if (sharePending) return null;

  // Every table belongs to a game type, so the very first thing a session
  // does is pick one — there's no "blank" table anymore.
  if (!started || !activeTemplate) {
    return (
      <>
        <StartupScreen
          savedTables={savedTables}
          shareError={shareError}
          onChoose={t => {
            clearShareHash();
            clearTemplateDraft(t.id);
            setActiveTemplate(t);
            setActiveSlot({ kind: 'draft', templateId: t.id });
            setStarted(true);
            setResetCount(c => c + 1);
          }}
          onOpenSave={loadSave}
          onDeleteSave={askDeleteSave}
          onOpenAtg={() => setAtgDialog('import')}
          onDropAtg={importAtgFile}
        />
        {overlays}
      </>
    );
  }

  // Aliased so the functions below (hoisted declarations, so TS can't narrow
  // `activeTemplate` inside them) see the non-null type too.
  const template = activeTemplate;

  const activeSave = activeSlot.kind === 'save'
    ? savedTables.find(s => s.id === activeSlot.saveId) ?? null
    : null;
  const draftKey = draftKeyForTemplate(template.id);
  const storageKey = activeSave
    ? draftKeyForSave(activeSave.id)
    : activeSlot.kind === 'shared' ? SHARED_KEY : draftKey;

  const tableKey = `${storageKey}-${resetCount}`;
  const showRanking = ranking?.tableKey === tableKey;

  // A shared table's edits live only in memory, and a reload decodes the
  // link again. Keeping the link in the address bar up to date with each
  // settled edit means a reload brings back the edited table, and copying
  // the address shares what's on screen. replaceState doesn't fire
  // hashchange, so this never re-triggers the share loader.
  function syncShareLink(snapshot: Record<string, unknown>) {
    if (activeSlot.kind !== 'shared') return;
    const before = readShareToken();
    encodeShare(template.id, snapshot)
      .then(token => {
        // If the link changed meanwhile, the table was left or another link
        // opened — don't put this one back.
        if (readShareToken() !== before || before === token) return;
        history.replaceState(null, '', shareUrl(token));
      })
      .catch(() => { /* keep the link as it was */ });
  }

  // Leaving a shared table drops its link from the address bar, so a reload
  // doesn't pull it back up over whatever was opened instead.
  function clearShareHash() {
    if (readShareToken() !== null)
      history.replaceState(null, '', window.location.pathname + window.location.search);
  }

  // Opens a board built from an ATG game, as that game type's working copy
  // — as if the game type had been picked and set up by hand.
  function importAtgGame(game: AtgGame, parts: AtgPart[]) {
    const built = atgToTable(game, parts);
    if (!built.ok) {
      toast.error(built.error);
      return;
    }
    const { template: t, state, suggestedName } = built.value;
    const key = draftKeyForTemplate(t.id);
    try {
      localStorage.setItem(key, JSON.stringify(state));
    } catch {
      toast.error('Det gick inte att spara — är lagringen full?');
      return;
    }
    clearShareHash();
    setAtgName({ key, name: suggestedName });
    setActiveTemplate(t);
    setActiveSlot({ kind: 'draft', templateId: t.id });
    setStarted(true);
    setResetCount(c => c + 1);
  }

  // What updating the open table from this game would give.
  function checkAtgUpdate(game: AtgGame, parts: AtgPart[]) {
    return applyAtgUpdate(loadTable(snapshotRef.current, template), game, template.id, parts);
  }

  // A file dropped on the startup screen imports straight away, with the
  // parts last chosen in the dialog.
  async function importAtgFile(file: File) {
    const read = parseAtgText(await file.text());
    if (read.ok) importAtgGame(read.value, readAtgParts());
    else toast.error(read.error);
  }

  // Applies a newer ATG game for the same round to the open table, keeping
  // the user's marks. The editor is remounted with the result, as when
  // loading a save: the new editor reads it during render, before the old
  // one's unmount flush writes its stale copy, and its own debounced save
  // then puts the new table back.
  function updateFromAtgGame(game: AtgGame, parts: AtgPart[]) {
    const updated = checkAtgUpdate(game, parts);
    if (!updated.ok) {
      toast.error(updated.error);
      return;
    }
    replaceOpenTable(updated.value.state, updated.value.summary);
  }

  // A part unchecked in the update dialog comes off the open table at once.
  function removeAtgPartFromTable(part: AtgPart) {
    const removed = removeAtgPart(loadTable(snapshotRef.current, template), part);
    if (removed) replaceOpenTable(removed.state, removed.summary);
  }

  // Puts a changed table in the editor, the same way for both of the above.
  function replaceOpenTable(state: TableState, summary: string) {
    if (activeSlot.kind === 'shared') {
      setSharedSnapshot(state as unknown as Record<string, unknown>);
    } else {
      try {
        localStorage.setItem(storageKey, JSON.stringify(state));
      } catch {
        toast.error('Det gick inte att spara — är lagringen full?');
        return;
      }
    }
    // The new editor sets snapshotRef as it mounts; until then a second
    // removal in the same moment must build on this one.
    snapshotRef.current = state as unknown as Record<string, unknown>;
    setResetCount(c => c + 1);
    toast.success(summary);
  }

  async function shareTable() {
    if (!snapshotRef.current) return;
    try {
      const url = shareUrl(await encodeShare(template.id, snapshotRef.current));
      // Touch devices get the native share sheet; elsewhere, the clipboard.
      if (navigator.share && window.matchMedia('(pointer: coarse)').matches) {
        try { await navigator.share({ title: template.label, url }); }
        catch (e) { if ((e as DOMException).name !== 'AbortError') throw e; }
        return;
      }
      await navigator.clipboard.writeText(url);
      toast.success('Länken kopierad');
    } catch {
      toast.error('Det gick inte att skapa en delningslänk');
    }
  }

  function defaultName() {
    if (atgName?.key === storageKey) return atgName.name;
    return `${template.label} — ${new Date().toLocaleDateString('sv-SE')}`;
  }

  // The live table, serialized. Read from the editor rather than from
  // localStorage, whose copy is written on a short debounce and can lag the
  // last edit.
  function currentRaw(): string | null {
    return snapshotRef.current ? JSON.stringify(snapshotRef.current) : localStorage.getItem(storageKey);
  }

  // Update the already-loaded save in place — no naming step, since there's
  // nothing to choose: it just writes back to the save that's active.
  function updateCurrentSave() {
    if (!activeSave) return;
    const raw = currentRaw();
    if (raw) {
      try {
        localStorage.setItem(activeSave.dataKey, raw);
        toast.success(`"${activeSave.name}" uppdaterad`);
      } catch {
        toast.error('Uppdateringen misslyckades — är lagringen full?');
      }
    }
    setSavedTables(prev => prev.map(s =>
      s.id === activeSave.id ? { ...s, savedAt: Date.now() } : s
    ));
  }

  function confirmSave() {
    const name = saveName.trim() || defaultName();
    const raw = currentRaw();
    const id = uid();
    const dataKey = `tableforge:save:${id}`;
    if (raw) {
      try {
        localStorage.setItem(dataKey, raw);
        // Seed the working copy too, so continued edits don't touch the
        // snapshot again until the next explicit Update.
        localStorage.setItem(draftKeyForSave(id), raw);
        toast.success(`Sparad som "${name}"`);
      } catch {
        toast.error('Det gick inte att spara — är lagringen full?');
      }
    }
    const entry: SavedTable = {
      id, name, templateId: template.id, dataKey, savedAt: Date.now(),
    };
    setSavedTables(prev => [entry, ...prev]);
    clearShareHash();
    setActiveSlot({ kind: 'save', saveId: id });
    setSaveOpen(false);
  }

  function loadSave(entry: SavedTable) {
    // Always refresh the working copy from the snapshot, discarding any
    // earlier unsaved edits so Load reliably shows what was last saved.
    const raw = localStorage.getItem(entry.dataKey);
    try {
      if (raw) localStorage.setItem(draftKeyForSave(entry.id), raw);
      else localStorage.removeItem(draftKeyForSave(entry.id));
    } catch { /* storage full or unavailable */ }

    // Falls back to the first template for saves made before "Blank" was
    // removed (they may carry a null templateId).
    const t = TABLE_TEMPLATES.find(t => t.id === entry.templateId) ?? TABLE_TEMPLATES[0];
    clearShareHash();
    setActiveTemplate(t);
    setActiveSlot({ kind: 'save', saveId: entry.id });
    setLoadOpen(false);
    setStarted(true); // also used to jump straight in from the startup screen
    setResetCount(c => c + 1); // force remount even if this save was already active
  }

  // Whether leaving the open table would lose edits: for a save, anything
  // changed since it was last saved; otherwise any work at all.
  function hasUnsavedWork() {
    const snap = snapshotRef.current;
    if (activeSave) {
      try { return !matchesSaved(snap, localStorage.getItem(activeSave.dataKey), template); }
      catch { return true; }
    }
    return hasWork(snap, template);
  }

  function switchTemplate(t: TableTemplate) {
    clearShareHash();
    clearTemplateDraft(t.id);
    setActiveTemplate(t);
    setActiveSlot({ kind: 'draft', templateId: t.id });
    setResetCount(c => c + 1);
  }

  function resetTable() {
    localStorage.removeItem(storageKey);
    setResetCount(c => c + 1);
  }

  // Print just the table (toolbar hidden via print:hidden) using the browser's
  // native "Save as PDF" — no extra dependencies needed. The current light/dark
  // theme carries over as-is, since print-color-adjust keeps background colors.
  function exportPdf() {
    window.print();
  }

  return (
    <TooltipProvider>
      <div className="min-h-screen bg-muted/40 tf-glow flex flex-col transition-colors">
        {/* Toolbar. On mobile this is two fixed rows — brand (with the theme
            toggle, so it's reachable without scrolling) and a horizontally-
            scrollable actions row — instead of one `flex-wrap` row. Wrapping
            on a narrow screen split the toolbar across an unpredictable
            number of lines and stranded `ml-auto` mid-row, leaving orphaned
            separators and a lone button dangling on its own line. `sm:contents`
            on both rows dissolves them back into one flat, wrapping row at the
            `sm` breakpoint, so desktop is pixel-identical to before. */}
        <header className="print:hidden relative bg-card border-b border-border px-3 sm:px-5 py-2.5 flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-2 sm:gap-3 shadow-sm before:absolute before:inset-x-0 before:top-0 before:h-[3px] before:bg-primary">
          <div className="flex items-center justify-between gap-2 sm:contents">
            <Brand />

            {/* Mobile-only theme toggle, kept beside the brand so it's always
                visible; the desktop instance further down covers `sm:` and up. */}
            <ToolbarTooltip
              label={isDark ? 'Byt till ljust läge' : 'Byt till mörkt läge'}
              trigger={<Button variant="ghost" size="icon" className="size-9 sm:hidden" onClick={() => setIsDark(d => !d)} />}
            >
              {isDark ? <Sun /> : <Moon />}
            </ToolbarTooltip>
          </div>

          <Separator orientation="vertical" className="hidden sm:block h-5" />

          {/* Actions row */}
          <div data-scroll-hide className="flex items-center gap-2 overflow-x-auto sm:contents">
            {/* Template picker */}
            <div className="flex items-center gap-2 shrink-0">
              <span className="hidden sm:inline font-display text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                Mall
              </span>
              <Select
                items={Object.fromEntries(TABLE_TEMPLATES.map(t => [t.id, t.label]))}
                value={template.id}
                onValueChange={v => {
                  const t = TABLE_TEMPLATES.find(t => t.id === v);
                  if (!t) return;
                  if (hasUnsavedWork()) {
                    setPendingTemplate(t);
                    setSwitchOpen(true);
                  } else {
                    switchTemplate(t);
                  }
                }}
              >
                <SelectTrigger size="sm" className="data-[size=sm]:h-9 sm:data-[size=sm]:h-8">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {TABLE_TEMPLATES.map(t => (
                    <SelectItem key={t.id} value={t.id}>{t.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <Separator orientation="vertical" className="hidden sm:block h-5" />

            {/* Save, load, share and export, joined into one group. */}
            <ButtonGroup aria-label="Tabell" className="shrink-0">
              {activeSave ? (
                <ToolbarTooltip
                  label={`Uppdatera "${activeSave.name}"`}
                  trigger={<Button variant="outline" size="icon" className="size-9 sm:size-8" onClick={updateCurrentSave} />}
                >
                  <Save />
                </ToolbarTooltip>
              ) : (
                <Popover
                  open={saveOpen}
                  onOpenChange={o => {
                    setSaveOpen(o);
                    if (o) { setSaveName(defaultName()); setLoadOpen(false); }
                  }}
                >
                  <ToolbarTooltip
                    label="Spara tabell"
                    trigger={<PopoverTrigger render={<Button variant="outline" size="icon" className="size-9 sm:size-8" />} />}
                  >
                    <Save />
                  </ToolbarTooltip>
                  <PopoverContent align="start" className="w-64 max-w-[calc(100vw-1.5rem)]">
                    <p className="font-display text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">
                      Spara tabell som
                    </p>
                    <Input
                      autoFocus
                      value={saveName}
                      onChange={e => setSaveName(e.target.value)}
                      onKeyDown={e => {
                        if (e.key === 'Enter') confirmSave();
                        if (e.key === 'Escape') setSaveOpen(false);
                      }}
                      placeholder="Tabellnamn"
                    />
                    <div className="flex justify-end gap-2">
                      <Button variant="ghost" size="sm" onClick={() => setSaveOpen(false)}>
                        Avbryt
                      </Button>
                      <Button size="sm" onClick={confirmSave}>
                        Spara
                      </Button>
                    </div>
                  </PopoverContent>
                </Popover>
              )}

              {/* Load */}
              <Popover open={loadOpen} onOpenChange={o => { setLoadOpen(o); if (o) setSaveOpen(false); }}>
                <ToolbarTooltip
                  label={`Öppna en sparad tabell${savedTables.length > 0 ? ` (${savedTables.length} sparade)` : ''}`}
                  trigger={<PopoverTrigger render={<Button variant="outline" size="icon" className="size-9 sm:size-8" />} />}
                >
                  <FolderOpen />
                </ToolbarTooltip>
                <PopoverContent align="start" className="w-72 max-w-[calc(100vw-1.5rem)] p-0 gap-0">
                  {savedTables.length === 0 ? (
                    <p className="px-3 py-3 text-xs text-muted-foreground">
                      Inga sparade tabeller än. Använd Spara för att skapa en.
                    </p>
                  ) : (
                    // Searches names only; the item values are ids, which
                    // would otherwise match stray letters and digits.
                    <Command
                      loop
                      filter={(_value, search, keywords) =>
                        keywords?.join(' ').toLowerCase().includes(search.trim().toLowerCase()) ? 1 : 0}
                    >
                      <CommandInput placeholder="Sök sparade tabeller" />
                      <CommandList data-scroll-hide>
                        <CommandEmpty>Inga träffar</CommandEmpty>
                        <CommandGroup heading="Sparade tabeller">
                          {[...savedTables].sort((a, b) => b.savedAt - a.savedAt).map(entry => (
                            <CommandItem
                              key={entry.id}
                              value={entry.id}
                              keywords={[entry.name]}
                              onSelect={() => loadSave(entry)}
                              data-checked={activeSave?.id === entry.id}
                              className="py-2"
                            >
                              <div className="min-w-0 flex-1">
                                <p className="text-sm font-medium text-foreground truncate">
                                  {entry.name}
                                </p>
                                <p className="text-xs text-muted-foreground tabular-nums">
                                  {formatRelative(entry.savedAt)}
                                </p>
                              </div>
                              <Button
                                variant="ghost"
                                size="icon-sm"
                                className="text-muted-foreground hover:text-destructive"
                                onClick={e => {
                                  e.stopPropagation();
                                  askDeleteSave(entry);
                                }}
                                title={`Radera "${entry.name}"`}
                                aria-label={`Radera "${entry.name}"`}
                              >
                                <Trash2 />
                              </Button>
                            </CommandItem>
                          ))}
                        </CommandGroup>
                      </CommandList>
                    </Command>
                  )}
                </PopoverContent>
              </Popover>

              <ToolbarTooltip
                label="Kopiera en delningslänk till tabellen"
                trigger={<Button variant="outline" size="icon" className="size-9 sm:size-8" onClick={shareTable} />}
              >
                <Link />
              </ToolbarTooltip>

              <ToolbarTooltip
                label="Exportera tabellen som PDF"
                trigger={<Button variant="outline" size="icon" className="size-9 sm:size-8" onClick={exportPdf} />}
              >
                <FileText />
              </ToolbarTooltip>
            </ButtonGroup>

            <Button
              variant={showRanking ? 'secondary' : 'outline'}
              className="h-9 sm:h-8 shrink-0"
              aria-pressed={showRanking}
              onClick={() =>
                setRanking(showRanking ? null : { tableKey, snapshot: snapshotRef.current })
              }
            >
              <Trophy />
              Ranking
            </Button>

            <Button
              variant="outline"
              className="h-9 sm:h-8 shrink-0"
              disabled={showRanking}
              onClick={() => setImportOpen(true)}
            >
              <ClipboardPaste />
              Importera färger
            </Button>

            <Button
              variant="outline"
              className="h-9 sm:h-8 shrink-0"
              disabled={showRanking}
              onClick={() => setRankImportOpen(true)}
            >
              <ListOrdered />
              Importera rank
            </Button>

            <Button
              variant="outline"
              className="h-9 sm:h-8 shrink-0"
              disabled={showRanking}
              onClick={() => setAtgDialog('update')}
            >
              <RefreshCw />
              Uppdatera från ATG
            </Button>

            <Badge variant="outline" className="hidden lg:inline-flex ml-1 text-muted-foreground font-normal shrink-0">
              Tryck på en cell för alternativ
            </Badge>

            {/* Reset button */}
            <ToolbarTooltip
              label="Rensa all data och återställ tabellen"
              trigger={<Button variant="destructive" size="icon" className="size-9 sm:size-8 shrink-0 sm:ml-auto" onClick={() => setResetOpen(true)} />}
            >
              <RotateCcw />
            </ToolbarTooltip>
          </div>

          {/* Desktop-only theme toggle — mirrors its original end-of-toolbar position; the mobile instance lives in the brand row above. */}
          <ToolbarTooltip
            label={isDark ? 'Byt till ljust läge' : 'Byt till mörkt läge'}
            trigger={<Button variant="ghost" size="icon" className="hidden sm:inline-flex" onClick={() => setIsDark(d => !d)} />}
          >
            {isDark ? <Sun /> : <Moon />}
          </ToolbarTooltip>
        </header>

        {/* Canvas */}
        <main data-scroll-hide className="flex-1 overflow-y-auto overflow-x-hidden p-3 sm:p-6 md:p-12 flex items-start justify-center print:p-0 print:overflow-visible print:h-auto">
          {showRanking && (
            <RankingView
              snapshot={ranking.snapshot}
              accentColor={getGameTypeColor(template.id)}
              onBack={() => setRanking(null)}
            />
          )}
          {/* Hidden rather than unmounted while the ranking shows, so a
              shared table's edits (which live only in this component's
              state) survive the round trip. */}
          <div className={showRanking ? 'hidden' : 'contents'}>
            <TableEditor
              key={tableKey}
              template={template}
              storageKey={storageKey}
              initialSnapshot={activeSlot.kind === 'shared' ? sharedSnapshot : null}
              snapshotRef={snapshotRef}
              onSettle={syncShareLink}
              accentColor={getGameTypeColor(template.id)}
              accentSoft={getGameTypeColor(template.id, 3)}
              accentBorder={getGameTypeColor(template.id, 7)}
              accentInk={getGameTypeColor(template.id, 12)}
              importOpen={importOpen}
              onImportOpenChange={setImportOpen}
              rankImportOpen={rankImportOpen}
              onRankImportOpenChange={setRankImportOpen}
            />
          </div>
        </main>

        <AlertDialog open={resetOpen} onOpenChange={setResetOpen}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Återställ tabellen?</AlertDialogTitle>
              <AlertDialogDescription>
                All data i tabellen rensas. Det går inte att ångra.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Avbryt</AlertDialogCancel>
              <AlertDialogAction
                variant="destructive"
                onClick={() => {
                  resetTable();
                  setResetOpen(false);
                }}
              >
                Återställ
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>

        <AlertDialog open={switchOpen} onOpenChange={setSwitchOpen}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Byta till {pendingTemplate?.label}?</AlertDialogTitle>
              <AlertDialogDescription>
                {activeSave
                  ? `Ändringarna i "${activeSave.name}" sedan du senast sparade försvinner.`
                  : 'Tabellen är inte sparad, och allt du har markerat i den försvinner.'}
                {' '}Spara först om du vill behålla det.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Avbryt</AlertDialogCancel>
              <AlertDialogAction
                variant="destructive"
                onClick={() => {
                  if (pendingTemplate) switchTemplate(pendingTemplate);
                  setSwitchOpen(false);
                }}
              >
                Byt ändå
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>

        {overlays}
      </div>
    </TooltipProvider>
  );
}

// Names an icon-only toolbar button on hover and keyboard focus, and gives it
// the same name for screen readers. `trigger` is the button (or another
// trigger that renders one); its icon goes in `children`.
function ToolbarTooltip({
  label, trigger, children,
}: {
  label: string;
  trigger: React.ReactElement;
  children: React.ReactNode;
}) {
  return (
    <Tooltip>
      <TooltipTrigger render={trigger} aria-label={label}>
        {children}
      </TooltipTrigger>
      <TooltipContent side="bottom">{label}</TooltipContent>
    </Tooltip>
  );
}

// Brand mark — a tote-board-style monogram tile paired with a condensed,
// tightly-tracked wordmark. Reused at toolbar scale in the header and at
// display scale on the startup screen.
function Brand({ large = false }: { large?: boolean }) {
  return (
    <div className="flex items-center gap-2.5">
      <span
        className={[
          "flex items-center justify-center shrink-0 rounded-md bg-primary text-primary-foreground font-display font-bold shadow-sm",
          large ? "size-11 text-xl" : "size-7 text-sm",
        ].join(" ")}
      >
        TT
      </span>
      <span
        className={[
          "font-display font-semibold text-foreground tracking-tight leading-none",
          large ? "text-4xl" : "text-xl",
        ].join(" ")}
      >
        Travtavlan
      </span>
    </div>
  );
}

function StartupScreen({
  savedTables, shareError, onChoose, onOpenSave, onDeleteSave, onOpenAtg, onDropAtg,
}: {
  savedTables: SavedTable[];
  shareError: boolean;
  onChoose: (template: TableTemplate) => void;
  onOpenSave: (entry: SavedTable) => void;
  onDeleteSave: (entry: SavedTable) => void;
  onOpenAtg: () => void;
  onDropAtg: (file: File) => void;
}) {
  const [dragging, setDragging] = useState(false);
  const recentSaves = [...savedTables].sort((a, b) => b.savedAt - a.savedAt);

  return (
    <div className="min-h-screen bg-muted/40 tf-glow flex flex-col items-center justify-center gap-9 p-6 overflow-hidden">
      <div className="animate-in fade-in slide-in-from-top-3 duration-500">
        <Brand large />
      </div>
      {shareError && (
        <p role="alert" className="text-sm text-destructive text-center max-w-md">
          Delningslänken kunde inte öppnas — den kan vara ofullständig eller trasig.
        </p>
      )}
      <div className="flex flex-col items-center gap-4 animate-in fade-in slide-in-from-bottom-2 duration-500 delay-100 fill-mode-both">
        <p className="text-xs font-semibold text-muted-foreground uppercase tracking-widest">
          Välj ett spel för att komma igång
        </p>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 w-full max-w-md">
          {TABLE_TEMPLATES.map((t, i) => (
            <button
              key={t.id}
              type="button"
              onClick={() => onChoose(t)}
              style={{
                borderTopColor: getGameTypeColor(t.id),
                animationDelay: `${120 + i * 40}ms`,
              }}
              className="animate-in fade-in zoom-in-95 fill-mode-both group flex items-center justify-center rounded-xl border border-border border-t-[3px] bg-card px-4 py-6 font-display text-xl font-bold tracking-tight text-foreground shadow-sm transition-all hover:-translate-y-0.5 hover:shadow-md hover:bg-accent active:translate-y-0"
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* ATG import — a button, and a drop target for the same file. */}
      <div
        className="flex flex-col items-center gap-3 w-full max-w-md animate-in fade-in duration-500 delay-200 fill-mode-both"
        onDragOver={e => {
          if (!e.dataTransfer.types.includes('Files')) return;
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={e => {
          e.preventDefault();
          setDragging(false);
          const file = e.dataTransfer.files[0];
          if (file) onDropAtg(file);
        }}
      >
        <div className="flex items-center gap-3 w-full">
          <Separator className="flex-1" />
          <span className="text-xs text-muted-foreground font-medium shrink-0">eller</span>
          <Separator className="flex-1" />
        </div>
        <Button
          variant="outline"
          className={[
            'w-full h-11 border-dashed',
            dragging ? 'border-primary bg-accent' : '',
          ].join(' ')}
          onClick={onOpenAtg}
        >
          <FileJson />
          {dragging ? 'Släpp filen här' : 'Importera från ATG'}
        </Button>
      </div>

      {recentSaves.length > 0 && (
        <div className="flex flex-col items-center gap-3 w-full max-w-md animate-in fade-in duration-500 delay-300 fill-mode-both">
          <div className="flex items-center gap-3 w-full">
            <Separator className="flex-1" />
            <span className="text-xs text-muted-foreground font-medium shrink-0">eller öppna en sparad tabell</span>
            <Separator className="flex-1" />
          </div>
          <div data-scroll-hide className="flex flex-col gap-1.5 w-full max-h-64 overflow-y-auto rounded-xl border border-border bg-card p-1.5 shadow-sm">
            {/* The open and delete buttons sit side by side in one row,
                since a button can't contain another button. */}
            {recentSaves.map(entry => (
              <div
                key={entry.id}
                className="flex items-center gap-1 rounded-lg pr-1 transition-colors hover:bg-accent"
              >
                <button
                  type="button"
                  onClick={() => onOpenSave(entry)}
                  className="flex flex-1 min-w-0 items-center gap-2.5 rounded-lg px-3 py-2 text-left"
                >
                  <span
                    className="size-2 shrink-0 rounded-full"
                    style={{ backgroundColor: getGameTypeColor(entry.templateId ?? '') }}
                  />
                  <span className="flex-1 min-w-0 text-sm font-medium text-foreground truncate">
                    {entry.name}
                  </span>
                  <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                    {formatRelative(entry.savedAt)}
                  </span>
                </button>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  className="shrink-0 text-muted-foreground hover:text-destructive"
                  onClick={() => onDeleteSave(entry)}
                  title={`Radera "${entry.name}"`}
                  aria-label={`Radera "${entry.name}"`}
                >
                  <Trash2 />
                </Button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
