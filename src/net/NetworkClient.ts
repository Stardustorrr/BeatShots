import type { ClientInputMessage, ClientMessage, ServerMessage } from "./protocol";

type MessageHandler = (message: ServerMessage) => void;
type StatusHandler = (status: NetworkStatus) => void;

export type NetworkStatus = "OFFLINE" | "CONNECTING" | "CONNECTED" | "RECONNECTING" | "CLOSED";

export class NetworkClient {
  private socket: WebSocket | null = null;
  private messageHandlers = new Set<MessageHandler>();
  private statusHandlers = new Set<StatusHandler>();
  private currentStatus: NetworkStatus = "OFFLINE";
  private reconnectTimer = 0;
  private reconnectDisabled = false;

  connect(): void {
    if (this.socket || this.currentStatus === "CONNECTING") {
      return;
    }

    window.clearTimeout(this.reconnectTimer);
    this.reconnectTimer = 0;
    this.setStatus("CONNECTING");
    const protocol = window.location.protocol === "https:" ? "wss" : "ws";
    const host = window.location.hostname || "localhost";
    this.socket = new WebSocket(`${protocol}://${host}:3001`);

    this.socket.addEventListener("open", () => this.setStatus("CONNECTED"));
    this.socket.addEventListener("message", (event) => this.handleMessage(event.data));
    this.socket.addEventListener("close", () => {
      this.socket = null;
      this.scheduleReconnect();
    });
    this.socket.addEventListener("error", () => {
      this.socket?.close();
    });
  }

  sendInput(message: ClientInputMessage): boolean {
    if (!this.socket || this.socket.readyState !== WebSocket.OPEN) {
      return false;
    }

    this.socket.send(JSON.stringify(message));
    return true;
  }

  onMessage(handler: MessageHandler): void {
    this.messageHandlers.add(handler);
  }

  onStatus(handler: StatusHandler): void {
    this.statusHandlers.add(handler);
  }

  get status(): NetworkStatus {
    return this.currentStatus;
  }

  get isConnected(): boolean {
    return this.currentStatus === "CONNECTED";
  }

  send(message: ClientMessage): boolean {
    if (!this.socket || this.socket.readyState !== WebSocket.OPEN) {
      return false;
    }

    this.socket.send(JSON.stringify(message));
    return true;
  }

  private handleMessage(data: unknown): void {
    if (typeof data !== "string") {
      return;
    }

    try {
      const message = JSON.parse(data) as ServerMessage;

      if (message.type === "room_full") {
        this.reconnectDisabled = true;
        this.socket?.close();
      }

      for (const handler of this.messageHandlers) {
        handler(message);
      }
    } catch {
      // Ignore malformed network messages in the prototype.
    }
  }

  private setStatus(status: NetworkStatus): void {
    this.currentStatus = status;

    for (const handler of this.statusHandlers) {
      handler(status);
    }
  }

  private scheduleReconnect(): void {
    if (this.reconnectDisabled) {
      this.setStatus("CLOSED");
      return;
    }

    this.setStatus("RECONNECTING");
    window.clearTimeout(this.reconnectTimer);
    this.reconnectTimer = window.setTimeout(() => {
      this.setStatus("OFFLINE");
      this.connect();
    }, 1200);
  }
}
