'use client';

// src/components/shared/DraggablePanel.tsx
//
// Non-modal draggable panel (body portal + viewport clamp + standard two-corner
// resize). The page stays interactive underneath - used by the ship window,
// dry dock, speed declaration and PC panels.
//
// The frame itself lives in `WindowFrame`; this keeps the historical API so
// call sites did not need to change.

import React from 'react';
import { WindowFrame } from './WindowFrame';

export interface DraggablePanelProps {
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  onClose?: () => void;
  /** Label for the title-bar close button (default "Close"). */
  closeLabel?: string;
  children: React.ReactNode;
  className?: string;
  /** Extra classes for the body (default `overflow-y-auto`). */
  bodyClassName?: string;
  initial?: { x: number; y: number };
  z?: number;
  /** Show the standard bottom-left + bottom-right resize handles. */
  resizable?: boolean;
  /** localStorage key for the resized dimensions. */
  persistKey?: string;
  /** Preferred initial size when there is no stored one (defaults to the minimums). */
  initialSize?: { w: number; h: number };
  minWidth?: number;
  minHeight?: number;
}

export function DraggablePanel({
  title,
  subtitle,
  onClose,
  closeLabel = 'Close',
  children,
  className = 'w-[520px]',
  bodyClassName = 'overflow-y-auto',
  initial,
  z = 120,
  resizable = true,
  persistKey,
  initialSize,
  minWidth = 420,
  minHeight = 320,
}: DraggablePanelProps) {
  return (
    <WindowFrame
      title={title}
      subtitle={subtitle}
      onClose={onClose}
      closeLabel={closeLabel}
      z={z}
      modal={false}
      centered={false}
      autoFit={false}
      resizable={resizable}
      persistKey={persistKey}
      initial={initial}
      initialSize={resizable ? initialSize ?? { w: minWidth, h: minHeight } : undefined}
      minSize={{ w: minWidth, h: minHeight }}
      className={`${className}${resizable ? '' : ' max-h-[82vh]'}`}
      bodyClassName={bodyClassName}
    >
      {children}
    </WindowFrame>
  );
}
