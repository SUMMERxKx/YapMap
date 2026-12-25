import { useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { InfoNote } from '@/components/ui/info-note';
import { getReviewLocation } from '@/data/api';
import { useStore } from '@/state/store';

/** Disclose the demonstration space throughout the signed-in review flow. */
export function ReviewNotice() {
  const id = useStore((state) => state.myId);
  const [reviewId, setReviewId] = useState<string | null>(null);
  useEffect(() => {
    if (!id) return;
    let cancelled = false;
    const check = () => {
      getReviewLocation()
        .then((point) => {
          if (!cancelled) setReviewId(point ? id : null);
        })
        .catch(() => {});
    };
    check();
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') check();
    });
    return () => {
      cancelled = true;
      subscription.remove();
    };
  }, [id]);
  if (!id || reviewId !== id) return null;
  return (
    <SafeAreaView edges={['bottom']}>
      <InfoNote title="Store review demonstration">
        These two demo accounts share a virtual place in Vancouver, isolated from real people and other review
        accounts. Your phone's location is not sent to Yap. While you're live, your phone shows that Yap is using
        location: that keeps Yap running in the background. Normal safety rules apply.
      </InfoNote>
    </SafeAreaView>
  );
}
