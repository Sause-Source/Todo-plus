import type { KeyboardEvent, MouseEvent } from 'react';

/** 日本語の変換に使ったキーか。Safari は、変換を確定した後の Enter を keyCode 229 だけで知らせる */
export function isComposing(event: KeyboardEvent): boolean {
  return event.nativeEvent.isComposing || event.keyCode === 229;
}

/**
 * フォームの Enter をそろえる。変換を確定する Enter では送信しない。
 * 欄と、部品（data-enter-submits の中）の上では、ボタンを押したことにせず送信する。
 */
export function handleFormEnter(event: KeyboardEvent<HTMLFormElement>) {
  if (event.key !== 'Enter') return;
  if (isComposing(event)) {
    event.preventDefault();
  } else if ((event.target as Element).closest('input, [data-enter-submits]')) {
    event.preventDefault();
    event.currentTarget.requestSubmit();
  }
}

/** ボタンを押しても、入力中の欄からフォーカスを移さない。スマホのキーボードが閉じないようにする */
export function keepFocusOnPress(event: MouseEvent) {
  if ((event.target as Element).closest('button')) event.preventDefault();
}
