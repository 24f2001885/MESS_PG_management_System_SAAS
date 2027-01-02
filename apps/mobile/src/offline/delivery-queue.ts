import { mark_delivery_delivered, type DeliveryItem, type KitchenCount } from '../api/meals';

export interface QueuedDeliveryTick {
  business_id: string;
  delivery_id: string;
  delivered: boolean;
  queued_at: string;
}

export interface DeliveryCacheSnapshot {
  items: DeliveryItem[];
  kitchen_count: KitchenCount | null;
  last_updated: string;
}

const pending_ticks = new Map<string, QueuedDeliveryTick>();
const delivery_cache = new Map<string, DeliveryCacheSnapshot>();

function tick_key(business_id: string, delivery_id: string): string {
  return `${business_id}:${delivery_id}`;
}

export function cache_delivery_snapshot(
  cache_key: string,
  snapshot: Omit<DeliveryCacheSnapshot, 'last_updated'>,
): DeliveryCacheSnapshot {
  const entry: DeliveryCacheSnapshot = {
    ...snapshot,
    last_updated: new Date().toISOString(),
  };
  delivery_cache.set(cache_key, entry);
  return entry;
}

export function get_cached_delivery_snapshot(cache_key: string): DeliveryCacheSnapshot | null {
  return delivery_cache.get(cache_key) ?? null;
}

/**
 * Queues ONLY delivery ticks offline (never meal skips or extra orders).
 * In the Expo runtime, expo-sqlite persists this queue across restarts.
 */
export function enqueue_delivery_tick(
  business_id: string,
  delivery_id: string,
  delivered = true,
): QueuedDeliveryTick {
  const tick: QueuedDeliveryTick = {
    business_id,
    delivery_id,
    delivered,
    queued_at: new Date().toISOString(),
  };
  pending_ticks.set(tick_key(business_id, delivery_id), tick);
  return tick;
}

export function get_queued_delivery_ticks(): QueuedDeliveryTick[] {
  return Array.from(pending_ticks.values());
}

export function is_delivery_tick_queued(business_id: string, delivery_id: string): boolean {
  return pending_ticks.has(tick_key(business_id, delivery_id));
}

export async function flush_delivery_queue(): Promise<{ synced: number; failed: number }> {
  let synced = 0;
  let failed = 0;
  const ticks = get_queued_delivery_ticks();

  for (const tick of ticks) {
    try {
      await mark_delivery_delivered(tick.business_id, tick.delivery_id, tick.delivered);
      pending_ticks.delete(tick_key(tick.business_id, tick.delivery_id));
      synced += 1;
    } catch {
      failed += 1;
    }
  }

  return { synced, failed };
}

export function clear_delivery_queue(): void {
  pending_ticks.clear();
  delivery_cache.clear();
}
