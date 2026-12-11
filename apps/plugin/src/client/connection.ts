// WebSocket 推送通道：连接后发送 auth 帧，收到 ready 即在线；断线后按 1s、2s、4s…（上限 30s）重连。
// 服务端以 1008 关闭表示 token 无效，此时不再重连。

import type { ClientFrame, ServerFrame } from '../protocol.ts'

export type ConnectionStatus = 'offline' | 'connecting' | 'online'

export interface PushHandlers {
  onStatus(status: ConnectionStatus): void
  onFrame(frame: ServerFrame): void
  onRejected(): void
}

const MAX_RETRY_DELAY_MS = 30_000
const POLICY_VIOLATION = 1008

export class PushConnection {
  private socket: WebSocket | null = null
  private retryTimer: ReturnType<typeof setTimeout> | null = null
  private retryDelay = 1000
  private stopped = false

  constructor(
    private readonly serverUrl: string,
    private readonly token: string,
    private readonly handlers: PushHandlers,
  ) {}

  start(): void {
    this.stopped = false
    this.open()
  }

  stop(): void {
    this.stopped = true
    if (this.retryTimer) clearTimeout(this.retryTimer)
    this.socket?.close()
    this.socket = null
    this.handlers.onStatus('offline')
  }

  private open(): void {
    const url = new URL('/ws', this.serverUrl)
    url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:'
    const socket = new WebSocket(url)
    this.socket = socket
    this.handlers.onStatus('connecting')

    socket.onopen = () => {
      const frame: ClientFrame = { type: 'auth', payload: { token: this.token } }
      socket.send(JSON.stringify(frame))
    }
    socket.onmessage = (event) => {
      const frame = JSON.parse(String(event.data)) as ServerFrame
      if (frame.type === 'ready') {
        this.retryDelay = 1000
        this.handlers.onStatus('online')
      }
      this.handlers.onFrame(frame)
    }
    socket.onclose = (event) => {
      if (this.socket !== socket || this.stopped) return
      this.socket = null
      this.handlers.onStatus('offline')
      if (event.code === POLICY_VIOLATION) {
        this.handlers.onRejected()
        return
      }
      this.retryTimer = setTimeout(() => this.open(), this.retryDelay)
      this.retryDelay = Math.min(this.retryDelay * 2, MAX_RETRY_DELAY_MS)
    }
  }
}
