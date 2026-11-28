import {WorkerDownError} from './api';

/**
 * Words for a failed request. In dev the real cause (the Worker is not running) beats everything. Offline is the
 * most common cause and the one the person can fix, so it is named before the generic text.
 */
export function failureMessage(err: unknown, online: boolean, whenOnline: string, whenOffline: string): string {
  if (err instanceof WorkerDownError) return err.message;
  return online ? whenOnline : `You are offline. ${whenOffline}`;
}

/** Whether the browser thinks it has a connection. Treated as online when it cannot say. */
export const isOnline = (): boolean => (typeof navigator === 'undefined' ? true : navigator.onLine !== false);
