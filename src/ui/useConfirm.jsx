import React, { useCallback, useRef, useState } from 'react';
import { Dialog } from './common.jsx';
import { t } from '../i18n.js';

/**
 * An in-app replacement for window.confirm, which shows the browser's own grey box.
 *   const [confirm, confirmDialog] = useConfirm();
 *   if (!(await confirm({ title, message, action: 'Delete', danger: true }))) return;
 *   … and render {confirmDialog} somewhere in the component.
 */
export default function useConfirm() {
  const [request, setRequest] = useState(null);
  const resolver = useRef(null);
  const confirm = useCallback(options => new Promise(resolve => {
    resolver.current?.(false);
    resolver.current = resolve;
    setRequest(options);
  }), []);
  const close = answer => {
    resolver.current?.(answer);
    resolver.current = null;
    setRequest(null);
  };
  const dialog = request ? (
    <Dialog
      title={request.title}
      onClose={() => close(false)}
      footer={<>
        <button className="btn btn-quiet" onClick={() => close(false)}>{request.cancel || t('Cancel')}</button>
        <button className={`btn ${request.danger ? 'btn-danger' : 'btn-primary'}`} onClick={() => close(true)}>{request.action || t('OK')}</button>
      </>}
    >
      {request.message && <p>{request.message}</p>}
    </Dialog>
  ) : null;
  return [confirm, dialog];
}
