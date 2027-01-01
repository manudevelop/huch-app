export interface DriveConnectWarningStore {
  isDismissed(): boolean;
  setDismissed(dismissed: boolean): void;
}

const WARNING_DISMISSED_KEY = 'huchapp.drive.connectWarningDismissed.v1';

export function createMemoryDriveConnectWarningStore(
  initialDismissed = false,
): DriveConnectWarningStore {
  let dismissed = initialDismissed;
  return {
    isDismissed() {
      return dismissed;
    },
    setDismissed(next) {
      dismissed = next;
    },
  };
}

export function createBrowserDriveConnectWarningStore(): DriveConnectWarningStore {
  if (typeof window === 'undefined' || !window.localStorage) {
    return createMemoryDriveConnectWarningStore();
  }
  return {
    isDismissed() {
      try {
        return window.localStorage.getItem(WARNING_DISMISSED_KEY) === '1';
      } catch {
        return false;
      }
    },
    setDismissed(next) {
      try {
        if (next) {
          window.localStorage.setItem(WARNING_DISMISSED_KEY, '1');
        } else {
          window.localStorage.removeItem(WARNING_DISMISSED_KEY);
        }
      } catch {
        // Ignora fallos de cuota o almacenamiento privado.
      }
    },
  };
}
