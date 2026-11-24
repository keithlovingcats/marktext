import type Parent from '../../base/parent';
import type { ScrollPage } from '../../scrollPage';
import type { TBlockPath } from '../../types';
import type Table from './index';

/**
 * Transient view state tied to an unchanged document structure, independent
 * of markdown and undo — the table counterpart of `IHeadingFoldState`. A
 * `null` entry keeps that column on the browser's automatic width.
 */
export interface ITableColumnWidths {
    path: TBlockPath;
    widths: Array<number | null>;
}

/** Find the rendered `<table>` element owned by a table block. */
function tableElement(table: Table): HTMLTableElement | null {
    const el = table.domNode?.querySelector('table');
    return el instanceof HTMLTableElement ? el : null;
}

/**
 * Rebuild the `<colgroup>` from the block's stored widths. Columns without a
 * stored width (newly inserted ones included) keep a width-less `<col>` and
 * stay on the automatic table layout. Called after every structural change so
 * the widths survive content re-renders, row/column inserts and removals.
 */
export function applyColumnWidths(table: Table): void {
    const el = tableElement(table);
    const widths = table.columnWidths;
    const columnCount = table.columnCount;
    if (!el || !widths?.length || columnCount <= 0)
        return;

    let colgroup = el.querySelector(':scope > colgroup');
    if (!colgroup) {
        colgroup = document.createElement('colgroup');
        el.insertBefore(colgroup, el.firstChild);
    }
    // Replace the whole <col> list so it always matches the column count.
    colgroup.textContent = '';
    for (let i = 0; i < columnCount; i++) {
        const col = document.createElement('col');
        const width = widths[i];
        if (typeof width === 'number')
            col.style.width = `${Math.round(width)}px`;
        colgroup.appendChild(col);
    }
}

export function getTableColumnWidths(root: Parent): ITableColumnWidths[] {
    const state: ITableColumnWidths[] = [];
    root.depthFirstTraverse((block) => {
        if (block.blockName !== 'table')
            return;
        const widths = (block as Table).columnWidths;
        if (widths?.length)
            state.push({ path: (block as Table).path, widths: [...widths] });
    });
    return state;
}

/** Restore a snapshot only after loading the same document structure. */
export function setTableColumnWidths(root: ScrollPage, state: ITableColumnWidths[]): void {
    for (const { path, widths } of state) {
        const block = root.queryBlock([...path]);
        if (block?.blockName !== 'table')
            continue;
        (block as Table).columnWidths = [...widths];
        // Re-remember so later structural edits keep re-applying (the
        // snapshot bypassed the drag path that normally fills the map).
        rememberTableWidths(block as Table);
        applyColumnWidths(block as Table);
    }
}

// Widths keyed by header-row content. Structural edits (drag reorder,
// whole-document undo) rebuild Table blocks as fresh instances without the
// runtime columnWidths field; the fingerprint map bridges those rebuilds
// because the doc state itself never carries widths.
const MAX_REMEMBERED_TABLES = 100;
const widthsByFingerprint = new Map<string, Array<number | null>>();

function tableFingerprint(table: Table): string {
    const header = table.getState().children[0];
    return JSON.stringify({
        columns: table.columnCount,
        cells: header?.children.map(cell => [cell.text, cell.meta?.align]),
    });
}

export function rememberTableWidths(table: Table): void {
    if (!table.columnWidths?.length)
        return;
    widthsByFingerprint.set(tableFingerprint(table), [...table.columnWidths]);
    if (widthsByFingerprint.size > MAX_REMEMBERED_TABLES) {
        const oldest = widthsByFingerprint.keys().next().value;
        if (oldest !== undefined)
            widthsByFingerprint.delete(oldest);
    }
}

/**
 * Try to restore widths onto a rebuilt table with a matching header row.
 * Returns false when nothing matches — header content changed, so the old
 * widths no longer describe this table and staying automatic is correct.
 */
export function restoreTableWidthsByFingerprint(table: Table): boolean {
    if (table.columnWidths?.length)
        return false;
    const widths = widthsByFingerprint.get(tableFingerprint(table));
    if (!widths || widths.length !== table.columnCount)
        return false;
    table.columnWidths = [...widths];
    applyColumnWidths(table);
    return true;
}

/** Drop all remembered widths — called on document switches so identical
 * headers in an unrelated document never inherit another document's widths. */
export function clearRememberedTableWidths(): void {
    widthsByFingerprint.clear();
}

/** False only when no table was ever resized; lets re-apply skip whole-tree
 * walks for documents that cannot have stored widths. */
export function hasRememberedTableWidths(): boolean {
    return widthsByFingerprint.size > 0;
}
