"""在线连接表：记录每个成员当前的 WebSocket 连接，并向指定成员推送帧。

目前只运行一个服务实例，连接表保存在进程内存；多实例部署时在此处接入 Redis 发布订阅，调用方不变。
"""

import asyncio
import uuid
from collections import defaultdict
from collections.abc import Iterable
from typing import Any

import orjson
from fastapi import WebSocket
from loguru import logger


class Hub:
    def __init__(self) -> None:
        self._connections: dict[uuid.UUID, set[WebSocket]] = defaultdict(set)

    def add(self, member_id: uuid.UUID, ws: WebSocket) -> None:
        self._connections[member_id].add(ws)

    def remove(self, member_id: uuid.UUID, ws: WebSocket) -> None:
        connections = self._connections.get(member_id)
        if connections is None:
            return
        connections.discard(ws)
        if not connections:
            del self._connections[member_id]

    async def push(self, member_ids: Iterable[uuid.UUID], frame_type: str, payload: Any) -> None:
        text = orjson.dumps({"type": frame_type, "payload": payload}).decode()
        targets = [ws for mid in set(member_ids) for ws in self._connections.get(mid, ())]
        results = await asyncio.gather(
            *(ws.send_text(text) for ws in targets), return_exceptions=True
        )
        for result in results:
            if isinstance(result, Exception):
                logger.warning("推送失败: {}", result)
