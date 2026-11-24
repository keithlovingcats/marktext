import type Table from '../../block/gfm/table';
import type { Muya } from '../../index';
import { applyColumnWidths, hasRememberedTableWidths, rememberTableWidths, restoreTableWidthsByFingerprint } from '../../block/gfm/table/columnWidths';
import { BLOCK_DOM_PROPERTY } from '../../config';
import { isHTMLElement, isMouseEvent, throttle } from '../../utils';
import { findScrollContainer } from '../../utils/dom';

import './index.css';

// Pointer must be within this distance of a cell's right edge to grab it.
const EDGE_ZONE = 5;
const MIN_COLUMN_WIDTH = 40;
const HANDLE_WIDTH = 10;

/**
 * Manual table column resizing. A vertical handle appears when the pointer
 * hovers a column's right edge; dragging writes widths into a `<colgroup>` on
 * the live table. Widths are runtime-only state on the table block (`never
 * serialized to markdown`) and are re-applied after structural edits, so they
 * survive typing, alignment changes and row/column inserts within the session.
 */
export class TableColumnResize {
    static pluginName = 'tableColumnResize';

    private _tableEle: HTMLTableElement | null = null;
    private _tableBlock: Table | null = null;
    private _columnIndex = -1;
    // The dragged column's own edges move while dragging, so live geometry is
    // not a usable reference — only this mousedown snapshot is.
    private _dragStart: { clientX: number; width: number } | null = null;
    private _eventId: string[] = [];
    private _lastScrollTop: number | null = null;
    private _resizing = false;
    private _reapplyTimer: number | null = null;
    private _container: HTMLDivElement;
    private _handle: HTMLDivElement | null = null;

    constructor(public muya: Muya) {
        const container = (this._container = document.createElement('div'));
        container.classList.add('mu-table-column-resize');
        document.body.appendChild(container);

        this._listen();
    }

    private _listen() {
        const { eventCenter, domNode } = this.muya;

        const scrollHandler = (event: Event) => {
            if (!isHTMLElement(event.target))
                return;
            if (typeof this._lastScrollTop !== 'number') {
                this._lastScrollTop = event.target.scrollTop;

                return;
            }

            // Only when scroll distance great than 50px, then hide the handle.
            if (
                !this._resizing
                && this._tableEle
                && Math.abs(event.target.scrollTop - this._lastScrollTop) > 50
            ) {
                this.hide();
            }
        };

        eventCenter.attachDOMEvent(document.body, 'mousemove', this._hoverDetect);

        eventCenter.attachDOMEvent(document, 'click', (event) => {
            if (event.target instanceof Node && this._container.contains(event.target))
                return;
            this.hide();
        });

        eventCenter.attachDOMEvent(findScrollContainer(domNode), 'scroll', scrollHandler);

        eventCenter.attachDOMEvent(this._container, 'dragstart', event =>
            event.preventDefault());

        eventCenter.attachDOMEvent(this._container, 'mousedown', this._mouseDown);

        // Structural edits (row/column inserts, drag reorder, undo) can build
        // new DOM nodes; re-apply stored widths once the change settles. With
        // nothing remembered and no block carrying widths there is nothing to
        // re-apply, so skip the whole-tree walk entirely.
        eventCenter.on('json-change', () => {
            if (this._reapplyTimer != null || !hasRememberedTableWidths())
                return;
            this._reapplyTimer = window.setTimeout(() => {
                this._reapplyTimer = null;
                this._reapply();
            }, 100);
        });
    }

    private _hoverDetect = throttle((event: Event) => {
        if (!isMouseEvent(event) || this._resizing)
            return;

        if (this.muya.isReadOnly) {
            this.hide();

            return;
        }

        const { x } = event;
        const eles = [...document.elementsFromPoint(event.x, event.y)];
        const cellEle = eles.find((ele) => {
            const block = ele[BLOCK_DOM_PROPERTY];
            return isHTMLElement(ele)
                && block?.blockName === 'table.cell'
                && this.muya.domNode.contains(ele);
        }) as HTMLTableCellElement | undefined;

        if (!cellEle) {
            this.hide();

            return;
        }

        const rect = cellEle.getBoundingClientRect();
        // Only the strip along the cell's right edge activates the handle. The
        // last column's outer edge is included so it can be resized as well.
        if (rect.right - x > EDGE_ZONE || x < rect.left) {
            this.hide();

            return;
        }

        this._show(cellEle);
    }, 100);

    private _show(cellEle: HTMLTableCellElement) {
        const row = cellEle.closest('tr');
        const tableEle = cellEle.closest('table');
        if (!row || !tableEle || !(tableEle instanceof HTMLTableElement))
            return;

        const index = Array.prototype.indexOf.call(row.children, cellEle);
        if (index < 0)
            return;

        // The <table> element belongs to the TableInner block; the widths live
        // on its Table parent.
        const innerBlock = tableEle[BLOCK_DOM_PROPERTY];
        const tableBlock = innerBlock?.parent as Table | undefined;
        if (!tableBlock)
            return;

        this._tableEle = tableEle;
        this._tableBlock = tableBlock;
        this._columnIndex = index;

        if (!this._handle) {
            const handle = (this._handle = document.createElement('div'));
            handle.classList.add('handle');
            this._container.appendChild(handle);
            this.muya.eventCenter.emit('muya-float', this, true);
        }

        this._updateHandle();
    }

