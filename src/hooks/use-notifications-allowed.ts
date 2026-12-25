import * as Notifications from 'expo-notifications';
import { useEffect, useState } from 'react';

import { useStore } from '@/state/store';

/**
 * Whether Yap may post notifications, checked again whenever Yap comes back on screen, since
 * people change it in the phone's settings. Not asked yet counts as allowed. Null while unknown.
 */
export function useNotificationsAllowed() {
  const appActive = useStore((state) => state.appActive);
  const [allowed, setAllowed] = useState<boolean | null>(null);

  useEffect(() => {
    if (!appActive) return;
    let current = true;
    Notifications.getPermissionsAsync()
      .then((permission) => {
        if (current) setAllowed(permission.granted || permission.status === 'undetermined');
      })
      .catch(() => {
        if (current) setAllowed(null);
      });
    return () => {
      current = false;
    };
  }, [appActive]);

  return allowed;
}
