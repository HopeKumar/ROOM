import React, { useState, useEffect } from 'react';
import { auth } from '../lib/firebase';

// Bounded in-memory cache for resolved private media Object URLs with context-sensitive cache keys
const MAX_CACHE_SIZE = 40;
const objectUrlCache = new Map<string, string>();
const cacheAccessOrder: string[] = [];

function addToCache(key: string, objectUrl: string) {
  if (objectUrlCache.has(key)) {
    // Update access order
    const idx = cacheAccessOrder.indexOf(key);
    if (idx > -1) cacheAccessOrder.splice(idx, 1);
  } else if (objectUrlCache.size >= MAX_CACHE_SIZE) {
    // Evict oldest entry and revoke its object URL
    const oldestKey = cacheAccessOrder.shift();
    if (oldestKey) {
      const oldUrl = objectUrlCache.get(oldestKey);
      if (oldUrl) {
        try {
          URL.revokeObjectURL(oldUrl);
        } catch {
          // Ignore revocation errors
        }
      }
      objectUrlCache.delete(oldestKey);
    }
  }
  objectUrlCache.set(key, objectUrl);
  cacheAccessOrder.push(key);
}

/**
 * Hook to securely fetch a private media asset (such as a poster thumbnail)
 * using the user's Firebase ID token in the Authorization header, with context-sensitive caching
 * and automatic object URL lifecycle management.
 */
export function usePrivateMediaUrl(url?: string, roomIdHint?: string): {
  resolvedUrl: string | null;
  isLoading: boolean;
  error: Error | null;
} {
  const cacheKey = url && roomIdHint ? `${url}|roomId=${roomIdHint}` : (url || '');

  const [resolvedUrl, setResolvedUrl] = useState<string | null>(() => {
    if (!url) return null;
    if (!url.startsWith('/api/media/')) return url;
    return objectUrlCache.get(cacheKey) || null;
  });
  const [isLoading, setIsLoading] = useState<boolean>(() => {
    if (!url) return false;
    if (!url.startsWith('/api/media/')) return false;
    return !objectUrlCache.has(cacheKey);
  });
  const [error, setError] = useState<Error | null>(null);

  useEffect(() => {
    if (!url) {
      setResolvedUrl(null);
      setIsLoading(false);
      return;
    }

    // Direct public URLs bypass auth proxy
    if (!url.startsWith('/api/media/')) {
      setResolvedUrl(url);
      setIsLoading(false);
      return;
    }

    // Check cache
    if (objectUrlCache.has(cacheKey)) {
      setResolvedUrl(objectUrlCache.get(cacheKey)!);
      setIsLoading(false);
      return;
    }

    let isCancelled = false;

    async function fetchPrivateAsset(forceTokenRefresh = false) {
      setIsLoading(true);
      setError(null);

      try {
        const currentUser = auth.currentUser;
        if (!currentUser) {
          throw new Error('Authentication required to load private media asset');
        }

        const idToken = await currentUser.getIdToken(forceTokenRefresh);
        const fetchUrl = roomIdHint && !url.includes('roomId=')
          ? `${url}${url.includes('?') ? '&' : '?'}roomId=${encodeURIComponent(roomIdHint)}`
          : url;

        const res = await fetch(fetchUrl, {
          headers: {
            'Authorization': `Bearer ${idToken}`,
          },
        });

        // Handle 401 token expiry by retrying once with forced token refresh.
        // 403 indicates authorization denial and must not trigger token refresh.
        if (res.status === 401 && !forceTokenRefresh) {
          return fetchPrivateAsset(true);
        }

        if (!res.ok) {
          throw new Error(`Failed to load private media asset (${res.status})`);
        }

        const blob = await res.blob();
        if (isCancelled) return;

        const objectUrl = URL.createObjectURL(blob);
        addToCache(cacheKey, objectUrl);
        setResolvedUrl(objectUrl);
      } catch (err: any) {
        if (!isCancelled) {
          console.warn('Could not fetch private media asset:', err);
          setError(err);
          setResolvedUrl(null);
        }
      } finally {
        if (!isCancelled) {
          setIsLoading(false);
        }
      }
    }

    fetchPrivateAsset();

    return () => {
      isCancelled = true;
    };
  }, [url, roomIdHint, cacheKey]);

  return { resolvedUrl, isLoading, error };
}
