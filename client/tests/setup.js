import { cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';

// Component tests run in jsdom, which has no <dialog> behaviour and no scrolling.
if (typeof HTMLDialogElement !== 'undefined') {
  HTMLDialogElement.prototype.showModal = function showModal() {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function close() {
    this.open = false;
    this.dispatchEvent(new Event('close'));
  };
  Element.prototype.scrollIntoView = () => {};
  afterEach(cleanup);
}
