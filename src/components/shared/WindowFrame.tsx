'use client';

// src/components/shared/WindowFrame.tsx
//
// The single frame for every floating window (modal or not). It owns:
// - a body portal (escapes ancestor transforms / overflow / backdrop-filter),
// - measured drag + two-corner resize clamping (`useClampedWindow`),
// - optional modal backdrop, title bar, scroll body and standard handles.
//
// Tooltips and small menus use `Floating` instead; prompt dialogs use
// `ModalShell` + `ModalCard`.

import React from 'react';
import { createPortal } from 'react-dom';
import { useClampedWindow, type UseClampedWindowOptions } from './useClampedWindow';
import { ResizeHandles } from './ResizeHandles';

export interface WindowFrameProps extends UseClampedWindowOptions {
  title?: React.ReactNode;
  subtitle?: React.ReactNode;
  /** Extra header content, placed before the close button. */
  headerExtra?: React.ReactNode;
  onClose?: () => void;
  closeLabel?: string;
  children: React.ReactNode;
  className?: string;
  bodyClassName?: string;
  z?: number;
  modal?: boolean;
  backdropClassName?: string;
  onBackdropMouseDown?: () => void;
  hideHeader?: boolean;
}

export function WindowFrame({
  title,
  subtitle,
  headerExtra,
  onClose,
  closeLabel = 'Close',
  children,
  className = '',
  bodyClassName = 'overflow-y-auto',
  z = 260,
  modal = false,
  backdropClassName = 'bg-black/40',
  onBackdropMouseDown,
  hideHeader = false,
  ...windowOptions
}: WindowFrameProps) {
  const { frameRef, rect, resizable, fitted, startDrag, startResize } = useClampedWindow({ autoFit: true, ...windowOptions });

  if (typeof document === 'undefined' || !rect) return null;

  const frame = (
    <div
      ref={frameRef}
      className={`absolute flex flex-col overflow-hidden rounded-xl border border-gray-600 bg-gray-900 text-gray-200 shadow-2xl pointer-events-auto ${className}`}
      style={{
        left: rect.x,
        top: rect.y,
        ...(resizable
          ? fitted
            ? { width: rect.w, height: rect.h }
            : { width: rect.w, height: 'auto', maxHeight: 'calc(100vh - 16px)' }
          : { maxHeight: 'calc(100vh - 16px)' }),
      }}
      onMouseDown={e => e.stopPropagation()}
      onClick={e => e.stopPropagation()}
    >
      {!hideHeader && (
        <div
          className="flex shrink-0 cursor-move select-none items-center justify-between gap-3 rounded-t-xl border-b border-gray-700 bg-gray-800 px-3 py-2"
          onMouseDown={startDrag}
        >
          <div className="min-w-0">
            {title != null && <div className="truncate text-sm font-semibold text-white">{title}</div>}
            {subtitle != null && <div className="truncate text-[11px] text-gray-400">{subtitle}</div>}
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {headerExtra}
            {onClose && (
              <button
                onClick={onClose}
                onMouseDown={e => e.stopPropagation()}
                className="rounded border border-gray-600 px-2 py-0.5 text-xs text-gray-300 hover:bg-gray-800"
              >
                {closeLabel}
              </button>
            )}
          </div>
        </div>
      )}
      <div className={`min-h-0 flex-1 ${bodyClassName}`}>{children}</div>
      {resizable && <ResizeHandles onStart={startResize} />}
    </div>
  );

  return createPortal(
    <div
      className={`fixed inset-0 ${modal ? '' : 'pointer-events-none'}`}
      style={{ zIndex: z }}
    >
      {modal && (
        <div
          className={`absolute inset-0 ${backdropClassName}`}
          onMouseDown={onBackdropMouseDown}
        />
      )}
      {frame}
    </div>,
    document.body,
  );
}