    private _updateHandle() {
        const handle = this._handle;
        const tableEle = this._tableEle;
        if (!handle || !tableEle || !this._tableBlock)
            return;

        const tableRect = tableEle.getBoundingClientRect();
        const cellEle = this._cellAtColumn(this._columnIndex);
        if (!cellEle)
            return;

        const edgeX = cellEle.getBoundingClientRect().right;
        handle.style.left = `${edgeX - HANDLE_WIDTH / 2}px`;
        handle.style.top = `${tableRect.top}px`;
        handle.style.height = `${tableRect.height}px`;
    }

    private _cellAtColumn(index: number): HTMLTableCellElement | null {
        const row = this._tableEle?.querySelector('tr');
        const cell = row?.children[index];
        return cell instanceof HTMLTableCellElement ? cell : null;
    }

    /** The `<col>` for a column, extending the colgroup as needed. */
    private _colAt(index: number): HTMLTableColElement | null {
        const tableEle = this._tableEle;
        if (!tableEle)
            return null;

        let colgroup = tableEle.querySelector(':scope > colgroup');
        if (!colgroup) {
            colgroup = document.createElement('colgroup');
            tableEle.insertBefore(colgroup, tableEle.firstChild);
        }
        while (colgroup.children.length <= index) {
            const col = document.createElement('col');
            colgroup.appendChild(col);
        }

        return colgroup.children[index] as HTMLTableColElement;
    }

    private _columnWidth(index: number): number {
        const cellEle = this._cellAtColumn(index);
        // Fall back to the stored width when the column has no rendered cell.
        return cellEle
            ? cellEle.getBoundingClientRect().width
            : this._tableBlock?.columnWidths?.[index] ?? MIN_COLUMN_WIDTH;
    }

    private _mouseDown = (event: Event) => {
        const { target } = event;
        const handle = isHTMLElement(target) ? target.closest('.handle') : null;
        if (!handle || !this._container.contains(handle) || !this._tableEle || !isMouseEvent(event))
            return;

        event.preventDefault();
        // The container lives on document.body, outside muya's domNode, so the
        // table rectangle selection never sees this mousedown; stopPropagation
        // additionally keeps the click-to-hide chain from closing us.
        event.stopPropagation();

        const { eventCenter } = this.muya;
        this._dragStart = {
            clientX: event.clientX,
            width: this._columnWidth(this._columnIndex),
        };
        // A pointer dragged past the window's edge keeps driving the resize,
        // but those out-of-viewport coordinates hit test to `<html>`, whose
        // bubble path skips `<body>`. Listening on the document keeps the
        // release outside the window a normal release (#5393).
        const mouseMoveId = eventCenter.attachDOMEvent(document, 'mousemove', this._mouseMove);
        const mouseUpId = eventCenter.attachDOMEvent(document, 'mouseup', this._mouseUp);
        this._resizing = true;
        handle.classList.add('dragging');
        this._eventId.push(mouseMoveId, mouseUpId);
    };

    private _mouseMove = (event: Event) => {
        if (!isMouseEvent(event) || !this._dragStart || !this._tableEle)
            return;

        event.preventDefault();
        const width = Math.max(
            MIN_COLUMN_WIDTH,
            Math.round(this._dragStart.width + event.clientX - this._dragStart.clientX),
        );
        this._colAt(this._columnIndex)?.style.setProperty('width', `${width}px`);
        this._updateHandle();
    };

    private _mouseUp = (event: Event) => {
        event.preventDefault();
        this._detachDragListeners();
        this._handle?.classList.remove('dragging');

        // Persist the full column list (unset columns stay null) on the block.
        const tableEle = this._tableEle;
        const tableBlock = this._tableBlock;
        if (tableEle && tableBlock) {
            const columnCount = tableBlock.columnCount;
            const colgroup = tableEle.querySelector(':scope > colgroup');
            const widths: Array<number | null> = [];
            for (let i = 0; i < columnCount; i++) {
                const col = colgroup?.children[i];
                const parsed = col instanceof HTMLTableColElement
                    ? Number.parseFloat(col.style.width)
                    : Number.NaN;
                widths.push(Number.isFinite(parsed) ? parsed : null);
            }
            tableBlock.columnWidths = widths;
            // Also key the widths by header content so rebuilds (drag
            // reorder, whole-document undo) can find them again.
            rememberTableWidths(tableBlock);
        }

        this._dragStart = null;
        this._resizing = false;
    };

    private _detachDragListeners() {
        const { eventCenter } = this.muya;
        for (const id of this._eventId)
            eventCenter.detachDOMEvent(id);

        this._eventId = [];
    }

    private _reapply() {
        const root = this.muya.editor.scrollPage;
        if (!root)
            return;

        root.depthFirstTraverse((block) => {
            if (block.blockName !== 'table')
                return;
            const table = block as Table;
            if (table.columnWidths?.length) {
                applyColumnWidths(table);
            }
            else {
                // A rebuilt instance (drag reorder, undo) lost its runtime
                // widths; restore by header fingerprint when it still fits.
                restoreTableWidthsByFingerprint(table);
            }
        });
    }

    hide() {
        const { eventCenter } = this.muya;
        this._detachDragListeners();
        this._dragStart = null;
        this._resizing = false;
        this._tableEle = null;
        this._tableBlock = null;
        this._columnIndex = -1;
        if (this._handle) {
            this._handle.remove();
            this._handle = null;
        }
        eventCenter.emit('muya-float', this, false);
    }

    // Remove the container appended to document.body in the constructor;
    // invoked by `Muya.destroy()` so it is not leaked (#3315).
    destroy() {
        if (this._reapplyTimer != null) {
            window.clearTimeout(this._reapplyTimer);
            this._reapplyTimer = null;
        }
        this._container.remove();
    }
}
