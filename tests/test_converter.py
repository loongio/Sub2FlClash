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
