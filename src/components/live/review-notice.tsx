import { useEffect, useState } from 'react';
import { SafeAreaView } from 'react-native-safe-area-context';

import { InfoNote } from '@/components/ui/info-note';
import { getReviewLocation } from '@/data/api';
import { useStore } from '@/state/store';

/** Disclose the demonstration space throughout the signed-in review flow. */
export function ReviewNotice() {
  const id = useStore((state) => state.myId);
  const [reviewId, setReviewId] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    if (id) {
      getReviewLocation()
        .then((point) => {
          if (!cancelled) setReviewId(point ? id : null);
        })
        .catch(() => {});
    }
    return () => {
      cancelled = true;
    };
  }, [id]);
  if (!id || reviewId !== id) return null;
  return (
    <SafeAreaView edges={['bottom']}>
      <InfoNote title="Store review demonstration">
        These two demo accounts share a virtual place in Vancouver, isolated from real people. Your phone location is
        unused. Normal safety rules apply.
      </InfoNote>
    </SafeAreaView>
  );
}
