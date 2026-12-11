"""推送通道：客户端连接后先发送 auth 帧，服务端校验 token 后回复 ready（携带成员与已绑定的登录身份），此后只由服务端推送帧。"""

import asyncio

from fastapi import APIRouter, WebSocket, WebSocketDisconnect, status
from loguru import logger

from gam_server.services import accounts

router = APIRouter()

AUTH_TIMEOUT_SECONDS = 10


@router.websocket("/ws")
async def push_channel(ws: WebSocket) -> None:
    await ws.accept()
    try:
        frame = await asyncio.wait_for(ws.receive_json(), AUTH_TIMEOUT_SECONDS)
    except (TimeoutError, WebSocketDisconnect, ValueError):
        await ws.close(status.WS_1008_POLICY_VIOLATION)
        return
    token = frame.get("payload", {}).get("token") if frame.get("type") == "auth" else None
    async with ws.app.state.db.session() as session:
        member = await accounts.authenticate(session, token) if isinstance(token, str) else None
        me = await accounts.get_me(session, member.account_id) if member else None
    if member is None or me is None:
        await ws.close(status.WS_1008_POLICY_VIOLATION, "token 无效")
        return

    hub = ws.app.state.hub
    hub.add(member.id, ws)
    logger.info("成员上线: {}", member.id)
    try:
        payload = me.model_dump(mode="json", by_alias=True)
        await ws.send_json({"type": "ready", "payload": payload})
        while True:
            await ws.receive_text()
    except WebSocketDisconnect:
        pass
    finally:
        hub.remove(member.id, ws)
        logger.info("成员下线: {}", member.id)
