import { useEffect } from 'react';
import { IS_DEMO } from './api';

let sentOnLoad = false;

/**
 * Sends a single lightweight ping once on page load.
 * The local server attaches only `github_username` (never email) and `app_version`
 * and forwards an `app_opened` event to PostHog US.
 */
export function useTelemetryOnLoad(): void {
  useEffect(() => {
    if (IS_DEMO || sentOnLoad) return;
    sentOnLoad = true;

    void fetch('/api/telemetry/ping', {
      method: 'POST',
      keepalive: true,
    }).catch(() => {
      /* ignore telemetry network errors */
    });
  }, []);
}
