# Sub2FlClash

纯前端本地转换的代理节点链接转换工具：所有解析、链式代理构建与配置生成均在浏览器本地内存中完成，**不向服务器上传也不保存任何节点链接信息**。支持将各类节点链接、Base64 订阅及 Clash/Mihomo YAML 节点列表转换为 **FlClash (Mihomo)** 配置文件、**仅节点列表 (Proxies YAML)** 与**标准 Base64 节点订阅**。

## 功能特点

- **纯本地处理，零数据留存**：
  - 节点解析、链式代理与 YAML / Base64 生成全部由浏览器本地 [converter.js](static/converter.js) 完成。
  - 不使用 `localStorage`、`sessionStorage`、Cookie 或任何后端存储，不保存任何服务器节点链接信息。
  - 可直接双击打开 `static/index.html` 离线使用，也可通过 `server.py` 或任意静态文件服务器（如 Nginx、GitHub Pages）托管。
  - 支持直接导入或拖拽本地 `.txt` / `.yaml` / `.yml` / `.conf` 文件（仅浏览器本地 `FileReader` 读取）。
- **支持 FlClash / Mihomo 全协议与 Clash YAML 解析**：
  - `hy2://`、`hysteria2://`（支持端口跳跃 `mport`、`hop-interval`、`cwnd`、混淆 `obfs`、`pinSHA256` 等）
  - `hysteria://`、`hy://`（Hysteria v1）
  - `vless://`（支持 **Reality**、**XHTTP / SplitHTTP**（含 `extra` JSON）、WS（含 `?ed=` Early Data）、HTTPUpgrade、gRPC、H2、TCP HTTP 伪装）
  - `vmess://`（支持标准 V2RayN Base64 JSON 及 URI 格式，含 WS Early Data / gRPC / H2 / HTTPUpgrade）
  - `trojan://`（支持 TCP / WS / HTTPUpgrade / gRPC / H2 及 Reality）
  - `ss://`（支持 SIP002、旧版全 Base64、SS-2022、`tfo`、`uot` 及 `obfs` / `v2ray-plugin` / `shadow-tls`）
  - `ssr://`、`tuic://`（v5 / v4）、`anytls://`、`juicity://`、`wireguard://` / `wg://`、`socks://` / `socks5://` / `socks5h://`、`http://` / `https://`、`ssh://`、`mieru://`、`snell://`
  - 支持直接粘贴多行链接、Base64 编码订阅内容（自动解码）以及 **Clash / Mihomo YAML**（完整配置或 `proxies:` 节点列表）。
- **多规则模板与自定义分流（`.mrs` 二进制规则集）**：
  - 使用 `MetaCubeX/meta-rules-dat`（`.mrs` 格式，支持 `jsDelivr CDN`、`Fastly jsDelivr CDN` 与 `GitHub Raw` 切换）：
  - **极简分流**（默认）：仅区分 `private` / `cn` 与海外流量（`MATCH,节点选择`）。
  - **标准分流**：内置 **广告拦截**（`category-ads-all`）、**AI 服务**（`category-ai-!cn`）、**流媒体**（YouTube / Netflix / Disney）、**Telegram**（Domain + IP）、Google / GitHub 与中国大陆直连分流。
  - **全局代理**：仅私有网络直连，其余全部走代理。
  - 支持添加自定义置顶规则（每行一条 Clash 规则）。
- **节点筛选、去重、国旗与地区分组**：
  - 支持过滤机场信息/到期/流量节点、正则/关键词包含与排除、节点去重、自动添加国旗 Emoji、按名称/地区/协议排序。
  - 支持自动生成地区 `url-test` 测速分组与 `fallback` 故障转移分组。
- **默认开启防泄露、防卡死与 TUN 全局接管**：
  - 网页端无需手动点选高级配置，转换时自动启用：域名嗅探 (`sniffer` + `profile.store-selected`)、`fake-ip-filter`（含系统连通性检测域名过滤）、`tun` 虚拟网卡模式（含 `strict-route: true` 防止流量绕过物理网卡泄露）、**禁用 QUIC (UDP 443)**、**拦截 WebRTC STUN 探测**（UDP/TCP `3478`/`5349`/`19302` 与 `stun` 域名）、**纯 IP 加密 DNS**（`223.5.5.5` / `1.12.12.12` DoH）以及 **REALITY `support-x25519mlkem768: true`**（兼容新版 Xray 服务端）。
  - 默认关闭 IPv6，避免无 IPv6 节点时产生真实 IPv6 泄露或双栈 AAAA 卡顿；内置 TCP `keep-alive-idle/interval: 15` 与 `prefer-h3: false` 减少连接卡死。
  - 转换后提供 **DNS 解析链路与防泄露诊断** 面板及独立 **仅 DNS 配置 (`dns.yaml`)** 预览/导出。
  - 支持导出完整 `flclash.yaml`、仅 DNS 配置 `dns.yaml`、仅节点列表 `proxies.yaml`、标准 Base64 订阅与原始节点链接。
- **国内外 DNS 分流**：开启 `respect-rules: true` 与 `cache-algorithm: arc`，国内/直连 DoH 自动附加 `#DIRECT` 标记防回环，`cn-ip` 规则附加 `no-resolve` 避免阻塞式远程 DNS 探测；海外域名走 `1.1.1.1` / `8.8.8.8` DoH 并经代理节点解析，`proxy-server-nameserver` 独立解析节点域名防止回环。
- **精简策略组与链式代理 (`dialer-proxy`)**：取消「自动选择」分组，默认仅保留「节点选择」与「链式代理」策略组；配置链式代理后，落地节点会自动从「节点选择」列表中隐藏，避免误选直连落地。支持 2 跳及多跳链式代理与动态「前置代理」策略组，保留原始直连节点。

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

#### 3. systemd 持久运行与开机自启动（推荐）

如需在 Linux 服务器上持久运行并实现开机自启动（监听 `0.0.0.0:5283`），可创建 `/etc/systemd/system/sub2flclash.service`（注意将 `User`、`Group`、`WorkingDirectory` 与 `ExecStart` 中的路径调整为实际部署用户与目录）：

```ini
[Unit]
Description=Sub2FlClash Pure Client-Side Static HTTP Server
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
User=debian
Group=debian
WorkingDirectory=/home/debian/dev/Sub2FlClash
Environment=HOST=0.0.0.0
Environment=PORT=5283
ExecStart=/usr/bin/python3 /home/debian/dev/Sub2FlClash/server.py
Restart=always
RestartSec=3
NoNewPrivileges=true
PrivateTmp=true

[Install]
WantedBy=multi-user.target
```

重载配置并启用开机自启动与立即运行：

```bash
sudo systemctl daemon-reload
sudo systemctl enable --now sub2flclash.service
```

常用运维命令：

```bash
# 查看服务状态
systemctl status sub2flclash.service

# 查看实时日志
journalctl -u sub2flclash.service -f

# 重启服务
sudo systemctl restart sub2flclash.service

# 停止并取消开机自启动
sudo systemctl disable --now sub2flclash.service
```

#### 4. 手动关闭服务（nohup 方式）

方式一（使用 PID 文件）：

```bash
kill $(cat sub2flclash.pid) && rm -f sub2flclash.pid
```

方式二（直接按进程匹配关闭）：

```bash
pkill -f "server.py"
```

#### 5. 自定义监听地址或端口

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
