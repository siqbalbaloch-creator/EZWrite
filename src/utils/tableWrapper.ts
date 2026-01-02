// tableWrapper.ts - IMPROVED VERSION
// Horizontal resize only (left/right handles), no vertical resize

export function enableTableWrapper() {
  const wrapTable = (table: HTMLTableElement) => {
    // Already wrapped?
    const existing = table.parentElement;
    if (existing && existing.classList.contains("ez-table-wrapper")) {
      addHandles(existing as HTMLElement);
      return;
    }

    // Create wrapper
    const wrapper = document.createElement("div");
    wrapper.className = "ez-table-wrapper";

    // Insert wrapper around table
    table.parentElement?.insertBefore(wrapper, table);
    wrapper.appendChild(table);

    // Add resize handles
    addHandles(wrapper);
  };

  const processTables = () => {
    document.querySelectorAll(".ProseMirror table").forEach((tableEl) => {
      wrapTable(tableEl as HTMLTableElement);
    });
  };

  // Initial run
  processTables();

  // Observe editor for new tables
  const editorRoot = document.querySelector(".ProseMirror");
  if (!editorRoot) return;

  const observer = new MutationObserver(processTables);

  observer.observe(editorRoot, {
    childList: true,
    subtree: true,
  });
}

/* ---------------------------------------------------------------
   ADD HANDLES (LEFT & RIGHT ONLY)
--------------------------------------------------------------- */
function addHandles(wrapper: HTMLElement) {
  // Avoid duplicates
  if (wrapper.querySelector(".table-resize-handle-left")) return;

  const left = document.createElement("div");
  left.className = "table-resize-handle-left";

  const right = document.createElement("div");
  right.className = "table-resize-handle-right";

  wrapper.appendChild(left);
  wrapper.appendChild(right);
}

/* ---------------------------------------------------------------
   ENABLE RESIZING (HORIZONTAL ONLY)
--------------------------------------------------------------- */
export function enableTableResize() {
  document.addEventListener("mousedown", (e: MouseEvent) => {
    const target = e.target as HTMLElement;

    // Find wrapper
    const wrapper = target.closest(".ez-table-wrapper") as HTMLElement;
    if (!wrapper) return;

    // Find which handle was clicked using closest()
    const leftHandle = target.closest(".table-resize-handle-left");
    const rightHandle = target.closest(".table-resize-handle-right");

    if (!leftHandle && !rightHandle) return;

    e.preventDefault();

    const startX = e.clientX;
    const startWidth = wrapper.clientWidth;

    const onMove = (moveEvt: MouseEvent) => {
      let delta = moveEvt.clientX - startX;

      // Flip direction for left handle
      if (leftHandle) delta = -delta;

      const newWidth = Math.max(200, startWidth + delta);
      wrapper.style.width = `${newWidth}px`;
    };

    const stop = () => {
      document.removeEventListener("mousemove", onMove);
      document.removeEventListener("mouseup", stop);
    };

    document.addEventListener("mousemove", onMove);
    document.addEventListener("mouseup", stop);
  });
}
