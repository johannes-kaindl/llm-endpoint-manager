// vendored from code-kit@0.124.0, src/ts/pure/typed-emitter.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
/** A minimal typed event emitter: an event map as a type, `on` returns its own unsubscribe, `emit` is synchronous.
 *
 *  New in code-kit (Welle 38, divergence run 2026-11-25). Origin: calendar-notes `src/core/sync/events.ts:14`, copied
 *  verbatim into mailstone `src/core/sync/events.ts:14` (only the payload types of `SyncEvents` differ; those stay in the
 *  plugins). No Node `EventEmitter`, no DOM `EventTarget`.
 *
 *  Contract:
 *  - `E` maps each event name to its payload type, so `on` and `emit` are typed per event without a cast. `E` is any object
 *    type: an interface without an index signature also rejects an unknown event name, while the carriers' form
 *    (`interface SyncEvents extends Record<string, unknown>`) still compiles but accepts any name through its index signature;
 *  - `on` returns an unsubscribe that removes exactly this subscription; calling it again is a no-op. The same function
 *    subscribed twice is two subscriptions and is called twice (the carriers kept a `Set` of functions, where a second
 *    `on` of the same function was lost and either unsubscribe removed both; that was an accident of the data structure);
 *  - a listener that throws does not stop the others nor the caller of `emit` (the carriers' rule: a foreign plugin's
 *    callback must not break a sync run). The error goes to `onListenerError` when given, else it is dropped as in the
 *    carriers; an `onListenerError` that throws is dropped too;
 *  - unsubscribing during an emit: a subscription removed before its turn is NOT called in that emit (the carriers iterated
 *    a copy and still called it; "unsubscribed" should mean no further call, e.g. for a view that just closed). A
 *    subscription added during an emit is first called by the next emit;
 *  - listeners run in the order they subscribed.
 *  Not here: async listeners (a returned promise is not awaited, its rejection is the listener's business), `once`, wildcard
 *  events. Pure: no I/O. */

export type Unsubscribe = () => void;

export interface Emitter<E extends object> {
  on<K extends keyof E & string>(event: K, listener: (payload: E[K]) => void): Unsubscribe;
  emit<K extends keyof E & string>(event: K, payload: E[K]): void;
  /** Number of live subscriptions for `event` (for a leak check in a test or a teardown assertion). */
  listenerCount(event: keyof E & string): number;
}

export interface EmitterOptions {
  /** Receives the error of a throwing listener, with the event name. */
  onListenerError?: (error: unknown, event: string) => void;
}

interface Subscription {
  listener: (payload: unknown) => void;
}

export function createEmitter<E extends object>(options: EmitterOptions = {}): Emitter<E> {
  const byEvent = new Map<string, Set<Subscription>>();
  return {
    on(event, listener) {
      let subs = byEvent.get(event);
      if (subs === undefined) {
        subs = new Set();
        byEvent.set(event, subs);
      }
      const sub: Subscription = { listener: listener as (payload: unknown) => void };
      subs.add(sub);
      const own = subs;
      return () => {
        own.delete(sub);
        if (own.size === 0 && byEvent.get(event) === own) byEvent.delete(event);
      };
    },
    emit(event, payload) {
      const subs = byEvent.get(event);
      if (subs === undefined) return;
      for (const sub of [...subs]) {
        if (!subs.has(sub)) continue;
        try {
          sub.listener(payload);
        } catch (error) {
          try {
            options.onListenerError?.(error, event);
          } catch {
            // A failing error hook must not stop the remaining listeners either.
          }
        }
      }
    },
    listenerCount(event) {
      return byEvent.get(event)?.size ?? 0;
    },
  };
}
