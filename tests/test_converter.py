import json
import shutil
import subprocess
import sys
import tempfile
import threading
import unittest
from http.server import ThreadingHTTPServer
from pathlib import Path
from urllib.error import HTTPError
from urllib.request import Request, urlopen

ROOT_DIR = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT_DIR))

import server  # noqa: E402

CONVERTER_JS = ROOT_DIR / "static" / "converter.js"


def _find_js_runtime() -> str:
    for candidate in ("gjs", "node"):
        path = shutil.which(candidate)
        if path:
            return path
    raise RuntimeError("No supported JS runtime found (requires gjs or node)")


class TestJSConverter(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.js_runtime = _find_js_runtime()
        cls.converter_src = CONVERTER_JS.read_text(encoding="utf-8")

    def _run_js(self, script_body: str) -> dict:
        full_script = f"""{self.converter_src}
function assert(cond, msg) {{
  if (!cond) throw new Error(msg || "Assertion failed");
}}
function assertEq(actual, expected, msg) {{
  const a = JSON.stringify(actual);
  const b = JSON.stringify(expected);
  if (a !== b) throw new Error((msg || "Not equal") + ": expected " + b + ", got " + a);
}}
const result = (function() {{
{script_body}
}})();
const out = JSON.stringify(result !== undefined ? result : {{ ok: true }});
if (typeof print === "function") print(out);
else console.log(out);
"""
        with tempfile.NamedTemporaryFile("w", suffix=".js", encoding="utf-8", delete=False) as tf:
            tf.write(full_script)
            tf_path = tf.name
        try:
            proc = subprocess.run(
                [self.js_runtime, tf_path],
                capture_output=True,
                text=True,
                check=True,
            )
            return json.loads(proc.stdout.strip().splitlines()[-1])
        finally:
            Path(tf_path).unlink(missing_ok=True)

    def test_parse_all_protocols(self) -> None:
        self._run_js("""
const C = Sub2FlClash;

const hy2 = C.parseHy2(
  "hy2://p%40ssword@jp.example.com:443,20000-30000" +
  "?sni=cdn.example.com&obfs=salamander&obfs-password=obfs%231" +
  "&insecure=1&pinSHA256=sha256/abc123&upmbps=50&downmbps=200" +
  "&alpn=h3,h2&fastopen=1#%E6%97%A5%E6%9C%AC%E8%8A%82%E7%82%B9"
);
assertEq(hy2.name, "日本节点");
assertEq(hy2.type, "hysteria2");
assertEq(hy2.port, 443);
assertEq(hy2.ports, "443,20000-30000");
assertEq(hy2.password, "p@ssword");
assertEq(hy2["obfs-password"], "obfs#1");
assert(hy2["skip-cert-verify"] === true);
assertEq(hy2.up, "50 Mbps");
assertEq(hy2.down, "200 Mbps");
assertEq(hy2.alpn, ["h3", "h2"]);
assert(hy2.tfo === true);

const hy1 = C.parseHysteria("hysteria://hy.example.com:443?auth=secret&protocol=wechat-video&upmbps=30&downmbps=100&obfs=xplus&obfsParam=obfs123&peer=hy.example.com&insecure=1&fastopen=1#HY1");
assertEq(hy1.type, "hysteria");
assertEq(hy1["auth-str"], "secret");
assertEq(hy1.obfs, "obfs123");
assert(hy1["fast-open"] === true);

const vlessReality = C.parseVless(
  "vless://11111111-2222-3333-4444-555555555555@us.example.com:443" +
  "?encryption=none&flow=xtls-rprx-vision&security=reality" +
  "&sni=www.microsoft.com&fp=firefox&pbk=PubKey123&sid=01234567&type=tcp#US-Reality"
);
assertEq(vlessReality.servername, "www.microsoft.com");
assertEq(vlessReality["reality-opts"], { "public-key": "PubKey123", "short-id": "01234567" });

const extra = encodeURIComponent(JSON.stringify({
  headers: { Referer: "https://example.com" },
  xPaddingBytes: "100-1000",
  noGRPCHeader: false,
  xmux: { maxConcurrency: "16-32", cMaxReuseTimes: 32 },
}));
const xhttp = C.parseVless(
  "vless://11111111-2222-3333-4444-555555555555@xhttp.example.com:443" +
  "?security=reality&sni=www.apple.com&fp=chrome&pbk=PubKey&sid=01&type=xhttp&path=%2Fapi&host=cdn.example.com&mode=stream-one&extra=" + extra + "#XHTTP"
);
assertEq(xhttp.network, "xhttp");
assertEq(xhttp["xhttp-opts"]["reuse-settings"], { "max-concurrency": "16-32", "c-max-reuse-times": 32 });

const split = C.parseVless("vless://11111111-2222-3333-4444-555555555555@split.example.com:443?security=tls&type=splithttp&path=%2Fs#Split");
assertEq(split.network, "xhttp");

const ws = C.parseVless("vless://11111111-2222-3333-4444-555555555555@[2001:db8::2]:8443?security=tls&sni=ws.example.com&type=ws&host=cdn.example.com&path=%2Fws#WS");
assertEq(ws.server, "2001:db8::2");
assertEq(ws["ws-opts"], { path: "/ws", headers: { Host: "cdn.example.com" } });

const hu = C.parseVless("vless://11111111-2222-3333-4444-555555555555@hu.example.com:443?security=tls&type=httpupgrade&host=hu.example.com&path=%2Fup#HU");
assertEq(hu.network, "ws");
assert(hu["ws-opts"]["v2ray-http-upgrade"] === true);

const grpc = C.parseVless("vless://11111111-2222-3333-4444-555555555555@grpc.example.com:443?security=reality&pbk=PubKey&type=grpc&serviceName=mygrpc#GRPC");
assertEq(grpc["grpc-opts"], { "grpc-service-name": "mygrpc" });

const vmessUri = "vmess://" + C.b64EncodeStr(JSON.stringify({
  v: "2", ps: "VMess-WS", add: "vm.example.com", port: "443",
  id: "11111111-2222-3333-4444-555555555555", aid: "0", scy: "auto",
  net: "ws", host: "cdn.vm.com", path: "/vm", tls: "tls", sni: "vm.example.com"
}));
const vm = C.parseVmess(vmessUri);
assertEq(vm.type, "vmess");
assertEq(vm["ws-opts"], { path: "/vm", headers: { Host: "cdn.vm.com" } });

const tr = C.parseTrojan("trojan://tpass@tr.example.com:443?sni=tr.example.com&type=grpc&serviceName=trgrpc#Trojan");
assertEq(tr["grpc-opts"], { "grpc-service-name": "trgrpc" });

const ss = C.parseSs("ss://" + C.b64EncodeStr("aes-256-gcm:sspass").replace(/=+$/, "") + "@ss.example.com:8388?plugin=obfs-local%3Bobfs%3Dhttp%3Bobfs-host%3Dbing.com#SS-Obfs");
assertEq(ss.plugin, "obfs");
assertEq(ss["plugin-opts"], { mode: "http", host: "bing.com" });

const ss2022 = C.parseSs("ss://2022-blake3-aes-128-gcm:k1:k2@ss22.example.com:9000#SS2022");
assertEq(ss2022.password, "k1:k2");

const b64Pw = C.b64EncodeStr("ssrpass").replace(/=+$/, "");
const b64Rem = C.b64EncodeStr("香港SSR").replace(/=+$/, "");
const ssr = C.parseSsr("ssr://" + C.b64EncodeStr("ssr.example.com:443:auth_sha1_v4:chacha20-ietf:tls1.2_ticket_auth:" + b64Pw + "/?remarks=" + b64Rem));
assertEq(ssr.name, "香港SSR");
assertEq(ssr.password, "ssrpass");

const tuic = C.parseTuic("tuic://11111111-2222-3333-4444-555555555555:tpass@tuic.example.com:443?congestion_control=bbr&alpn=h3&sni=tuic.example.com#TUIC");
assertEq(tuic["congestion-controller"], "bbr");

const anytls = C.parseAnytls("anytls://apass@any.example.com:443?sni=any.example.com&fp=chrome#AnyTLS");
assertEq(anytls["client-fingerprint"], "chrome");

const wg = C.parseWireguard("wireguard://privkey@wg.example.com:51820?address=10.0.0.2/32,fd00::2/128&publickey=pubkey&presharedkey=psk&mtu=1420&reserved=1,2,3#WG");
assertEq(wg.ip, "10.0.0.2");
assertEq(wg.ipv6, "fd00::2");
assertEq(wg.reserved, [1, 2, 3]);

const socks = C.parseSocks("socks5://user:pass@1.2.3.4:1080#Socks");
assertEq(socks.type, "socks5");

const https = C.parseHttp("https://u:p@proxy.example.com:443?sni=proxy.example.com#HTTPS");
assert(https.tls === true);

const ssh = C.parseSsh("ssh://root:pw@ssh.example.com:22#SSH");
assertEq(ssh.username, "root");

const mieru = C.parseMieru("mieru://muser:mpass@mieru.example.com:8443?transport=UDP#Mieru");
assertEq(mieru.transport, "UDP");

const snell = C.parseSnell("snell://psk123@snell.example.com:6160?version=4&obfs=http&obfs-host=bing.com#Snell");
assertEq(snell.version, 4);
assertEq(snell["obfs-opts"], { mode: "http", host: "bing.com" });
""")

    def test_yaml_quoting_base64_and_rules(self) -> None:
        self._run_js("""
const C = Sub2FlClash;

const yamlText = C.dumpYaml({ "short-id": "01234567", ports: "443,20000-30000", flag: true, emptyArr: [], emptyObj: {} });
assert(yamlText.includes('short-id: "01234567"'));
assert(yamlText.includes('ports: "443,20000-30000"'));
assert(yamlText.includes("flag: true"));
assert(yamlText.includes("emptyArr: []"));
assert(yamlText.includes("emptyObj: {}"));

let b64Failed = false;
try {
  C.b64DecodeStr("a==");
} catch (_err) {
  b64Failed = true;
}
assert(b64Failed, "Malformed base64 'a==' must throw");

const raw = ["hy2://pw@a.example.com:443#SameName", "hy2://pw@b.example.com:443#SameName", "unknown://unsupported"].join("\\n");
const parsed = C.parseLinks(C.b64EncodeStr(raw));
assertEq(parsed.nodes.length, 2);
assertEq(parsed.nodes[0].name, "SameName");
assertEq(parsed.nodes[1].name, "SameName 2");
assertEq(parsed.errors.length, 1);

const res = C.convertLinks(
  "hy2://pw@jp.example.com:443#日本节点\\nvless://11111111-2222-3333-4444-555555555555@us.example.com:443?security=reality&sni=www.microsoft.com&pbk=PubKey&sid=01234567#US",
  "github"
);
assert(res.ok === true);
assert(res.flclash_yaml.includes("https://raw.githubusercontent.com/MetaCubeX/meta-rules-dat/meta/geo/geosite/cn.mrs"));
assert(res.flclash_yaml.includes('- "RULE-SET,private-domain,DIRECT"'));
assert(res.flclash_yaml.includes('- "MATCH,节点选择"'));
assert(res.flclash_yaml.includes("respect-rules: true"));
assertEq(C.b64DecodeStr(res.base64_sub), res.raw_sub);
assertEq(res.nodes[0].detail, "Hysteria2");
""")

    def test_chains_and_immutability(self) -> None:
        self._run_js("""
const C = Sub2FlClash;

const parsed = C.parseLinks(
  "hy2://pw@hk.example.com:443#HK\\n" +
  "trojan://tpw@sg.example.com:443#SG\\n" +
  "vless://11111111-2222-3333-4444-555555555555@us.example.com:443?security=reality&pbk=PubKey#US"
);
const snapshot = JSON.stringify(parsed.nodes);

const info3 = C.buildChainProxiesAndGroups(parsed.nodes, {
  enabled: true,
  default_route: true,
  chains: [{ name: "3Hop", hops: ["HK", "SG", "US"] }]
});
assertEq(info3.chain_exit_names, ["3Hop"]);
assertEq(info3.proxies.length, 2);
assertEq(info3.proxies[0].name, "3Hop · 第2跳");
assertEq(info3.proxies[0]["dialer-proxy"], "HK");
assertEq(info3.proxies[1].name, "3Hop");
assertEq(info3.proxies[1]["dialer-proxy"], "3Hop · 第2跳");
assertEq(JSON.stringify(parsed.nodes), snapshot);

const infoDyn = C.buildChainProxiesAndGroups(parsed.nodes, {
  enabled: true,
  default_route: false,
  chains: [
    { name: "动态前置US", hops: [C.CHAIN_GROUP_FRONT, "US"] },
    { name: "自动前置SG", hops: [C.CHAIN_GROUP_AUTO, "SG"] },
    { name: "SelfLoop", hops: ["HK", "HK"] },
    { name: "HK", hops: ["HK", "SG"] }
  ]
});
assertEq(infoDyn.warnings.length, 1);
assert(infoDyn.uses_front_group === true);
assertEq(infoDyn.front_group_proxies, ["HK", "SG"]);
assertEq(infoDyn.chain_exit_names, ["动态前置US", "自动前置SG", "HK 2"]);
""")

    def test_extended_protocols_and_edge_cases(self) -> None:
        self._run_js("""
const C = Sub2FlClash;

const juicity = C.parseJuicity(
  "juicity://11111111-2222-3333-4444-555555555555:jpass@juicy.example.com:8443" +
  "?sni=juicy.example.com&congestion_control=bbr&allow_insecure=1&pinned_certchain_sha256=sha256/xyz#JuicityNode"
);
assertEq(juicity.type, "juicity");
assertEq(juicity.uuid, "11111111-2222-3333-4444-555555555555");
assertEq(juicity.password, "jpass");
assertEq(juicity["congestion-control"], "bbr");
assert(juicity["skip-cert-verify"] === true);
assertEq(juicity.fingerprint, "sha256/xyz");
assertEq(C.summarizeNode(juicity).detail, "Juicity");

const vlessEd = C.parseVless(
  "vless://11111111-2222-3333-4444-555555555555@ws.example.com:443" +
  "?security=tls&type=ws&host=cdn.example.com&path=%2Fws%3Fed%3D2048#VlessED"
);
assertEq(vlessEd.servername, "cdn.example.com");
assertEq(vlessEd["ws-opts"], {
  path: "/ws",
  headers: { Host: "cdn.example.com" },
  "max-early-data": 2048,
  "early-data-header-name": "Sec-WebSocket-Protocol",
});

const vlessTcpHttp = C.parseVless(
  "vless://11111111-2222-3333-4444-555555555555@http.example.com:80" +
  "?type=tcp&headerType=http&host=a.com,b.com&path=%2Fdl#VlessHTTP"
);
assertEq(vlessTcpHttp.network, "http");
assertEq(vlessTcpHttp["http-opts"], { path: ["/dl"], headers: { Host: ["a.com", "b.com"] } });

const vmessUriWs = C.parseVmess(
  "vmess://11111111-2222-3333-4444-555555555555@vm.example.com:443" +
  "?type=ws&security=tls&host=vmcdn.example.com&path=%2Fchat%3Fed%3D1024&fp=chrome&alpn=h2,http/1.1#VMessURI"
);
assertEq(vmessUriWs.servername, "vmcdn.example.com");
assertEq(vmessUriWs["client-fingerprint"], "chrome");
assertEq(vmessUriWs.alpn, ["h2", "http/1.1"]);
assertEq(vmessUriWs["ws-opts"]["max-early-data"], 1024);

const trojanReality = C.parseTrojan(
  "trojan://tpass@tr.example.com:443?security=reality&pbk=PubKey123&sid=01ab&sni=www.apple.com#TrojanReality"
);
assertEq(trojanReality["client-fingerprint"], "chrome");
assertEq(trojanReality["reality-opts"], { "public-key": "PubKey123", "short-id": "01ab" });

const trojanH2 = C.parseTrojan(
  "trojan://tpass@tr.example.com:443?type=h2&host=h1.example.com,h2.example.com&path=%2Fh2#TrojanH2"
);
assertEq(trojanH2.network, "h2");
assertEq(trojanH2["h2-opts"], { path: "/h2", host: ["h1.example.com", "h2.example.com"] });

const ssExt = C.parseSs(
  "ss://" + C.b64EncodeStr("aes-256-gcm:pw").replace(/=+$/, "") + "@ss.example.com:443" +
  "?tfo=1&uot=1&plugin=v2ray-plugin%3Bmode%3Dwebsocket%3Btls%3Bhost%3Dss.example.com%3Bskip-cert-verify%3D1%3Bmux%3D0#SSExt"
);
assert(ssExt.tfo === true);
assert(ssExt["udp-over-tcp"] === true);
assert(ssExt["plugin-opts"]["skip-cert-verify"] === true);
assert(ssExt["plugin-opts"].mux === false);

const hy2Ext = C.parseHy2("hy2://pw@hy.example.com:443?hop-interval=30&cwnd=100#HY2Ext");
assertEq(hy2Ext["hop-interval"], 30);
assertEq(hy2Ext.cwnd, 100);

const tuicExt = C.parseTuic(
  "tuic://11111111-2222-3333-4444-555555555555:pw@tuic.example.com:443" +
  "?heartbeat-interval=10000&request-timeout=8000&max-udp-relay-packet-size=1500#TuicExt"
);
assertEq(tuicExt["heartbeat-interval"], 10000);
assertEq(tuicExt["request-timeout"], 8000);
assertEq(tuicExt["max-udp-relay-packet-size"], 1500);
""")

    def test_clash_yaml_input_parsing(self) -> None:
        self._run_js("""
const C = Sub2FlClash;

const clashYaml = `
mixed-port: 7890
proxies:
  # inline flow object
  - { name: "HK Flow", type: ss, server: hk.example.com, port: 443, cipher: aes-256-gcm, password: "pw1", plugin: obfs, plugin-opts: { mode: tls, host: bing.com } }
  # block-style object
  - name: JP Block
    type: vless
    server: jp.example.com
    port: 443
    uuid: 11111111-2222-3333-4444-555555555555
    tls: true
    network: ws
    ws-opts:
      path: /ws
      headers:
        Host: jp.example.com
proxy-groups:
  - name: PROXY
    type: select
    proxies:
      - HK Flow
      - JP Block
rules:
  - MATCH,PROXY
`;

const parsed = C.parseLinks(clashYaml);
assertEq(parsed.input_format, "clash_yaml");
assertEq(parsed.errors.length, 0);
assertEq(parsed.nodes.length, 2);
assertEq(parsed.nodes[0].name, "HK Flow");
assertEq(parsed.nodes[0]["plugin-opts"], { mode: "tls", host: "bing.com" });
assertEq(parsed.nodes[1].name, "JP Block");
assertEq(parsed.nodes[1]["ws-opts"].headers.Host, "jp.example.com");

const conv = C.convertLinks(clashYaml, "jsdelivr");
assert(conv.ok === true);
assertEq(conv.input_format, "clash_yaml");
assertEq(conv.base64_sub, "");
assertEq(conv.raw_sub, "");
assert(conv.proxies_yaml.includes("HK Flow"));
assert(conv.flclash_yaml.includes("JP Block"));
""")

    def test_node_processing_pipeline(self) -> None:
        self._run_js("""
const C = Sub2FlClash;

assertEq(C.detectNodeRegion("Singapore 01").code, "SG");
assertEq(C.detectNodeRegion("Hong Kong BGP").code, "HK");
assertEq(C.detectNodeRegion("India Mumbai").code, "IN");

const rawLinks = [
  "hy2://pw@info.example.com:443#剩余流量：50GB",
  "hy2://pw@hk.example.com:443#Hong Kong 01",
  "hy2://pw@hk.example.com:443#HK Duplicate",
  "vless://11111111-2222-3333-4444-555555555555@jp.example.com:443?security=reality&pbk=PubKey#🇯🇵 Tokyo 01",
  "trojan://tpw@us.example.com:443#US Test Node",
  "trojan://tpw@sg.example.com:443#Singapore 02",
].join("\\n");

const conv = C.convertLinks(rawLinks, "jsdelivr", null, {
  filter_info_nodes: true,
  deduplicate: true,
  add_flag_emoji: true,
  exclude_regex: "Test",
  sort_mode: "region",
});

assert(conv.ok === true);
assertEq(conv.filtered_count, 3);
assertEq(conv.nodes.map((n) => n.name), [
  "🇭🇰 Hong Kong 01",
  "🇯🇵 Tokyo 01",
  "🇸🇬 Singapore 02",
]);

const parsed = C.parseLinks(rawLinks);
const badRegexRes = C.processNodes(parsed.nodes, parsed.raw_uris, {
  include_regex: "[invalid",
});
assertEq(badRegexRes.warnings.length, 1);
""")

    def test_rule_presets_and_mihomo_options(self) -> None:
        self._run_js("""
const C = Sub2FlClash;

const links = [
  "hy2://pw@hk.example.com:443#HK-01",
  "vless://11111111-2222-3333-4444-555555555555@jp.example.com:443?security=reality&pbk=PubKey#JP-01",
  "trojan://tpw@us.example.com:443#US-01",
].join("\\n");

const stdRes = C.convertLinks(links, "fastly", null, {
  rule_preset: "standard",
  enable_region_groups: true,
  enable_fallback: true,
  enable_sniffer: true,
  enable_tun: true,
  enable_fake_ip_filter: true,
  custom_rules: "DOMAIN-SUFFIX,example.org,DIRECT\\n# comment",
});

assert(stdRes.ok === true);
assert(stdRes.flclash_yaml.includes("https://fastly.jsdelivr.net/gh/MetaCubeX/meta-rules-dat@meta/geo/geosite/category-ai-!cn.mrs"));
assert(stdRes.flclash_yaml.includes("AI 服务"));
assert(stdRes.flclash_yaml.includes("流媒体"));
assert(stdRes.flclash_yaml.includes("广告拦截"));
assert(stdRes.flclash_yaml.includes("故障转移"));
assert(stdRes.flclash_yaml.includes("🇭🇰 香港节点"));
assert(stdRes.flclash_yaml.includes("sniffer:"));
assert(stdRes.flclash_yaml.includes("tun:"));
assert(stdRes.flclash_yaml.includes("fake-ip-filter:"));
assert(stdRes.flclash_yaml.includes("DOMAIN-SUFFIX,example.org,DIRECT"));
assert(stdRes.proxies_yaml.includes("proxies:"));
assertEq(stdRes.protocol_stats, { hysteria2: 1, vless: 1, trojan: 1 });

const globalRes = C.convertLinks(links, "github", null, {
  rule_preset: "global",
});
assert(globalRes.ok === true);
assert(!globalRes.flclash_yaml.includes("cn-domain"));
assert(globalRes.flclash_yaml.includes("private-domain"));
assert(globalRes.flclash_yaml.includes('- "MATCH,节点选择"'));

const antiLeakRes = C.convertLinks(links, "jsdelivr", null, {
  block_quic: true,
  block_webrtc: true,
  strict_ip_dns: true,
});
assert(antiLeakRes.ok === true);
assert(antiLeakRes.flclash_yaml.includes("AND,((NETWORK,UDP),(DST-PORT,443)),REJECT"));
assert(antiLeakRes.flclash_yaml.includes("AND,((NETWORK,UDP),(DST-PORT,3478)),REJECT"));
assert(antiLeakRes.flclash_yaml.includes("AND,((NETWORK,UDP),(DST-PORT,5349)),REJECT"));
assert(antiLeakRes.flclash_yaml.includes("AND,((NETWORK,UDP),(DST-PORT,19302)),REJECT"));
assert(antiLeakRes.flclash_yaml.includes("DOMAIN-KEYWORD,stun,REJECT"));
assert(antiLeakRes.flclash_yaml.includes("https://1.12.12.12/dns-query"));
assert(!antiLeakRes.flclash_yaml.includes("doh.pub"));
assert(!antiLeakRes.flclash_yaml.includes("dns.alidns.com"));
""")

    def test_dns_inspection_anti_leak_and_anti_hang(self) -> None:
        self._run_js("""
const C = Sub2FlClash;
const links = [
  "hy2://pw@hk.example.com:443#HK-01",
  "vless://11111111-2222-3333-4444-555555555555@jp.example.com:443?security=reality&pbk=PubKey#JP-01",
].join("\\n");

// Default safe options: ipv6 off, cn-ip no-resolve, #DIRECT, prefer-h3 false, keep-alive, no 自动选择
const defRes = C.convertLinks(links, "jsdelivr");
assert(defRes.ok === true);
assert(defRes.flclash_yaml.includes("ipv6: false"));
assert(defRes.flclash_yaml.includes("cache-algorithm: arc"));
assert(defRes.flclash_yaml.includes("prefer-h3: false"));
assert(defRes.flclash_yaml.includes("keep-alive-idle: 15"));
assert(defRes.flclash_yaml.includes("keep-alive-interval: 15"));
assert(!defRes.flclash_yaml.includes("自动选择"));
assert(defRes.flclash_yaml.includes("https://dns.alidns.com/dns-query#DIRECT"));
assert(defRes.flclash_yaml.includes("https://doh.pub/dns-query#DIRECT"));
assert(defRes.flclash_yaml.includes('- "RULE-SET,cn-ip,DIRECT,no-resolve"'));
assert(defRes.dns_yaml.includes("enhanced-mode: fake-ip"));
assertEq(defRes.dns_summary.ipv6, false);
assertEq(defRes.dns_summary.prefer_h3, false);
assertEq(defRes.dns_summary.cache_algorithm, "arc");

// enable_fallback / enable_region_groups still emit lazy: true
const lazyRes = C.convertLinks(links, "jsdelivr", null, {
  enable_fallback: true,
  enable_region_groups: true,
});
assert(lazyRes.flclash_yaml.includes("lazy: true"));
assert(!lazyRes.flclash_yaml.includes("自动选择"));

// Chain proxy hides landing node from 节点选择 and keeps only 节点选择 & 链式代理
const chainLinks = [
  "hy2://pw@hk.example.com:443#HK",
  "vless://11111111-2222-3333-4444-555555555555@us.example.com:443?security=reality&pbk=PubKey#US",
].join("\\n");
const chainRes = C.convertLinks(chainLinks, "jsdelivr", {
  enabled: true,
  default_route: true,
  chains: [{ name: "HK2US", hops: ["HK", "US"] }],
});
assert(chainRes.ok === true);
assert(!chainRes.flclash_yaml.includes("自动选择"));
const groupSection = chainRes.flclash_yaml.split("proxy-groups:")[1].split("rule-providers:")[0];
const selectSection = groupSection.split('- name: "链式代理"')[0];
assert(selectSection.includes('"链式代理"'));
assert(selectSection.includes("- HK"));
assert(!selectSection.includes("- US"));
assert(groupSection.includes("- HK2US"));

// enable_ipv6, strict_ip_dns, block_webrtc, enable_fake_ip_filter, enable_tun, global preset
const hardRes = C.convertLinks(links, "jsdelivr", null, {
  rule_preset: "global",
  enable_ipv6: true,
  strict_ip_dns: true,
  block_webrtc: true,
  block_quic: true,
  enable_fake_ip_filter: true,
  enable_tun: true,
});
assert(hardRes.ok === true);
assert(hardRes.flclash_yaml.includes("ipv6: true"));
assert(hardRes.flclash_yaml.includes("https://223.5.5.5/dns-query#DIRECT"));
assert(hardRes.flclash_yaml.includes("https://1.12.12.12/dns-query#DIRECT"));
assert(hardRes.flclash_yaml.includes("AND,((NETWORK,TCP),(DST-PORT,3478)),REJECT"));
assert(hardRes.flclash_yaml.includes("AND,((NETWORK,TCP),(DST-PORT,5349)),REJECT"));
assert(hardRes.flclash_yaml.includes("strict-route: true"));
assert(hardRes.flclash_yaml.includes("captive.apple.com"));
assert(!hardRes.flclash_yaml.includes("+.stun.*.*"));

const checksById = Object.fromEntries(hardRes.dns_summary.checks.map((c) => [c.id, c]));
assertEq(checksById["strict-ip-dns"].status, "ok");
assertEq(checksById["ipv6"].status, "warn");
assertEq(checksById["webrtc"].status, "ok");
assertEq(checksById["quic"].status, "ok");
assertEq(checksById["tun"].status, "ok");
assertEq(checksById["fake-ip-filter"].status, "ok");

// Redir-Host mode
const redirRes = C.convertLinks(links, "jsdelivr", null, {
  dns_mode: "redir-host",
  enable_fake_ip_filter: true,
});
assert(redirRes.ok === true);
assert(redirRes.flclash_yaml.includes("enhanced-mode: redir-host"));
assert(!redirRes.flclash_yaml.includes("fake-ip-range:"));
assert(!redirRes.flclash_yaml.includes("fake-ip-filter:"));
assert(redirRes.flclash_yaml.includes("fallback-filter:"));
assertEq(redirRes.dns_summary.enhanced_mode, "redir-host");
assertEq(redirRes.dns_summary.fake_ip_range, null);
assert(!redirRes.flclash_yaml.includes("support-x25519mlkem768"));

// enable_reality_mlkem768: true adds support-x25519mlkem768 only to Reality nodes without mutating raw_nodes
const mlkemRes = C.convertLinks(links, "jsdelivr", null, {
  enable_reality_mlkem768: true,
});
assert(mlkemRes.ok === true);
assert(mlkemRes.flclash_yaml.includes("support-x25519mlkem768: true"));
assert(mlkemRes.raw_nodes[1]["reality-opts"]["support-x25519mlkem768"] === undefined);
""")


class TestStaticServer(unittest.TestCase):
    def setUp(self) -> None:
        self._httpd = ThreadingHTTPServer(("127.0.0.1", 0), server.Sub2FlClashHandler)
        self._port = self._httpd.server_address[1]
        self._thread = threading.Thread(target=self._httpd.serve_forever, daemon=True)
        self._thread.start()

    def tearDown(self) -> None:
        self._httpd.shutdown()
        self._httpd.server_close()

    def test_static_assets_only_and_no_node_storage(self) -> None:
        self.assertFalse((ROOT_DIR / "data").exists())
        self.assertFalse((ROOT_DIR / "data" / "subscriptions.json").exists())
        license_file = ROOT_DIR / "LICENSE"
        self.assertTrue(license_file.exists())
        self.assertIn("MIT License", license_file.read_text(encoding="utf-8"))

        with urlopen(f"http://127.0.0.1:{self._port}/") as resp:
            self.assertEqual(resp.status, 200)
            html = resp.read().decode("utf-8")
            self.assertIn("./converter.js", html)
            self.assertIn("chainModal", html)
            self.assertIn("dnsFlowGrid", html)
            self.assertIn("dnsChecksGrid", html)
            self.assertNotIn("advanced-panel", html)
            for forbidden in ("/api/convert", "/api/parse", "localStorage", "sessionStorage", "fetch("):
                self.assertNotIn(forbidden, html)

        with urlopen(f"http://127.0.0.1:{self._port}/converter.js") as resp:
            self.assertEqual(resp.status, 200)
            self.assertIn("application/javascript", resp.headers.get("Content-Type", ""))
            js_body = resp.read().decode("utf-8")
            self.assertIn("Sub2FlClash", js_body)

        with urlopen(f"http://127.0.0.1:{self._port}/health") as resp:
            self.assertEqual(resp.status, 200)
            health = json.loads(resp.read().decode("utf-8"))
            self.assertEqual(health, {"status": "ok", "mode": "client-only"})

        for api_path in ("/api/parse", "/api/convert"):
            req = Request(
                f"http://127.0.0.1:{self._port}{api_path}",
                data=b'{"links":"hy2://pw@a.com:443"}',
                headers={"Content-Type": "application/json"},
                method="POST",
            )
            with self.assertRaises(HTTPError) as ctx:
                urlopen(req)
            self.assertEqual(ctx.exception.code, 405)

        for sub_path in ("/sub/abc123/flclash", "/sub?target=flclash&data=abc"):
            with self.assertRaises(HTTPError) as ctx:
                urlopen(f"http://127.0.0.1:{self._port}{sub_path}")
            self.assertEqual(ctx.exception.code, 404)


if __name__ == "__main__":
    unittest.main()
