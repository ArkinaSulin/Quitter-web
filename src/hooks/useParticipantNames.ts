'use client';

// Resolve participant user ids to their global display names. Shared by the
// players roster and the dry-dock editor buttons (which previously showed a
// sliced user id). One lookup for the current roster; self renders as "You".

import { useEffect, useMemo, useState } from 'react';
import { supabase } from '@/packages/infra/supabase';

export function useParticipantNames(
  participants: Array<{ userId: string }>,
  currentUserId?: string | null,
): (userId: string) => string {
  const ids = useMemo(
    () => Array.from(new Set(participants.map(p => p.userId).filter(Boolean))).sort(),
    [participants],
  );
  const idsKey = ids.join(',');
  const [names, setNames] = useState<Record<string, string>>({});

  useEffect(() => {
    if (ids.length === 0) return;
    let cancelled = false;
    supabase
      .from('user_profile')
      .select('id, display_name')
      .in('id', ids)
      .then(({ data }) => {
        if (cancelled || !data) return;
        const map: Record<string, string> = {};
        for (const row of data as Array<{ id: string; display_name: string | null }>) {
          if (row.display_name) map[row.id] = row.display_name;
        }
        setNames(prev => ({ ...prev, ...map }));
      });
    return () => { cancelled = true; };
    // `ids` is derived from idsKey; keying the lookup avoids refetching per render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idsKey]);

  return (userId: string) => {
    if (!userId) return 'Unknown player';
    if (userId === currentUserId) return 'You';
    return names[userId] || 'Unknown player';
  };
}
