# npm 发布流程

前提：npm 账号已开启 2FA；`package.json` 含 `dsh.bundle.patch`，版本号已递增。

## 1. 登录

```sh
npm login --auth-type=web
npm whoami
```

## 2. 发布

```sh
npm publish --access public
```

终端打印 `https://www.npmjs.com/auth/cli/<id>`，在浏览器打开并完成 2FA 确认，CLI 收到回调后继续发布。每次发布都需要确认一次。

## 3. 核验

```sh
npm view dsh-gam version dist.tarball
npm pack dsh-gam@<version> --dry-run
```

新包首次发布先出现 `0.0.0-stage`，等几分钟 `dist-tags.latest` 切到正式版本后再核验。处理期间重复发布同一版本会返回 `409`，不要立即重试。

国内镜像同步：

```sh
curl -X PUT https://registry.npmmirror.com/dsh-gam/sync
```

## 常见错误

| 错误 | 处理 |
| --- | --- |
| `ENEEDAUTH` | 重新 `npm login` |
| `E403 ... 2FA required` | 在 npm 设置页开启 2FA |
| `EOTP` 且认证链接 404 | 链接过期，重新发布并及时确认 |
| `E409 previously staged version` | 首次发布处理中，等待即可 |

不要把 `~/.npmrc` 或 token 提交到仓库。
