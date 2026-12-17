// vendored from code-kit@0.129.2, src/ts/pure/typed-emitter.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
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
 *  events. Pure: no I/O.
 *
 *  `createSignal<T>()` (Welle 47) is the one-channel form of the same contract, for the `Set` of listeners with `add`/`delete`
 *  and a loop that 16 app files write by hand; the emitter is built on it. It adds `clear()` for a teardown. */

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

/** One channel: the same contract as the emitter, without event names. */
export interface Signal<T = void> {
  on(listener: (value: T) => void): Unsubscribe;
  /** `emit()` without an argument for a `Signal<void>`. */
  emit(value: T): void;
  /** Removes every subscription (teardown). A running emit calls none of the removed ones any more. */
  clear(): void;
  /** Number of live subscriptions. */
  listenerCount(): number;
}

export interface SignalOptions {
  /** Receives the error of a throwing listener. */
  onListenerError?: (error: unknown) => void;
}

export function createSignal<T = void>(options: SignalOptions = {}): Signal<T> {
  // One record per `on`, so the same function subscribed twice is two subscriptions.
  const subs = new Set<{ listener: (value: T) => void }>();
  return {
    on(listener) {
      const sub = { listener };
      subs.add(sub);
      return () => {
        subs.delete(sub);
      };
    },
    emit(value) {
      for (const sub of [...subs]) {
        if (!subs.has(sub)) continue;
        try {
          sub.listener(value);
        } catch (error) {
          try {
            options.onListenerError?.(error);
          } catch {
            // A failing error hook must not stop the remaining listeners either.
          }
        }
      }
    },
    clear() {
      subs.clear();
    },
    listenerCount() {
      return subs.size;
    },
  };
}

export function createEmitter<E extends object>(options: EmitterOptions = {}): Emitter<E> {
  const byEvent = new Map<string, Signal<unknown>>();
  return {
    on(event, listener) {
      let signal = byEvent.get(event);
      if (signal === undefined) {
        signal = createSignal<unknown>({ onListenerError: (error) => options.onListenerError?.(error, event) });
        byEvent.set(event, signal);
      }
      const off = signal.on(listener as (payload: unknown) => void);
      const own = signal;
      return () => {
        off();
        if (own.listenerCount() === 0 && byEvent.get(event) === own) byEvent.delete(event);
      };
    },
    emit(event, payload) {
      byEvent.get(event)?.emit(payload);
    },
    listenerCount(event) {
      return byEvent.get(event)?.listenerCount() ?? 0;
    },
  };
}
