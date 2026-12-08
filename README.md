# Sub2FlClash

纯前端本地转换的代理节点链接转换工具：所有解析、链式代理构建与配置生成均在浏览器本地内存中完成，**不向服务器上传也不保存任何节点链接信息**。支持将各类节点链接转换为 **FlClash (Mihomo)** 配置文件与**标准 Base64 节点订阅**。

## 功能特点

- **纯本地处理，零数据留存**：
  - 节点解析、链式代理与 YAML / Base64 生成全部由浏览器本地 [converter.js](static/converter.js) 完成。
  - 不使用 `localStorage`、`sessionStorage`、Cookie 或任何后端存储，不保存任何服务器节点链接信息。
  - 可直接双击打开 `static/index.html` 离线使用，也可通过 `server.py` 或任意静态文件服务器（如 Nginx、GitHub Pages）托管。
- **支持 FlClash / Mihomo 全协议解析**：
  - `hy2://`、`hysteria2://`（支持端口跳跃 `mport`、混淆 `obfs`、`pinSHA256` 等）
  - `hysteria://`、`hy://`（Hysteria v1）
  - `vless://`（支持 **Reality**、**XHTTP / SplitHTTP**（含 `extra` JSON）、WS、HTTPUpgrade、gRPC、H2、TCP）
  - `vmess://`（支持标准 V2RayN Base64 JSON 及 URI 格式）
  - `trojan://`（支持 TCP / WS / HTTPUpgrade / gRPC）
  - `ss://`（支持 SIP002、旧版全 Base64、SS-2022 及 `obfs` / `v2ray-plugin` / `shadow-tls`）
  - `ssr://`、`tuic://`（v5 / v4）、`anytls://`、`wireguard://` / `wg://`、`socks://` / `socks5://` / `socks5h://`、`http://` / `https://`、`ssh://`、`mieru://`、`snell://`
  - 支持直接粘贴多行链接或 Base64 编码订阅内容（自动解码）。
- **极简分流规则**：仅区分中国大陆与海外流量，使用 `MetaCubeX/meta-rules-dat`（`.mrs` 格式，支持 `jsDelivr CDN` 与 `GitHub Raw` 切换）：
  - `private-domain`、`private-ip`、`cn-domain`、`cn-ip` -> `DIRECT`
  - 其余海外流量 -> `MATCH,节点选择`
- **国内外 DNS 分流**：开启 `respect-rules: true`，国内/私有域名走阿里/腾讯 DoH，海外域名走 `1.1.1.1` / `8.8.8.8` DoH 并经代理节点解析，`proxy-server-nameserver` 独立解析节点域名防止回环。
- **链式代理 (`dialer-proxy`)**：支持在网页端可视化配置 2 跳及多跳（3 跳及以上）链式代理，支持动态「前置代理」或「自动选择」策略组作为前置入口，保留原始直连节点。

---

## 使用方式

### 方式一：直接打开网页（无需启动服务器）

克隆仓库后，直接用浏览器打开 `static/index.html` 即可离线使用：

```bash
git clone https://github.com/loongio/Sub2FlClash.git
cd Sub2FlClash
```

### 方式二：启动纯静态 HTTP 服务（仅使用 Python 3 标准库）

默认监听地址为 `http://0.0.0.0:5283`（可通过环境变量 `HOST` 和 `PORT` 自定义）。

#### 1. 前台启动（适合调试）

```bash
python3 server.py
```

按 `Ctrl + C` 即可关闭。

#### 2. 后台启动（推荐日常使用）

```bash
nohup python3 server.py > sub2flclash.log 2>&1 & echo $! > sub2flclash.pid
```

查看运行状态与日志：

```bash
ss -tln | grep 5283
tail -f sub2flclash.log
```

#### 3. 手动关闭服务

方式一（使用 PID 文件）：

```bash
kill $(cat sub2flclash.pid) && rm -f sub2flclash.pid
```

方式二（直接按进程匹配关闭）：

```bash
pkill -f "server.py"
```

#### 4. 自定义监听地址或端口

```bash
HOST=127.0.0.1 PORT=8080 python3 server.py
```

---

## 接口说明

`server.py` 仅提供纯静态资源与健康检查，不接收或保存任何节点数据：

- `GET /`、`GET /index.html`：网页转换界面
- `GET /converter.js`：前端本地转换脚本
- `GET /health`：健康检查，返回 `{"status": "ok", "mode": "client-only"}`

---

## 运行单元测试

```bash
python3 -m unittest discover -s tests -v
```

---

## 开源协议

本项目基于 [MIT License](LICENSE) 开源。
