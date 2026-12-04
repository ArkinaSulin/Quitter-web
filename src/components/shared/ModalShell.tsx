'use client';

// src/components/shared/ModalShell.tsx
//
// Small centered dialogs (confirmations, prompts, pickers). Use `WindowFrame`
// when the window should be draggable/resizable; use this when it only needs a
// viewport-clamped centered card.

import React from 'react';
import { createPortal } from 'react-dom';

export function ModalShell({
  children,
  z = 300,
  backdropClassName = 'bg-black/40',
  onBackdropMouseDown,
}: {
  children: React.ReactNode;
  z?: number;
  backdropClassName?: string;
  onBackdropMouseDown?: () => void;
}) {
  if (typeof document === 'undefined') return null;
  return createPortal(
    <div
      className="fixed inset-0 flex items-center justify-center p-2"
      style={{ zIndex: z }}
      onMouseDown={onBackdropMouseDown}
    >
      <div className={`absolute inset-0 ${backdropClassName}`} />
      {children}
    </div>,
    document.body,
  );
}

export function ModalCard({
  children,
  className = '',
  onMouseDown,
}: {
  children: React.ReactNode;
  className?: string;
  onMouseDown?: (e: React.MouseEvent) => void;
}) {
  return (
    <div
      className={`relative max-h-[calc(100vh-16px)] max-w-[calc(100vw-16px)] overflow-y-auto rounded-xl border border-gray-700 bg-gray-900 text-white shadow-2xl ${className}`}
      onMouseDown={e => {
        e.stopPropagation();
        onMouseDown?.(e);
      }}
    >
      {children}
    </div>
  );
}
