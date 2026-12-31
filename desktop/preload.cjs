require('electron').contextBridge.exposeInMainWorld('ledgerDesktop', { isDesktop: true });
