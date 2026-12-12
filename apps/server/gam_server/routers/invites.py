"""邀请接口：生成邀请链接、查询邀请、接受邀请；以及浏览器打开链接时展示邀请信息的页面。"""

import html

from fastapi import APIRouter
from fastapi.responses import HTMLResponse

from gam_server.config import settings
from gam_server.deps import HubDep, MemberDep, SessionDep
from gam_server.schemas import AcceptInviteOut, CreateInviteIn, InviteLinkOut, InviteOut, MemberOut
from gam_server.services import groups, invites, membership

router = APIRouter()
page = APIRouter()


@router.post("/invites", response_model=InviteLinkOut)
async def create_invite(
    body: CreateInviteIn, session: SessionDep, member: MemberDep
) -> InviteLinkOut:
    return await invites.create(
        session,
        member.id,
        kind=body.kind,
        group_id=body.group_id,
        expires_in_hours=body.expires_in_hours,
        max_uses=body.max_uses,
    )


@router.get("/invites/{code}", response_model=InviteOut)
async def get_invite(code: str, session: SessionDep) -> InviteOut:
    """不需要 token：链接页面与插件打开链接时先据此展示邀请人、用途与有效期。"""
    return await invites.describe(session, code)


@router.post("/invites/{code}/accept", response_model=AcceptInviteOut)
async def accept_invite(
    code: str, session: SessionDep, hub: HubDep, member: MemberDep
) -> AcceptInviteOut:
    kind, group_id = await invites.accept(session, code, member.id)
    group = await groups.frame(session, group_id, member.id)
    recipients = await membership.member_ids(session, group_id)
    await hub.push(recipients, "group.updated", group.model_dump(mode="json", by_alias=True))
    if group.last_message is not None:
        await hub.push(
            recipients,
            "message.created",
            group.last_message.model_dump(mode="json", by_alias=True),
        )
    if kind == "contact":
        # 双方互为联系人：各自收到对方的成员信息后重新拉取联系人列表
        peer = next(m for m in group.members if m.id != member.id)
        await hub.push([member.id], "contact.added", peer.model_dump(mode="json", by_alias=True))
        await hub.push(
            [peer.id],
            "contact.added",
            MemberOut.model_validate(member).model_dump(mode="json", by_alias=True),
        )
    return AcceptInviteOut(kind=kind, group=group)


@page.get("/invite/{code}", response_class=HTMLResponse)
async def invite_page(code: str) -> HTMLResponse:
    """链接打开页：不查数据库，邀请信息由页面脚本调用 /api/invites/{code} 获取。"""
    server = settings.public_url.rstrip("/")
    safe_code = html.escape(code)
    return HTMLResponse(
        f"""<!doctype html>
<html lang="zh">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Gam 邀请</title>
<style>
  body {{ margin: 0; min-height: 100vh; display: grid; place-items: center; background: #f6f7f9;
    color: #1c1f23; font: 14px/22px -apple-system, "Segoe UI", sans-serif; }}
  main {{ width: min(420px, calc(100% - 40px)); padding: 28px; border-radius: 16px; background: #fff;
    box-shadow: 0 8px 32px rgb(0 0 0 / 8%); }}
  h1 {{ margin: 0 0 6px; font-size: 18px; }}
  p {{ margin: 0 0 12px; color: #5a6069; }}
  code {{ display: block; padding: 10px 12px; border-radius: 8px; background: #f1f3f5;
    font: 15px/22px ui-monospace, monospace; word-break: break-all; }}
  a.button {{ display: inline-block; margin-top: 14px; padding: 8px 16px; border-radius: 999px;
    background: #4176e6; color: #fff; text-decoration: none; }}
</style>
</head>
<body>
<main>
  <h1 id="title">正在读取邀请…</h1>
  <p id="detail"></p>
  <p id="fallback" hidden>复制下面的邀请码，在 DSH 的 Gam 插件中填写：</p>
  <code id="code">{safe_code}</code>
  <p style="margin-top:16px" id="hint"></p>
  <a class="button" id="open" href="{server}" hidden>打开 Gam 服务端</a>
</main>
<script>
const code = {safe_code!r}
const api = {server!r}
const $ = (id) => document.getElementById(id)
const esc = (text) => String(text).replace(/[&<>"']/g, (c) => ({{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}})[c])
fetch(api + '/api/invites/' + encodeURIComponent(code))
  .then(async (res) => {{
    const data = await res.json().catch(() => null)
    if (!res.ok) throw new Error((data && data.detail) || ('HTTP ' + res.status))
    $('title').textContent = data.kind === 'group' ? '邀请你加入「' + data.title + '」' : data.inviter.displayName + ' 邀请你成为联系人'
    $('detail').textContent = '来自 ' + data.inviter.displayName + ' · ' + new Date(data.expiresAt).toLocaleString()
    $('fallback').hidden = false
    $('hint').textContent = '在 DSH 中安装 Gam 插件并登录后，在「联系人」或「群组」页面填写邀请码即可加入。'
    $('open').href = api + '?gam_invite=' + encodeURIComponent(code)
    $('open').hidden = false
  }})
  .catch((error) => {{
    $('title').textContent = esc(error.message)
    $('detail').textContent = '请向邀请人索取新的链接。'
    $('code').hidden = true
  }})
</script>
</body>
</html>"""
    )
