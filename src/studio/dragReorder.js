import { useState } from 'react';

/** Returns a copy of `list` with the item at `from` moved to index `to`. */
export function moveItem(list, from, to) {
  if (from === to || from < 0 || to < 0 || from >= list.length || to >= list.length) return list.slice();
  const next = list.slice();
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
}

/**
 * Native drag-and-drop reordering within one list. `group` keeps lists apart (a lesson cannot be
 * dropped into another chapter's list). Call `itemProps(index)` on each draggable element.
 */
export function useDragReorder(group, onMove, { disabled = false } = {}) {
  const [drag, setDrag] = useState(null); // { group, from, over }
  const itemProps = index => {
    if (disabled) return {};
    const mine = drag?.group === group;
    return {
      draggable: true,
      onDragStart: event => { event.dataTransfer.effectAllowed = 'move'; event.dataTransfer.setData('text/plain', `${group}:${index}`); setDrag({ group, from: index, over: index }); },
      onDragOver: event => { if (!mine) return; event.preventDefault(); event.dataTransfer.dropEffect = 'move'; if (drag.over !== index) setDrag({ ...drag, over: index }); },
      onDrop: event => { if (!mine) return; event.preventDefault(); const { from } = drag; setDrag(null); if (from !== index) onMove(from, index); },
      onDragEnd: () => setDrag(null),
      'data-dragging': mine && drag.from === index ? 'true' : undefined,
      'data-drop-target': mine && drag.over === index && drag.from !== index ? (drag.from < index ? 'after' : 'before') : undefined,
    };
  };
  return itemProps;
}
