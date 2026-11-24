// @vitest-environment happy-dom

import type Table from '../../../block/gfm/table';
import type { ITableColumnWidths } from '../../../block/gfm/table/columnWidths';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { applyColumnWidths, rememberTableWidths, restoreTableWidthsByFingerprint } from '../../../block/gfm/table/columnWidths';
import { Muya } from '../../../muya';

const bootedHosts: HTMLElement[] = [];
let originalVersion: string | undefined;
let hadVersion = false;

beforeEach(() => {
    hadVersion = 'MUYA_VERSION' in window;
    originalVersion = window.MUYA_VERSION;
    window.MUYA_VERSION = 'test';
});

afterEach(() => {
    while (bootedHosts.length) {
        const host = bootedHosts.pop()!;
        host.remove();
    }
    document.getSelection()?.removeAllRanges();
    if (hadVersion)
        window.MUYA_VERSION = originalVersion as string;
    else
        delete (window as Partial<Window>).MUYA_VERSION;
});

const PLAIN_TABLE = '| a | b |\n| --- | --- |\n| 1 | 2 |\n';

function bootMuya(markdown: string): Muya {
    const host = document.createElement('div');
    document.body.appendChild(host);
    const muya = new Muya(host, { markdown } as ConstructorParameters<typeof Muya>[1]);
    muya.init();
    bootedHosts.push(muya.domNode);
    return muya;
}

function findTable(muya: Muya): Table {
    let table: Table | null = null;
    // eslint-disable-next-line ts/no-explicit-any
    const visit = (block: any) => {
        if (block.constructor?.blockName === 'table')
            table = block;
        // eslint-disable-next-line ts/no-explicit-any
        block.children?.forEach((c: any) => visit(c));
    };
    visit(muya.editor.scrollPage);
    if (!table)
        throw new Error('no table found');
    return table;
}

function tableEle(muya: Muya): HTMLTableElement {
    const el = muya.domNode.querySelector('table');
    if (!(el instanceof HTMLTableElement))
        throw new Error('no <table> rendered');
    return el;
}

function colWidths(el: HTMLTableElement): Array<string | null> {
    const cols = el.querySelectorAll(':scope > colgroup > col');
    if (cols.length === 0)
        return [];
    return [...cols].map((col) => {
        if (!(col instanceof HTMLTableColElement))
            return null;
        return col.style.width || null;
    });
}

describe('table column widths', () => {
    it('creates a colgroup matching the column count with the stored widths', () => {
        const muya = bootMuya(PLAIN_TABLE);
        const table = findTable(muya);

        table.columnWidths = [120, null];
        applyColumnWidths(table);

        expect(colWidths(tableEle(muya))).toEqual(['120px', null]);
    });

    it('round-trips through the muya-level get/set API', () => {
        const muya = bootMuya(PLAIN_TABLE);
        const table = findTable(muya);
        table.columnWidths = [120, 340];
        applyColumnWidths(table);

        const snapshot: ITableColumnWidths[] = muya.getTableColumnWidths();
        expect(snapshot).toHaveLength(1);
        expect(snapshot[0].widths).toEqual([120, 340]);

        // Simulate the tab-switch round trip: clear, then restore by path.
        table.columnWidths = null;
        muya.setTableColumnWidths(snapshot);
        expect(table.columnWidths).toEqual([120, 340]);
        expect(colWidths(tableEle(muya))).toEqual(['120px', '340px']);
    });

    it('never leaks into markdown or block state serialization', () => {
        const muya = bootMuya(PLAIN_TABLE);
        const table = findTable(muya);
        // The serializer normalizes table padding on its own, so compare
        // against the unmodified serialization rather than the source text.
        const before = muya.getMarkdown();
        table.columnWidths = [120, 340];
        applyColumnWidths(table);

        expect(muya.getMarkdown()).toBe(before);
        expect(muya.getMarkdown()).not.toContain('px');
        expect(table.getState().children[0].children[0]).not.toHaveProperty('widths');
    });

    it('keeps the col list aligned when a column is inserted', () => {
        const muya = bootMuya(PLAIN_TABLE);
        const table = findTable(muya);
        table.columnWidths = [120, 340];
        applyColumnWidths(table);

        // Insert at offset 1 — structural rebuild path mirrors json-change.
        table.insertColumn(1);
        applyColumnWidths(table);

        expect(table.columnCount).toBe(3);
        expect(colWidths(tableEle(muya))).toEqual(['120px', null, '340px']);
    });

    it('restores widths on a rebuilt table with the same header fingerprint', () => {
        const muya = bootMuya(PLAIN_TABLE);
        const table = findTable(muya);
        table.columnWidths = [120, 340];
        rememberTableWidths(table);

        // Simulate a structural rebuild: a fresh instance has no widths.
        table.columnWidths = null;
        table.domNode?.querySelector('colgroup')?.remove();
        expect(restoreTableWidthsByFingerprint(table)).toBe(true);
        expect(table.columnWidths).toEqual([120, 340]);
        expect(colWidths(tableEle(muya))).toEqual(['120px', '340px']);
    });

    it('does not restore when the header content changed', () => {
        const muya = bootMuya(PLAIN_TABLE);
        const table = findTable(muya);
        table.columnWidths = [120, 340];
        rememberTableWidths(table);

        // Edit the header cell text, then rebuild: the fingerprint no longer
        // describes the remembered table, so it stays on automatic widths.
        const cell = table.cellAt(0, 0)!;
        cell.firstContentInDescendant()!.text = 'changed';
        table.columnWidths = null;
        expect(restoreTableWidthsByFingerprint(table)).toBe(false);
        expect(table.columnWidths).toBeNull();
    });
});
