import { EventEmitter } from "node:events";

/** Real-time event bus for dashboard updates. SSE/WebSocket transport subscribes here. */
export type FarmEventType = "scan" | "goat_status" | "alert" | "alert_resolved" | "action";

export interface FarmEvent {
  type: FarmEventType;
  payload: unknown;
  at: string;
}

export class EventBus extends EventEmitter {
  publish(type: FarmEventType, payload: unknown, at: string) {
    this.emit("event", { type, payload, at } satisfies FarmEvent);
  }
}
