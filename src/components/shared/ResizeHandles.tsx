'use client';

// src/components/shared/ResizeHandles.tsx
//
// Standard bottom-left + bottom-right resize handles for every floating window.
// The window below is `position: absolute/fixed`; these sit in its corners.

export type ResizeEdge = 'bl' | 'br';

export function ResizeHandles({
  onStart,
}: {
  onStart: (e: React.MouseEvent, edge: ResizeEdge) => void;
}) {
  return (
    <>
      <div
        onMouseDown={e => onStart(e, 'bl')}
        title="Resize"
        className="absolute bottom-0 left-0 z-10 h-5 w-5 cursor-nesw-resize"
      >
        <div className="absolute bottom-1 left-1 h-2.5 w-2.5 border-b-2 border-l-2 border-amber-400/80" />
      </div>
      <div
        onMouseDown={e => onStart(e, 'br')}
        title="Resize"
        className="absolute bottom-0 right-0 z-10 h-5 w-5 cursor-nwse-resize"
      >
        <div className="absolute bottom-1 right-1 h-2.5 w-2.5 border-b-2 border-r-2 border-amber-400/80" />
      </div>
    </>
  );
}
