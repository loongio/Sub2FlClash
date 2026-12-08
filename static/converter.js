/**
 * Sub2FlClash client-side converter.
 * Pure vanilla JS (zero dependencies) with 1:1 parity to the original Python converter.
 * All proxy link parsing and config generation happen locally in browser memory.
 */
(function (root) {
  "use strict";

  const _YAML_KEYWORDS = new Set([
    "true",
    "false",
    "yes",
    "no",
    "on",
    "off",
    "y",
    "n",
    "null",
    "nan",
    "inf",
    "+inf",
    "-inf",
    ".inf",
    "+.inf",
    "-.inf",
    ".nan",
  ]);
  const _SAFE_BARE_STR_RE = /^[A-Za-z_][A-Za-z0-9_.-]*$/;
  const _SAFE_KEY_RE = /^[A-Za-z0-9_.-]+$/;

  function _needsQuotes(value, isKey) {
    if (value === "") return true;
    if (_YAML_KEYWORDS.has(value.toLowerCase())) return true;
    const pattern = isKey ? _SAFE_KEY_RE : _SAFE_BARE_STR_RE;
    return !pattern.test(value);
  }

  function _formatScalar(value, isKey) {
    if (value === null || value === undefined) return "null";
    if (Array.isArray(value) && value.length === 0) return "[]";
    if (_isPlainObject(value) && Object.keys(value).length === 0) return "{}";
    if (typeof value === "boolean") return value ? "true" : "false";
    if (typeof value === "number") return String(value);
    const text = String(value);
    if (_needsQuotes(text, Boolean(isKey))) {
      return JSON.stringify(text);
    }
    return text;
  }

  function _isPlainObject(val) {
    return val !== null && typeof val === "object" && !Array.isArray(val);
  }

  function _dumpYamlLines(value, indent) {
    const pad = " ".repeat(indent || 0);
    if (_isPlainObject(value)) {
      const keys = Object.keys(value);
      if (!keys.length) return [`${pad}{}`];
      const lines = [];
      for (const k of keys) {
        const v = value[k];
        const keyStr = _formatScalar(String(k), true);
        if ((_isPlainObject(v) && Object.keys(v).length > 0) || (Array.isArray(v) && v.length > 0)) {
          lines.push(`${pad}${keyStr}:`);
          lines.push(..._dumpYamlLines(v, (indent || 0) + 2));
        } else {
          lines.push(`${pad}${keyStr}: ${_formatScalar(v, false)}`);
        }
      }
      return lines;
    }

    if (Array.isArray(value)) {
      if (!value.length) return [`${pad}[]`];
      const lines = [];
      for (const item of value) {
        if (_isPlainObject(item) && Object.keys(item).length > 0) {
          let first = true;
          for (const k of Object.keys(item)) {
            const v = item[k];
            const keyStr = _formatScalar(String(k), true);
            const itemPrefix = first ? `${pad}- ` : `${pad}  `;
            first = false;
            if ((_isPlainObject(v) && Object.keys(v).length > 0) || (Array.isArray(v) && v.length > 0)) {
              lines.push(`${itemPrefix}${keyStr}:`);
              lines.push(..._dumpYamlLines(v, (indent || 0) + 4));
            } else {
              lines.push(`${itemPrefix}${keyStr}: ${_formatScalar(v, false)}`);
            }
          }
        } else if (Array.isArray(item) && item.length > 0) {
          lines.push(`${pad}-`);
          lines.push(..._dumpYamlLines(item, (indent || 0) + 2));
        } else {
          lines.push(`${pad}- ${_formatScalar(item, false)}`);
        }
      }
      return lines;
    }

    return [`${pad}${_formatScalar(value, false)}`];
  }

  function dumpYaml(data) {
    return _dumpYamlLines(data, 0).join("\n") + "\n";
  }

  // --- Pure JS UTF-8 & Base64 helpers (no atob/btoa) ---
  const _textEncoder = new TextEncoder();
  const _textDecoderFatal = new TextDecoder("utf-8", { fatal: true });
  const _textDecoderReplace = new TextDecoder("utf-8");

  const _B64_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  const _B64_LOOKUP = new Int16Array(128).fill(-1);
  for (let i = 0; i < _B64_ALPHABET.length; i++) {
    _B64_LOOKUP[_B64_ALPHABET.charCodeAt(i)] = i;
  }

  function utf8Encode(str) {
    return _textEncoder.encode(str);
  }

  function utf8DecodeFatal(bytes) {
    return _textDecoderFatal.decode(bytes);
  }

  function b64DecodeBytes(text) {
    const compact = String(text).trim().replace(/\s+/g, "").replace(/-/g, "+").replace(/_/g, "/");
    if (!compact) return new Uint8Array(0);
    const unpadded = compact.replace(/=+$/, "");
    const trailingEq = compact.length - unpadded.length;
    if (trailingEq > 2 || unpadded.length % 4 === 1 || !/^[A-Za-z0-9+/]*$/.test(unpadded)) {
      throw new Error("Invalid base64 string");
    }
    const padMod = unpadded.length % 4;
    const padded = padMod === 0 ? unpadded : unpadded + "=".repeat(4 - padMod);

    let padLen = 0;
    if (padded.endsWith("==")) padLen = 2;
    else if (padded.endsWith("=")) padLen = 1;

    const outLen = (padded.length / 4) * 3 - padLen;
    const out = new Uint8Array(outLen);
    let outIdx = 0;

    for (let i = 0; i < padded.length; i += 4) {
      const c0 = padded.charCodeAt(i);
      const c1 = padded.charCodeAt(i + 1);
      const c2 = padded.charCodeAt(i + 2);
      const c3 = padded.charCodeAt(i + 3);

      const v0 = c0 < 128 ? _B64_LOOKUP[c0] : -1;
      const v1 = c1 < 128 ? _B64_LOOKUP[c1] : -1;
      const v2 = c2 === 61 ? 0 : (c2 < 128 ? _B64_LOOKUP[c2] : -1);
      const v3 = c3 === 61 ? 0 : (c3 < 128 ? _B64_LOOKUP[c3] : -1);

      if (v0 < 0 || v1 < 0 || v2 < 0 || v3 < 0) {
        throw new Error("Invalid base64 string");
      }

      const triple = (v0 << 18) | (v1 << 12) | (v2 << 6) | v3;
      if (outIdx < outLen) out[outIdx++] = (triple >> 16) & 0xff;
      if (outIdx < outLen) out[outIdx++] = (triple >> 8) & 0xff;
      if (outIdx < outLen) out[outIdx++] = triple & 0xff;
    }
    return out;
  }

  function b64DecodeStr(text) {
    return utf8DecodeFatal(b64DecodeBytes(text));
  }

  function b64EncodeBytes(bytes) {
    let out = "";
    const len = bytes.length;
    for (let i = 0; i < len; i += 3) {
      const b0 = bytes[i];
      const hasB1 = i + 1 < len;
      const hasB2 = i + 2 < len;
      const b1 = hasB1 ? bytes[i + 1] : 0;
      const b2 = hasB2 ? bytes[i + 2] : 0;

      const triple = (b0 << 16) | (b1 << 8) | b2;
      out += _B64_ALPHABET[(triple >> 18) & 0x3f];
      out += _B64_ALPHABET[(triple >> 12) & 0x3f];
      out += hasB1 ? _B64_ALPHABET[(triple >> 6) & 0x3f] : "=";
      out += hasB2 ? _B64_ALPHABET[triple & 0x3f] : "=";
    }
    return out;
  }

  function b64EncodeStr(text) {
    return b64EncodeBytes(utf8Encode(text));
  }

  function tryDecodeBase64(text) {
    if (!String(text).trim()) return null;
    try {
      const decoded = b64DecodeStr(text);
      if (decoded.includes("://")) return decoded;
    } catch (_err) {
      return null;
    }
    return null;
  }

  // --- Custom URI & query helpers (no WHATWG URL) ---
  function safeUnquote(str) {
    if (!str || !str.includes("%")) return str || "";
    return str.replace(/(?:%[0-9A-Fa-f]{2})+/g, (match) => {
      const count = match.length / 3;
      const bytes = new Uint8Array(count);
      for (let i = 0; i < count; i++) {
        bytes[i] = parseInt(match.slice(i * 3 + 1, i * 3 + 3), 16);
      }
      return _textDecoderReplace.decode(bytes);
    });
  }

  function unquotePlus(str) {
    return safeUnquote(String(str || "").replace(/\+/g, " "));
  }

  function parseUri(uri) {
    const hashIdx = uri.indexOf("#");
    const fragment = hashIdx >= 0 ? uri.slice(hashIdx + 1) : "";
    const beforeFrag = hashIdx >= 0 ? uri.slice(0, hashIdx) : uri;

    const schemeIdx = beforeFrag.indexOf("://");
    const scheme = schemeIdx >= 0 ? beforeFrag.slice(0, schemeIdx) : "";
    const rest = schemeIdx >= 0 ? beforeFrag.slice(schemeIdx + 3) : beforeFrag;

    const qIdx = rest.indexOf("?");
    const query = qIdx >= 0 ? rest.slice(qIdx + 1) : "";
    const beforeQuery = qIdx >= 0 ? rest.slice(0, qIdx) : rest;

    const slashIdx = beforeQuery.indexOf("/");
    const netloc = slashIdx >= 0 ? beforeQuery.slice(0, slashIdx) : beforeQuery;
    const path = slashIdx >= 0 ? beforeQuery.slice(slashIdx) : "";

    return { scheme, netloc, path, query, fragment };
  }

  function parseQs(query) {
    const result = Object.create(null);
    if (!query) return result;
    const pairs = query.split("&");
    for (const pair of pairs) {
      if (!pair) continue;
      const eqIdx = pair.indexOf("=");
      const rawKey = eqIdx >= 0 ? pair.slice(0, eqIdx) : pair;
      const rawVal = eqIdx >= 0 ? pair.slice(eqIdx + 1) : "";
      const key = unquotePlus(rawKey);
      const val = unquotePlus(rawVal);
      if (!result[key]) result[key] = [];
      result[key].push(val);
    }
    return result;
  }

  function splitHostPort(hostport) {
    let host = "";
    let portPart = "";
    if (hostport.startsWith("[")) {
      const endIdx = hostport.indexOf("]");
      if (endIdx === -1) throw new Error("Invalid IPv6 host syntax");
      host = hostport.slice(1, endIdx);
      const rest = hostport.slice(endIdx + 1);
      if (rest.startsWith(":")) {
        portPart = rest.slice(1);
      } else if (rest === "") {
        portPart = "";
      } else {
        throw new Error("Invalid port syntax after IPv6 host");
      }
    } else if (hostport.includes(":")) {
      const lastColon = hostport.lastIndexOf(":");
      host = hostport.slice(0, lastColon);
      portPart = hostport.slice(lastColon + 1);
    } else {
      host = hostport;
      portPart = "";
    }

    if (!host) throw new Error("Missing server host");
    return [host, portPart];
  }

  function splitAuthority(netloc, unquoteUserinfo = true) {
    let userinfo = "";
    let hostport = netloc;
    if (netloc.includes("@")) {
      const lastAt = netloc.lastIndexOf("@");
      userinfo = netloc.slice(0, lastAt);
      hostport = netloc.slice(lastAt + 1);
    }
    const [host, portPart] = splitHostPort(hostport);
    return [unquoteUserinfo ? safeUnquote(userinfo) : userinfo, host, portPart];
  }

  function isTruthy(val) {
    if (val === null || val === undefined) return false;
    return new Set(["1", "true", "yes", "on"]).has(String(val).trim().toLowerCase());
  }

  function firstParam(params, ...keys) {
    const lowerMap = Object.create(null);
    for (const k of Object.keys(params)) {
      lowerMap[k.toLowerCase()] = params[k];
    }
    for (const key of keys) {
      const values = lowerMap[key.toLowerCase()];
      if (values && values.length > 0 && values[0] !== "") {
        return values[0];
      }
    }
    return "";
  }

  function parsePortInt(portPart, defaultPort) {
    if (!portPart) return defaultPort;
    if (!/^\d+$/.test(portPart)) {
      throw new Error(`Invalid port: ${portPart}`);
    }
    return Number(portPart);
  }

  function parsePortAndRange(portPart, defaultPort = 443) {
    if (!portPart) return [defaultPort, ""];
    if (/^\d+$/.test(portPart)) return [Number(portPart), ""];
    const match = /\d+/.exec(portPart);
    if (!match) throw new Error(`Invalid port: ${portPart}`);
    return [Number(match[0]), portPart];
  }

  function formatBandwidth(value) {
    const stripped = String(value).trim();
    if (/^\d+$/.test(stripped)) return `${stripped} Mbps`;
    return stripped;
  }

  function parseAlpn(alpnRaw) {
    return String(alpnRaw)
      .split(",")
      .map((item) => item.trim())
      .filter(Boolean);
  }

  // --- Protocol parsers ---

  function parseHy2(uri) {
    const parsed = parseUri(uri);
    const scheme = parsed.scheme.toLowerCase();
    if (scheme !== "hy2" && scheme !== "hysteria2") {
      throw new Error(`Unsupported scheme: ${parsed.scheme}`);
    }

    const [password, host, portPart] = splitAuthority(parsed.netloc);
    const [port, authorityPorts] = parsePortAndRange(portPart, 443);
    const params = parseQs(parsed.query);
    const name = parsed.fragment ? safeUnquote(parsed.fragment).trim() : "";

    const node = {
      name: name || `HY2-${host}:${port}`,
      type: "hysteria2",
      server: host,
      port,
      password,
      udp: true,
    };

    const mport = firstParam(params, "mport");
    const ports = mport || authorityPorts;
    if (ports) node.ports = ports;

    const sni = firstParam(params, "sni");
    if (sni) node.sni = sni;

    const obfs = firstParam(params, "obfs");
    if (obfs && obfs.toLowerCase() !== "none") {
      node.obfs = obfs;
      const obfsPassword = firstParam(params, "obfs-password");
      if (obfsPassword) node["obfs-password"] = obfsPassword;
    }

    const fingerprint = firstParam(params, "pinSHA256", "pinsha256");
    if (fingerprint) node.fingerprint = fingerprint;

    const up = firstParam(params, "upmbps", "up");
    if (up) node.up = formatBandwidth(up);

    const down = firstParam(params, "downmbps", "down");
    if (down) node.down = formatBandwidth(down);

    const alpn = firstParam(params, "alpn");
    if (alpn) {
      const alpnList = parseAlpn(alpn);
      if (alpnList.length) node.alpn = alpnList;
    }

    node["skip-cert-verify"] = isTruthy(firstParam(params, "insecure", "allowInsecure"));

    if (isTruthy(firstParam(params, "fastopen", "tfo"))) {
      node.tfo = true;
    }

    return node;
  }

  function parseHysteria(uri) {
    const parsed = parseUri(uri);
    const scheme = parsed.scheme.toLowerCase();
    if (scheme !== "hysteria" && scheme !== "hy") {
      throw new Error(`Unsupported scheme: ${parsed.scheme}`);
    }

    const [userinfo, host, portPart] = splitAuthority(parsed.netloc);
    const [port, authorityPorts] = parsePortAndRange(portPart, 443);
    const params = parseQs(parsed.query);
    const name = parsed.fragment ? safeUnquote(parsed.fragment).trim() : "";

    const authStr = firstParam(params, "auth") || userinfo;
    const protocol = firstParam(params, "protocol") || "udp";

    const node = {
      name: name || `Hysteria-${host}:${port}`,
      type: "hysteria",
      server: host,
      port,
      protocol,
    };
    if (authStr) node["auth-str"] = authStr;

    const mport = firstParam(params, "mport");
    const ports = mport || authorityPorts;
    if (ports) node.ports = ports;

    const up = firstParam(params, "upmbps", "up");
    if (up) node.up = formatBandwidth(up);

    const down = firstParam(params, "downmbps", "down");
    if (down) node.down = formatBandwidth(down);

    const obfs = firstParam(params, "obfsParam", "obfs-param", "obfs");
    if (obfs && !new Set(["none", "xplus"]).has(obfs.toLowerCase())) {
      node.obfs = obfs;
    }

    const sni = firstParam(params, "peer", "sni");
    if (sni) node.sni = sni;

    const alpn = firstParam(params, "alpn");
    if (alpn) {
      const alpnList = parseAlpn(alpn);
      if (alpnList.length) node.alpn = alpnList;
    }

    node["skip-cert-verify"] = isTruthy(firstParam(params, "insecure", "allowInsecure"));

    if (isTruthy(firstParam(params, "fastopen", "tfo"))) {
      node["fast-open"] = true;
    }

    return node;
  }

  function _buildXhttpOpts(params, wsHost, wsPath) {
    const xhttpOpts = { path: wsPath };
    if (wsHost) xhttpOpts.host = wsHost;

    const mode = firstParam(params, "mode");
    if (mode) xhttpOpts.mode = mode;

    const extraRaw = firstParam(params, "extra");
    if (extraRaw) {
      let extra;
      try {
        extra = JSON.parse(extraRaw);
      } catch (err) {
        throw new Error(`Invalid xhttp extra JSON: ${err.message}`);
      }
      if (_isPlainObject(extra)) {
        if (_isPlainObject(extra.headers) && Object.keys(extra.headers).length > 0) {
          const headers = {};
          for (const k of Object.keys(extra.headers)) {
            headers[String(k)] = String(extra.headers[k]);
          }
          xhttpOpts.headers = headers;
        }
        const keyMap = [
          ["noGRPCHeader", "no-grpc-header"],
          ["no-grpc-header", "no-grpc-header"],
          ["xPaddingBytes", "x-padding-bytes"],
          ["x-padding-bytes", "x-padding-bytes"],
          ["scMaxEachPostBytes", "sc-max-each-post-bytes"],
          ["sc-max-each-post-bytes", "sc-max-each-post-bytes"],
          ["scMaxBufferedPosts", "sc-max-buffered-posts"],
          ["sc-max-buffered-posts", "sc-max-buffered-posts"],
          ["scStreamUpServerSecs", "sc-stream-up-server-secs"],
          ["sc-stream-up-server-secs", "sc-stream-up-server-secs"],
          ["uplinkHTTPMethod", "uplink-http-method"],
          ["uplink-http-method", "uplink-http-method"],
        ];
        for (const [srcKey, dstKey] of keyMap) {
          if (Object.prototype.hasOwnProperty.call(extra, srcKey) && extra[srcKey] !== null && extra[srcKey] !== undefined && extra[srcKey] !== "") {
            xhttpOpts[dstKey] = extra[srcKey];
          }
        }

        const xmux = extra.xmux;
        if (_isPlainObject(xmux) && Object.keys(xmux).length > 0) {
          const reuseMap = {
            maxConcurrency: "max-concurrency",
            maxConnections: "max-connections",
            cMaxReuseTimes: "c-max-reuse-times",
            hMaxRequestTimes: "h-max-request-times",
            hMaxReusableSecs: "h-max-reusable-secs",
            hKeepAlivePeriod: "h-keep-alive-period",
          };
          const reuseSettings = {};
          for (const srcK of Object.keys(reuseMap)) {
            const dstK = reuseMap[srcK];
            if (Object.prototype.hasOwnProperty.call(xmux, srcK) && xmux[srcK] !== null && xmux[srcK] !== undefined && xmux[srcK] !== "") {
              reuseSettings[dstK] = xmux[srcK];
            } else if (Object.prototype.hasOwnProperty.call(xmux, dstK) && xmux[dstK] !== null && xmux[dstK] !== undefined && xmux[dstK] !== "") {
              reuseSettings[dstK] = xmux[dstK];
            }
          }
          if (Object.keys(reuseSettings).length > 0) {
            xhttpOpts["reuse-settings"] = reuseSettings;
          }
        }
      }
    }

    return xhttpOpts;
  }

  function parseVless(uri) {
    const parsed = parseUri(uri);
    if (parsed.scheme.toLowerCase() !== "vless") {
      throw new Error(`Unsupported scheme: ${parsed.scheme}`);
    }

    const [uuid, host, portPart] = splitAuthority(parsed.netloc);
    if (!uuid) throw new Error("Missing VLESS UUID");
    const port = parsePortInt(portPart, 443);
    const params = parseQs(parsed.query);
    const name = parsed.fragment ? safeUnquote(parsed.fragment).trim() : "";

    const security = firstParam(params, "security").toLowerCase();
    const rawType = (firstParam(params, "type") || "tcp").toLowerCase();

    const node = {
      name: name || `VLESS-${host}:${port}`,
      type: "vless",
      server: host,
      port,
      uuid,
      udp: true,
    };

    if (rawType === "httpupgrade") {
      node.network = "ws";
    } else if (rawType === "http") {
      node.network = "h2";
    } else if (rawType === "xhttp" || rawType === "splithttp") {
      node.network = "xhttp";
    } else {
      node.network = rawType;
    }

    if (security === "tls" || security === "reality") {
      node.tls = true;
    }

    const sni = firstParam(params, "sni");
    if (sni) node.servername = sni;

    const fp = firstParam(params, "fp");
    if (fp) {
      node["client-fingerprint"] = fp;
    } else if (security === "reality") {
      node["client-fingerprint"] = "chrome";
    }

    const flow = firstParam(params, "flow");
    if (flow) node.flow = flow;

    const packetEncoding = firstParam(params, "packetEncoding", "packet-encoding");
    node["packet-encoding"] = packetEncoding || "xudp";

    const encryption = firstParam(params, "encryption");
    if (encryption && encryption.toLowerCase() !== "none") {
      node.encryption = encryption;
    }

    const alpn = firstParam(params, "alpn");
    if (alpn) {
      const alpnList = parseAlpn(alpn);
      if (alpnList.length) node.alpn = alpnList;
    }

    if (isTruthy(firstParam(params, "allowInsecure", "insecure"))) {
      node["skip-cert-verify"] = true;
    }

    if (security === "reality") {
      const pbk = firstParam(params, "pbk");
      const sid = firstParam(params, "sid");
      if (!pbk) throw new Error("VLESS Reality node is missing pbk (public-key)");
      const realityOpts = { "public-key": pbk };
      if (sid) realityOpts["short-id"] = sid;
      node["reality-opts"] = realityOpts;
    }

    const wsHost = firstParam(params, "host");
    const wsPath = firstParam(params, "path") || "/";
    if (rawType === "ws" || rawType === "httpupgrade") {
      const wsOpts = { path: wsPath };
      if (wsHost) wsOpts.headers = { Host: wsHost };
      if (rawType === "httpupgrade") wsOpts["v2ray-http-upgrade"] = true;
      node["ws-opts"] = wsOpts;
    } else if (rawType === "grpc") {
      const serviceName = firstParam(params, "serviceName", "servicename");
      if (serviceName) node["grpc-opts"] = { "grpc-service-name": serviceName };
    } else if (rawType === "h2" || rawType === "http") {
      const h2Opts = { path: wsPath };
      if (wsHost) {
        h2Opts.host = wsHost.split(",").map((h) => h.trim()).filter(Boolean);
      }
      node["h2-opts"] = h2Opts;
    } else if (rawType === "xhttp" || rawType === "splithttp") {
      node["xhttp-opts"] = _buildXhttpOpts(params, wsHost, wsPath);
    }

    return node;
  }

  function parseVmess(uri) {
    if (!uri.toLowerCase().startsWith("vmess://")) {
      throw new Error("Unsupported scheme for vmess");
    }

    let payload = uri.slice(8);
    let fragment = "";
    if (payload.includes("#")) {
      const idx = payload.indexOf("#");
      fragment = safeUnquote(payload.slice(idx + 1)).trim();
      payload = payload.slice(0, idx);
    }

    let data = null;
    try {
      const decoded = b64DecodeStr(payload);
      data = JSON.parse(decoded);
    } catch (_err) {
      data = null;
    }

    if (_isPlainObject(data)) {
      const host = String(data.add || "").trim();
      const portRaw = data.port !== undefined && data.port !== null ? data.port : 443;
      const uuid = String(data.id || "").trim();
      if (!host || !uuid) throw new Error("VMess JSON missing add or id");
      const port = parsePortInt(String(portRaw).trim(), 443);
      const name = String(data.ps || fragment || `VMess-${host}:${port}`).trim();
      const aidRaw = String(data.aid !== undefined && data.aid !== null ? data.aid : "").trim();
      const alterId = /^\d+$/.test(aidRaw) ? Number(aidRaw) : 0;
      const cipher = String(data.scy || "auto").trim();
      const net = String(data.net || "tcp").trim().toLowerCase();
      const headerType = String(data.type || "").trim().toLowerCase();
      const tlsVal = String(data.tls || "").trim().toLowerCase();
      const sni = String(data.sni || "").trim();
      const wsHost = String(data.host || "").trim();
      const wsPath = String(data.path || "/").trim() || "/";
      const fp = String(data.fp || "").trim();
      const alpn = String(data.alpn || "").trim();
      const insecure = isTruthy(String(data.allowInsecure || data.insecure || ""));

      const node = {
        name,
        type: "vmess",
        server: host,
        port,
        uuid,
        alterId,
        cipher,
        udp: true,
      };
      if (tlsVal === "tls" || tlsVal === "1" || tlsVal === "true") {
        node.tls = true;
        if (sni || wsHost) node.servername = sni || wsHost;
      }
      if (fp) node["client-fingerprint"] = fp;
      if (alpn) {
        const alpnList = parseAlpn(alpn);
        if (alpnList.length) node.alpn = alpnList;
      }
      if (insecure) node["skip-cert-verify"] = true;

      if (net === "httpupgrade") {
        node.network = "ws";
        const wsOpts = { path: wsPath, "v2ray-http-upgrade": true };
        if (wsHost) wsOpts.headers = { Host: wsHost };
        node["ws-opts"] = wsOpts;
      } else if (net === "ws") {
        node.network = "ws";
        const wsOpts = { path: wsPath };
        if (wsHost) wsOpts.headers = { Host: wsHost };
        node["ws-opts"] = wsOpts;
      } else if (net === "grpc") {
        node.network = "grpc";
        if (data.path) node["grpc-opts"] = { "grpc-service-name": String(data.path) };
      } else if (net === "h2" || net === "http") {
        node.network = "h2";
        const h2Opts = { path: wsPath };
        if (wsHost) h2Opts.host = wsHost.split(",").map((h) => h.trim()).filter(Boolean);
        node["h2-opts"] = h2Opts;
      } else if (net === "tcp" && headerType === "http") {
        node.network = "http";
        const httpOpts = { path: [wsPath] };
        if (wsHost) httpOpts.headers = { Host: wsHost.split(",").map((h) => h.trim()).filter(Boolean) };
        node["http-opts"] = httpOpts;
      } else {
        node.network = net || "tcp";
      }

      return node;
    }

    // Fallback: URI-style vmess://uuid@host:port?params#name
    const parsed = parseUri(uri);
    const [uuid, host, portPart] = splitAuthority(parsed.netloc);
    if (!uuid) throw new Error("Invalid VMess URI");
    const port = parsePortInt(portPart, 443);
    const params = parseQs(parsed.query);
    const name = parsed.fragment ? safeUnquote(parsed.fragment).trim() : "";
    const net = (firstParam(params, "type", "net") || "tcp").toLowerCase();

    const aidRaw = firstParam(params, "alterId", "aid");
    const alterId = /^\d+$/.test(aidRaw) ? Number(aidRaw) : 0;
    const node = {
      name: name || `VMess-${host}:${port}`,
      type: "vmess",
      server: host,
      port,
      uuid,
      alterId,
      cipher: firstParam(params, "encryption", "cipher") || "auto",
      udp: true,
      network: net === "httpupgrade" ? "ws" : net,
    };
    if (firstParam(params, "security").toLowerCase() === "tls") node.tls = true;
    const sni = firstParam(params, "sni");
    if (sni) node.servername = sni;
    if (isTruthy(firstParam(params, "allowInsecure", "insecure"))) {
      node["skip-cert-verify"] = true;
    }
    return node;
  }

  function parseTrojan(uri) {
    const parsed = parseUri(uri);
    if (parsed.scheme.toLowerCase() !== "trojan") {
      throw new Error(`Unsupported scheme: ${parsed.scheme}`);
    }

    const [password, host, portPart] = splitAuthority(parsed.netloc);
    if (!password) throw new Error("Missing Trojan password");
    const port = parsePortInt(portPart, 443);
    const params = parseQs(parsed.query);
    const name = parsed.fragment ? safeUnquote(parsed.fragment).trim() : "";

    const node = {
      name: name || `Trojan-${host}:${port}`,
      type: "trojan",
      server: host,
      port,
      password,
      udp: true,
    };

    const sni = firstParam(params, "sni", "peer");
    if (sni) node.sni = sni;

    const fp = firstParam(params, "fp");
    if (fp) node["client-fingerprint"] = fp;

    const alpn = firstParam(params, "alpn");
    if (alpn) {
      const alpnList = parseAlpn(alpn);
      if (alpnList.length) node.alpn = alpnList;
    }

    node["skip-cert-verify"] = isTruthy(firstParam(params, "allowInsecure", "insecure"));

    const rawType = (firstParam(params, "type") || "tcp").toLowerCase();
    const wsHost = firstParam(params, "host");
    const wsPath = firstParam(params, "path") || "/";
    if (rawType === "ws" || rawType === "httpupgrade") {
      node.network = "ws";
      const wsOpts = { path: wsPath };
      if (wsHost) wsOpts.headers = { Host: wsHost };
      if (rawType === "httpupgrade") wsOpts["v2ray-http-upgrade"] = true;
      node["ws-opts"] = wsOpts;
    } else if (rawType === "grpc") {
      node.network = "grpc";
      const serviceName = firstParam(params, "serviceName", "servicename");
      if (serviceName) node["grpc-opts"] = { "grpc-service-name": serviceName };
    }

    return node;
  }

  function _parseSsPlugin(pluginRaw) {
    if (!pluginRaw) return null;
    const parts = pluginRaw.split(";");
    const pluginName = parts[0].trim();
    const optsRaw = Object.create(null);
    for (let i = 1; i < parts.length; i++) {
      const item = parts[i];
      if (item.includes("=")) {
        const eqIdx = item.indexOf("=");
        optsRaw[item.slice(0, eqIdx).trim()] = item.slice(eqIdx + 1).trim();
      } else if (item.trim()) {
        optsRaw[item.trim()] = "true";
      }
    }

    if (pluginName === "obfs-local" || pluginName === "simple-obfs" || pluginName === "obfs") {
      const pluginOpts = {};
      if ("obfs" in optsRaw) pluginOpts.mode = optsRaw.obfs;
      else if ("mode" in optsRaw) pluginOpts.mode = optsRaw.mode;
      if ("obfs-host" in optsRaw) pluginOpts.host = optsRaw["obfs-host"];
      else if ("host" in optsRaw) pluginOpts.host = optsRaw.host;
      return ["obfs", pluginOpts];
    }

    if (pluginName === "v2ray-plugin") {
      const pluginOpts = {
        mode: optsRaw.mode || "websocket",
        tls: "tls" in optsRaw && optsRaw.tls.toLowerCase() !== "0" && optsRaw.tls.toLowerCase() !== "false",
      };
      if ("host" in optsRaw) pluginOpts.host = optsRaw.host;
      if ("path" in optsRaw) pluginOpts.path = optsRaw.path;
      return ["v2ray-plugin", pluginOpts];
    }

    if (pluginName === "shadow-tls") {
      const pluginOpts = {};
      if ("host" in optsRaw) pluginOpts.host = optsRaw.host;
      if ("passwd" in optsRaw) pluginOpts.password = optsRaw.passwd;
      else if ("password" in optsRaw) pluginOpts.password = optsRaw.password;
      if ("version" in optsRaw && /^\d+$/.test(optsRaw.version)) {
        pluginOpts.version = Number(optsRaw.version);
      }
      return ["shadow-tls", pluginOpts];
    }

    return [pluginName, optsRaw];
  }

  function parseSs(uri) {
    const parsed = parseUri(uri);
    if (parsed.scheme.toLowerCase() !== "ss") {
      throw new Error(`Unsupported scheme: ${parsed.scheme}`);
    }

    const params = parseQs(parsed.query);
    const name = parsed.fragment ? safeUnquote(parsed.fragment).trim() : "";

    let cipher = "";
    let password = "";
    let host = "";
    let portPart = "";

    if (parsed.netloc.includes("@")) {
      let userinfo;
      [userinfo, host, portPart] = splitAuthority(parsed.netloc, false);
      const unquotedUser = safeUnquote(userinfo);
      if (userinfo.includes(":")) {
        const idx = unquotedUser.indexOf(":");
        cipher = unquotedUser.slice(0, idx);
        password = unquotedUser.slice(idx + 1);
      } else {
        const decodedUser = b64DecodeStr(unquotedUser);
        if (!decodedUser.includes(":")) throw new Error("Invalid Shadowsocks userinfo");
        const idx = decodedUser.indexOf(":");
        cipher = decodedUser.slice(0, idx);
        password = decodedUser.slice(idx + 1);
      }
    } else {
      const decoded = b64DecodeStr(parsed.netloc);
      if (!decoded.includes("@")) throw new Error("Invalid legacy Shadowsocks URI");
      const lastAt = decoded.lastIndexOf("@");
      const creds = decoded.slice(0, lastAt);
      const hostport = decoded.slice(lastAt + 1);
      if (!creds.includes(":")) throw new Error("Invalid legacy Shadowsocks credentials");
      const idx = creds.indexOf(":");
      cipher = creds.slice(0, idx);
      password = creds.slice(idx + 1);
      [host, portPart] = splitHostPort(hostport);
    }

    const port = parsePortInt(portPart, 8388);
    const node = {
      name: name || `SS-${host}:${port}`,
      type: "ss",
      server: host,
      port,
      cipher,
      password,
      udp: true,
    };

    const pluginRaw = firstParam(params, "plugin");
    if (pluginRaw) {
      const pluginParsed = _parseSsPlugin(pluginRaw);
      if (pluginParsed) {
        node.plugin = pluginParsed[0];
        if (Object.keys(pluginParsed[1]).length > 0) {
          node["plugin-opts"] = pluginParsed[1];
        }
      }
    }

    return node;
  }

  function parseSsr(uri) {
    if (!uri.toLowerCase().startsWith("ssr://")) {
      throw new Error("Unsupported scheme for ssr");
    }

    const decoded = b64DecodeStr(uri.slice(6));
    let mainPart = decoded;
    let queryPart = "";
    if (decoded.includes("/?")) {
      const idx = decoded.indexOf("/?");
      mainPart = decoded.slice(0, idx);
      queryPart = decoded.slice(idx + 2);
    }

    const parts = mainPart.split(":");
    if (parts.length < 6) throw new Error("Invalid SSR payload");

    const b64Pass = parts[parts.length - 1];
    const obfs = parts[parts.length - 2];
    const cipher = parts[parts.length - 3];
    const protocol = parts[parts.length - 4];
    const port = parsePortInt(parts[parts.length - 5], 0);
    const host = parts.slice(0, parts.length - 5).join(":").replace(/^\[+|\]+$/g, "");
    const password = b64Pass ? b64DecodeStr(b64Pass) : "";

    const params = parseQs(queryPart);
    const remarksB64 = firstParam(params, "remarks");
    const name = remarksB64 ? b64DecodeStr(remarksB64).trim() : "";

    const node = {
      name: name || `SSR-${host}:${port}`,
      type: "ssr",
      server: host,
      port,
      cipher,
      password,
      obfs,
      protocol,
      udp: true,
    };

    const obfsparam = firstParam(params, "obfsparam");
    if (obfsparam) node["obfs-param"] = b64DecodeStr(obfsparam);

    const protoparam = firstParam(params, "protoparam");
    if (protoparam) node["protocol-param"] = b64DecodeStr(protoparam);

    return node;
  }

  function parseTuic(uri) {
    const parsed = parseUri(uri);
    if (parsed.scheme.toLowerCase() !== "tuic") {
      throw new Error(`Unsupported scheme: ${parsed.scheme}`);
    }

    const [userinfo, host, portPart] = splitAuthority(parsed.netloc);
    const port = parsePortInt(portPart, 443);
    const params = parseQs(parsed.query);
    const name = parsed.fragment ? safeUnquote(parsed.fragment).trim() : "";

    const node = {
      name: name || `TUIC-${host}:${port}`,
      type: "tuic",
      server: host,
      port,
    };

    if (userinfo.includes(":")) {
      const idx = userinfo.indexOf(":");
      node.uuid = userinfo.slice(0, idx);
      node.password = userinfo.slice(idx + 1);
    } else if (userinfo) {
      node.token = userinfo;
    } else {
      throw new Error("Missing TUIC uuid/password or token");
    }

    node["congestion-controller"] = firstParam(params, "congestion_control", "congestion-controller") || "bbr";

    const udpMode = firstParam(params, "udp_relay_mode", "udp-relay-mode");
    if (udpMode) node["udp-relay-mode"] = udpMode;

    const alpn = firstParam(params, "alpn");
    if (alpn) {
      const alpnList = parseAlpn(alpn);
      if (alpnList.length) node.alpn = alpnList;
    }

    const sni = firstParam(params, "sni");
    if (sni) node.sni = sni;

    if (isTruthy(firstParam(params, "disable_sni", "disable-sni"))) node["disable-sni"] = true;
    if (isTruthy(firstParam(params, "reduce_rtt", "reduce-rtt"))) node["reduce-rtt"] = true;
    node["skip-cert-verify"] = isTruthy(firstParam(params, "allow_insecure", "allowInsecure", "insecure"));

    return node;
  }

  function parseAnytls(uri) {
    const parsed = parseUri(uri);
    if (parsed.scheme.toLowerCase() !== "anytls") {
      throw new Error(`Unsupported scheme: ${parsed.scheme}`);
    }

    const [password, host, portPart] = splitAuthority(parsed.netloc);
    if (!password) throw new Error("Missing AnyTLS password");
    const port = parsePortInt(portPart, 443);
    const params = parseQs(parsed.query);
    const name = parsed.fragment ? safeUnquote(parsed.fragment).trim() : "";

    const node = {
      name: name || `AnyTLS-${host}:${port}`,
      type: "anytls",
      server: host,
      port,
      password,
      udp: true,
    };

    const sni = firstParam(params, "sni");
    if (sni) node.sni = sni;

    const fp = firstParam(params, "fp");
    if (fp) node["client-fingerprint"] = fp;

    const alpn = firstParam(params, "alpn");
    if (alpn) {
      const alpnList = parseAlpn(alpn);
      if (alpnList.length) node.alpn = alpnList;
    }

    node["skip-cert-verify"] = isTruthy(firstParam(params, "insecure", "allowInsecure"));

    for (const key of ["idle-session-check-interval", "idle-session-timeout", "min-idle-session"]) {
      const val = firstParam(params, key);
      if (/^\d+$/.test(val)) node[key] = Number(val);
    }

    return node;
  }

  function parseWireguard(uri) {
    const parsed = parseUri(uri);
    const scheme = parsed.scheme.toLowerCase();
    if (scheme !== "wireguard" && scheme !== "wg") {
      throw new Error(`Unsupported scheme: ${parsed.scheme}`);
    }

    const [privateKey, host, portPart] = splitAuthority(parsed.netloc);
    if (!privateKey) throw new Error("Missing WireGuard private key");
    const port = parsePortInt(portPart, 51820);
    const params = parseQs(parsed.query);
    const name = parsed.fragment ? safeUnquote(parsed.fragment).trim() : "";

    const publicKey = firstParam(params, "publickey", "public-key");
    if (!publicKey) throw new Error("Missing WireGuard publickey");

    const node = {
      name: name || `WG-${host}:${port}`,
      type: "wireguard",
      server: host,
      port,
      "private-key": privateKey,
      "public-key": publicKey,
      udp: true,
    };

    const addressRaw = firstParam(params, "address", "ip");
    if (addressRaw) {
      for (const addr of addressRaw.split(",")) {
        const ipOnly = addr.trim().split("/", 1)[0];
        if (!ipOnly) continue;
        if (ipOnly.includes(":") && !("ipv6" in node)) node.ipv6 = ipOnly;
        else if (!ipOnly.includes(":") && !("ip" in node)) node.ip = ipOnly;
      }
    }

    const psk = firstParam(params, "presharedkey", "pre-shared-key", "psk");
    if (psk) node["pre-shared-key"] = psk;

    const mtu = firstParam(params, "mtu");
    if (/^\d+$/.test(mtu)) node.mtu = Number(mtu);

    const reservedRaw = firstParam(params, "reserved");
    if (reservedRaw) {
      if (reservedRaw.includes(",")) {
        const reservedVals = reservedRaw
          .split(",")
          .map((x) => x.trim())
          .filter((x) => /^\d+$/.test(x))
          .map((x) => Number(x));
        if (reservedVals.length) node.reserved = reservedVals;
      } else {
        try {
          const rawBytes = b64DecodeBytes(reservedRaw);
          if (rawBytes.length) node.reserved = Array.from(rawBytes);
        } catch (_err) {
          // ignore invalid reserved base64
        }
      }
    }

    return node;
  }

  function parseSocks(uri) {
    const parsed = parseUri(uri);
    const scheme = parsed.scheme.toLowerCase();
    if (scheme !== "socks" && scheme !== "socks5" && scheme !== "socks5h") {
      throw new Error(`Unsupported scheme: ${parsed.scheme}`);
    }

    const [userinfo, host, portPart] = splitAuthority(parsed.netloc, false);
    const port = parsePortInt(portPart, 1080);
    const params = parseQs(parsed.query);
    const name = parsed.fragment ? safeUnquote(parsed.fragment).trim() : "";

    const node = {
      name: name || `SOCKS5-${host}:${port}`,
      type: "socks5",
      server: host,
      port,
      udp: true,
    };

    if (userinfo) {
      let decodedUser = safeUnquote(userinfo);
      if (!decodedUser.includes(":")) {
        try {
          const candidate = b64DecodeStr(decodedUser);
          if (candidate.includes(":")) decodedUser = candidate;
        } catch (_err) {
          // keep decodedUser as-is
        }
      }
      if (decodedUser.includes(":")) {
        const idx = decodedUser.indexOf(":");
        const username = decodedUser.slice(0, idx);
        const password = decodedUser.slice(idx + 1);
        if (username) node.username = username;
        if (password) node.password = password;
      } else {
        node.username = decodedUser;
      }
    }

    if (isTruthy(firstParam(params, "tls"))) node.tls = true;
    if (isTruthy(firstParam(params, "allowInsecure", "insecure"))) {
      node["skip-cert-verify"] = true;
    }

    return node;
  }

  function parseHttp(uri) {
    const parsed = parseUri(uri);
    const scheme = parsed.scheme.toLowerCase();
    if (scheme !== "http" && scheme !== "https") {
      throw new Error(`Unsupported scheme: ${parsed.scheme}`);
    }

    const [userinfo, host, portPart] = splitAuthority(parsed.netloc);
    const defaultPort = scheme === "https" ? 443 : 80;
    const port = parsePortInt(portPart, defaultPort);
    const params = parseQs(parsed.query);
    const name = parsed.fragment ? safeUnquote(parsed.fragment).trim() : "";

    const node = {
      name: name || `${scheme.toUpperCase()}-${host}:${port}`,
      type: "http",
      server: host,
      port,
    };

    if (userinfo) {
      if (userinfo.includes(":")) {
        const idx = userinfo.indexOf(":");
        const username = userinfo.slice(0, idx);
        const password = userinfo.slice(idx + 1);
        if (username) node.username = username;
        if (password) node.password = password;
      } else {
        node.username = userinfo;
      }
    }

    if (scheme === "https") {
      node.tls = true;
      const sni = firstParam(params, "sni");
      if (sni) node.sni = sni;
      if (isTruthy(firstParam(params, "allowInsecure", "insecure"))) {
        node["skip-cert-verify"] = true;
      }
    }

    return node;
  }

  function parseSsh(uri) {
    const parsed = parseUri(uri);
    if (parsed.scheme.toLowerCase() !== "ssh") {
      throw new Error(`Unsupported scheme: ${parsed.scheme}`);
    }

    const [userinfo, host, portPart] = splitAuthority(parsed.netloc);
    const port = parsePortInt(portPart, 22);
    const name = parsed.fragment ? safeUnquote(parsed.fragment).trim() : "";

    const node = {
      name: name || `SSH-${host}:${port}`,
      type: "ssh",
      server: host,
      port,
    };
    if (userinfo) {
      if (userinfo.includes(":")) {
        const idx = userinfo.indexOf(":");
        node.username = userinfo.slice(0, idx);
        const password = userinfo.slice(idx + 1);
        if (password) node.password = password;
      } else {
        node.username = userinfo;
      }
    }
    return node;
  }

  function parseMieru(uri) {
    const parsed = parseUri(uri);
    if (parsed.scheme.toLowerCase() !== "mieru") {
      throw new Error(`Unsupported scheme: ${parsed.scheme}`);
    }

    const [userinfo, host, portPart] = splitAuthority(parsed.netloc);
    const port = parsePortInt(portPart, 443);
    const params = parseQs(parsed.query);
    const name = parsed.fragment ? safeUnquote(parsed.fragment).trim() : "";

    if (!userinfo.includes(":")) throw new Error("Mieru URI requires username:password");
    const idx = userinfo.indexOf(":");
    const username = userinfo.slice(0, idx);
    const password = userinfo.slice(idx + 1);

    const node = {
      name: name || `Mieru-${host}:${port}`,
      type: "mieru",
      server: host,
      port,
      username,
      password,
      transport: (firstParam(params, "transport") || "TCP").toUpperCase(),
      udp: true,
    };
    const mux = firstParam(params, "multiplexing");
    if (mux) node.multiplexing = mux;
    return node;
  }

  function parseSnell(uri) {
    const parsed = parseUri(uri);
    if (parsed.scheme.toLowerCase() !== "snell") {
      throw new Error(`Unsupported scheme: ${parsed.scheme}`);
    }

    const [psk, host, portPart] = splitAuthority(parsed.netloc);
    if (!psk) throw new Error("Missing Snell psk");
    const port = parsePortInt(portPart, 443);
    const params = parseQs(parsed.query);
    const name = parsed.fragment ? safeUnquote(parsed.fragment).trim() : "";

    const versionStr = firstParam(params, "version");
    const version = /^\d+$/.test(versionStr) ? Number(versionStr) : 4;

    const node = {
      name: name || `Snell-${host}:${port}`,
      type: "snell",
      server: host,
      port,
      psk,
      version,
    };
    const obfs = firstParam(params, "obfs");
    if (obfs && obfs.toLowerCase() !== "off") {
      const obfsOpts = { mode: obfs };
      const obfsHost = firstParam(params, "obfs-host", "host");
      if (obfsHost) obfsOpts.host = obfsHost;
      node["obfs-opts"] = obfsOpts;
    }
    return node;
  }

  const _SCHEME_PARSERS = {
    hy2: parseHy2,
    hysteria2: parseHy2,
    hysteria: parseHysteria,
    hy: parseHysteria,
    vless: parseVless,
    vmess: parseVmess,
    trojan: parseTrojan,
    ss: parseSs,
    ssr: parseSsr,
    tuic: parseTuic,
    anytls: parseAnytls,
    wireguard: parseWireguard,
    wg: parseWireguard,
    socks: parseSocks,
    socks5: parseSocks,
    socks5h: parseSocks,
    http: parseHttp,
    https: parseHttp,
    ssh: parseSsh,
    mieru: parseMieru,
    snell: parseSnell,
  };

  function parseLinks(rawText) {
    let text = String(rawText || "").trim();
    if (!text) {
      return { nodes: [], raw_uris: [], errors: ["输入内容为空"] };
    }

    if (!text.includes("://")) {
      const decoded = tryDecodeBase64(text);
      if (decoded !== null) text = decoded.trim();
    }

    const nodes = [];
    const rawUris = [];
    const errors = [];
    const usedNames = Object.create(null);

    const lines = text.split(/\r?\n/);
    for (let i = 0; i < lines.length; i++) {
      const idx = i + 1;
      const uri = lines[i].trim();
      if (!uri || uri.startsWith("#")) continue;
      if (!uri.includes("://")) {
        errors.push(`第 ${idx} 行: 无效的节点链接格式`);
        continue;
      }

      const scheme = uri.split("://", 1)[0].toLowerCase();
      const parser = _SCHEME_PARSERS[scheme];
      if (!parser) {
        errors.push(`第 ${idx} 行: 不支持的协议 (${scheme})`);
        continue;
      }

      let node;
      try {
        node = parser(uri);
      } catch (err) {
        errors.push(`第 ${idx} 行解析失败: ${err.message}`);
        continue;
      }

      const baseName = node.name;
      const count = (usedNames[baseName] || 0) + 1;
      usedNames[baseName] = count;
      if (count > 1) {
        node.name = `${baseName} ${count}`;
      }

      nodes.push(node);
      rawUris.push(uri);
    }

    return { nodes, raw_uris: rawUris, errors };
  }

  function summarizeNode(node) {
    const proto = node.type;
    let detail;
    if (proto === "hysteria2") {
      detail = "Hysteria2";
      if (node.obfs) detail += ` (${node.obfs})`;
    } else if (proto === "hysteria") {
      detail = `Hysteria (${node.protocol || "udp"})`;
    } else if (proto === "vless") {
      const net = node.network || "tcp";
      if ("reality-opts" in node) detail = `VLESS Reality (${net})`;
      else if (node.tls) detail = `VLESS TLS (${net})`;
      else detail = `VLESS (${net})`;
    } else if (proto === "vmess") {
      detail = `VMess (${node.network || "tcp"})`;
    } else if (proto === "trojan") {
      const net = node.network;
      detail = net ? `Trojan (${net})` : "Trojan";
    } else if (proto === "ss") {
      detail = `Shadowsocks (${node.cipher || ""})`;
    } else if (proto === "ssr") {
      detail = `SSR (${node.cipher || ""})`;
    } else if (proto === "tuic") {
      detail = "uuid" in node ? "TUIC v5" : "TUIC v4";
    } else if (proto === "anytls") {
      detail = "AnyTLS";
    } else if (proto === "wireguard") {
      detail = "WireGuard";
    } else if (proto === "socks5") {
      detail = node.tls ? "SOCKS5 TLS" : "SOCKS5";
    } else if (proto === "http") {
      detail = node.tls ? "HTTPS" : "HTTP";
    } else if (proto === "ssh") {
      detail = "SSH";
    } else if (proto === "mieru") {
      detail = `Mieru (${node.transport || "TCP"})`;
    } else if (proto === "snell") {
      detail = `Snell v${node.version || 4}`;
    } else {
      detail = proto;
    }

    return {
      name: node.name,
      type: proto,
      detail,
      server: node.server,
      port: node.port,
    };
  }

  // --- Chain proxy & output generators ---

  const CHAIN_GROUP_FRONT = "__GROUP_FRONT__";
  const CHAIN_GROUP_AUTO = "__GROUP_AUTO__";
  const _CHAIN_GROUP_DISPLAY = {
    [CHAIN_GROUP_FRONT]: "前置代理",
    [CHAIN_GROUP_AUTO]: "自动选择",
  };
  const _RESERVED_GROUP_NAMES = new Set(["节点选择", "自动选择", "链式代理", "前置代理", "DIRECT", "REJECT"]);

  function normalizeChainConfig(nodes, chainConfig) {
    if (!chainConfig || !_isPlainObject(chainConfig) || !chainConfig.enabled) {
      return [null, []];
    }

    const rawChains = chainConfig.chains;
    if (!Array.isArray(rawChains) || !rawChains.length) {
      return [null, []];
    }

    const nodeNames = nodes.map((n) => n.name);
    const nodeNameSet = new Set(nodeNames);
    const validChains = [];
    const warnings = [];

    for (let i = 0; i < rawChains.length; i++) {
      const idx = i + 1;
      const item = rawChains[i];
      if (!_isPlainObject(item)) {
        warnings.push(`第 ${idx} 条链式代理配置格式无效，已跳过`);
        continue;
      }
      const rawHops = item.hops;
      if (!Array.isArray(rawHops) || rawHops.length < 2) {
        warnings.push(`第 ${idx} 条链式代理至少需要 2 个节点（前置 + 落地），已跳过`);
        continue;
      }

      const hops = rawHops.map((h) => String(h).trim());
      if (hops.some((h) => !h)) {
        warnings.push(`第 ${idx} 条链式代理存在空节点名称，已跳过`);
        continue;
      }

      const firstHop = hops[0];
      if (!(firstHop in _CHAIN_GROUP_DISPLAY) && !nodeNameSet.has(firstHop)) {
        warnings.push(`第 ${idx} 条链式代理的前置节点「${firstHop}」不存在，已跳过`);
        continue;
      }

      let invalidHop = null;
      for (let j = 1; j < hops.length; j++) {
        const hop = hops[j];
        if (hop in _CHAIN_GROUP_DISPLAY) {
          invalidHop = `动态策略组「${_CHAIN_GROUP_DISPLAY[hop]}」不能作为中转或落地节点`;
          break;
        }
        if (!nodeNameSet.has(hop)) {
          invalidHop = `节点「${hop}」不存在`;
          break;
        }
      }
      if (invalidHop) {
        warnings.push(`第 ${idx} 条链式代理${invalidHop}，已跳过`);
        continue;
      }

      const concreteHops = hops.filter((h) => !(h in _CHAIN_GROUP_DISPLAY));
      if (new Set(concreteHops).size !== concreteHops.length) {
        warnings.push(`第 ${idx} 条链式代理存在重复节点（可能造成回环），已跳过`);
        continue;
      }

      validChains.push({
        name: String(item.name || "").trim(),
        hops,
      });
    }

    if (!validChains.length) return [null, warnings];

    const frontProxies = [];
    const rawFront = chainConfig.front_proxies;
    if (Array.isArray(rawFront)) {
      const seenFront = new Set();
      for (const name of rawFront) {
        const nameStr = String(name).trim();
        if (nodeNameSet.has(nameStr) && !seenFront.has(nameStr)) {
          seenFront.add(nameStr);
          frontProxies.push(nameStr);
        }
      }
    }

    const normalized = {
      enabled: true,
      default_route: chainConfig.default_route !== undefined ? Boolean(chainConfig.default_route) : true,
      chains: validChains,
    };
    if (frontProxies.length) normalized.front_proxies = frontProxies;

    return [normalized, warnings];
  }

  function buildChainProxiesAndGroups(nodes, chainConfig) {
    const [normalized, warnings] = normalizeChainConfig(nodes, chainConfig);
    if (!normalized) {
      return {
        proxies: [],
        chain_exit_names: [],
        uses_front_group: false,
        front_group_proxies: [],
        default_route: false,
        summaries: [],
        warnings,
        normalized_config: null,
      };
    }

    const nodeNames = nodes.map((n) => n.name);
    const nodeByName = Object.create(null);
    for (const n of nodes) nodeByName[n.name] = n;
    const usedNames = new Set([...nodeNames, ..._RESERVED_GROUP_NAMES]);

    function _allocName(base) {
      if (!usedNames.has(base)) {
        usedNames.add(base);
        return base;
      }
      let suffix = 2;
      while (usedNames.has(`${base} ${suffix}`)) suffix++;
      const candidate = `${base} ${suffix}`;
      usedNames.add(candidate);
      return candidate;
    }

    function _displayHop(hop) {
      return hop in _CHAIN_GROUP_DISPLAY ? _CHAIN_GROUP_DISPLAY[hop] : hop;
    }

    const extraProxies = [];
    const chainExitNames = [];
    const summaries = [];
    let usesFrontGroup = false;
    const dynamicLandingNodes = new Set();

    for (const chain of normalized.chains) {
      const hops = chain.hops;
      const displayHops = hops.map(_displayHop);
      const desiredName = chain.name || `链式: ${displayHops.join(" → ")}`;
      const finalName = _allocName(desiredName);

      let prevDialer = _displayHop(hops[0]);
      for (let idx = 1; idx < hops.length - 1; idx++) {
        const hopName = hops[idx];
        const clonedMid = JSON.parse(JSON.stringify(nodeByName[hopName]));
        const interName = _allocName(`${finalName} · 第${idx + 1}跳`);
        clonedMid.name = interName;
        clonedMid["dialer-proxy"] = prevDialer;
        extraProxies.push(clonedMid);
        prevDialer = interName;
      }

      const exitHop = hops[hops.length - 1];
      const clonedExit = JSON.parse(JSON.stringify(nodeByName[exitHop]));
      clonedExit.name = finalName;
      clonedExit["dialer-proxy"] = prevDialer;
      extraProxies.push(clonedExit);
      chainExitNames.push(finalName);

      summaries.push({
        name: finalName,
        hops: displayHops,
        raw_hops: hops,
        exit_node: exitHop,
      });

      if (hops[0] === CHAIN_GROUP_FRONT) {
        usesFrontGroup = true;
        for (let k = 1; k < hops.length; k++) dynamicLandingNodes.add(hops[k]);
      }
    }

    let frontGroupProxies = [];
    if (usesFrontGroup) {
      if ("front_proxies" in normalized) {
        frontGroupProxies = [...normalized.front_proxies];
      } else {
        frontGroupProxies = nodeNames.filter((n) => !dynamicLandingNodes.has(n));
        if (!frontGroupProxies.length) frontGroupProxies = [...nodeNames];
      }
    }

    return {
      proxies: extraProxies,
      chain_exit_names: chainExitNames,
      uses_front_group: usesFrontGroup,
      front_group_proxies: frontGroupProxies,
      default_route: normalized.default_route,
      summaries,
      warnings,
      normalized_config: normalized,
    };
  }

  function generateFlclashYaml(nodes, mirror = "jsdelivr", chainConfig = null) {
    if (!nodes || !nodes.length) {
      throw new Error("No valid nodes to generate FlClash YAML");
    }

    const baseUrl =
      mirror === "github"
        ? "https://raw.githubusercontent.com/MetaCubeX/meta-rules-dat/meta/geo"
        : "https://cdn.jsdelivr.net/gh/MetaCubeX/meta-rules-dat@meta/geo";

    const nodeNames = nodes.map((n) => n.name);
    const chainInfo = buildChainProxiesAndGroups(nodes, chainConfig);
    const allProxies = [...nodes, ...chainInfo.proxies];

    let proxyGroups;
    if (chainInfo.chain_exit_names.length) {
      const selectProxies = chainInfo.default_route
        ? ["链式代理", "自动选择", ...nodeNames, "DIRECT"]
        : ["自动选择", "链式代理", ...nodeNames, "DIRECT"];

      proxyGroups = [
        {
          name: "节点选择",
          type: "select",
          proxies: selectProxies,
        },
        {
          name: "链式代理",
          type: "select",
          proxies: chainInfo.chain_exit_names,
        },
      ];
      if (chainInfo.uses_front_group) {
        proxyGroups.push({
          name: "前置代理",
          type: "select",
          proxies: chainInfo.front_group_proxies,
        });
      }
      proxyGroups.push({
        name: "自动选择",
        type: "url-test",
        proxies: nodeNames,
        url: "https://www.gstatic.com/generate_204",
        interval: 300,
        tolerance: 50,
      });
    } else {
      proxyGroups = [
        {
          name: "节点选择",
          type: "select",
          proxies: ["自动选择", ...nodeNames, "DIRECT"],
        },
        {
          name: "自动选择",
          type: "url-test",
          proxies: nodeNames,
          url: "https://www.gstatic.com/generate_204",
          interval: 300,
          tolerance: 50,
        },
      ];
    }

    const config = {
      "mixed-port": 7890,
      "allow-lan": false,
      mode: "rule",
      "log-level": "info",
      ipv6: true,
      "unified-delay": true,
      "tcp-concurrent": true,
      "find-process-mode": "strict",
      dns: {
        enable: true,
        ipv6: true,
        "enhanced-mode": "fake-ip",
        "fake-ip-range": "198.18.0.1/16",
        "respect-rules": true,
        "default-nameserver": ["223.5.5.5", "119.29.29.29"],
        "proxy-server-nameserver": [
          "https://223.5.5.5/dns-query",
          "https://doh.pub/dns-query",
        ],
        "direct-nameserver": [
          "https://dns.alidns.com/dns-query",
          "https://doh.pub/dns-query",
        ],
        nameserver: [
          "https://1.1.1.1/dns-query",
          "https://8.8.8.8/dns-query",
        ],
        "nameserver-policy": {
          "rule-set:cn-domain,private-domain": [
            "https://dns.alidns.com/dns-query",
            "https://doh.pub/dns-query",
          ],
        },
      },
      proxies: allProxies,
      "proxy-groups": proxyGroups,
      "rule-providers": {
        "private-domain": {
          type: "http",
          behavior: "domain",
          format: "mrs",
          url: `${baseUrl}/geosite/private.mrs`,
          path: "./ruleset/private-domain.mrs",
          interval: 86400,
        },
        "private-ip": {
          type: "http",
          behavior: "ipcidr",
          format: "mrs",
          url: `${baseUrl}/geoip/private.mrs`,
          path: "./ruleset/private-ip.mrs",
          interval: 86400,
        },
        "cn-domain": {
          type: "http",
          behavior: "domain",
          format: "mrs",
          url: `${baseUrl}/geosite/cn.mrs`,
          path: "./ruleset/cn-domain.mrs",
          interval: 86400,
        },
        "cn-ip": {
          type: "http",
          behavior: "ipcidr",
          format: "mrs",
          url: `${baseUrl}/geoip/cn.mrs`,
          path: "./ruleset/cn-ip.mrs",
          interval: 86400,
        },
      },
      rules: [
        "RULE-SET,private-domain,DIRECT",
        "RULE-SET,private-ip,DIRECT,no-resolve",
        "RULE-SET,cn-domain,DIRECT",
        "RULE-SET,cn-ip,DIRECT",
        "MATCH,节点选择",
      ],
    };

    return dumpYaml(config);
  }

  function generateStandardSub(rawUris) {
    return b64EncodeStr(rawUris.join("\n"));
  }

  function convertLinks(linksText, mirror = "jsdelivr", chainConfig = null) {
    const safeMirror = mirror === "github" ? "github" : "jsdelivr";
    const parsed = parseLinks(linksText);
    const nodes = parsed.nodes;
    const rawUris = parsed.raw_uris;
    const errors = parsed.errors;

    if (!nodes.length) {
      return {
        ok: false,
        error: "未能解析出任何有效节点",
        errors,
      };
    }

    const chainInfo = buildChainProxiesAndGroups(nodes, chainConfig);
    const normalizedChain = chainInfo.normalized_config;
    const flclashYaml = generateFlclashYaml(nodes, safeMirror, normalizedChain);
    const base64Sub = generateStandardSub(rawUris);
    const rawSub = rawUris.join("\n");

    return {
      ok: true,
      nodes: nodes.map(summarizeNode),
      raw_nodes: nodes,
      chains: chainInfo.summaries,
      chain_warnings: chainInfo.warnings,
      flclash_yaml: flclashYaml,
      base64_sub: base64Sub,
      raw_sub: rawSub,
      errors,
    };
  }

  const api = {
    CHAIN_GROUP_FRONT,
    CHAIN_GROUP_AUTO,
    dumpYaml,
    b64DecodeStr,
    b64EncodeStr,
    parseHy2,
    parseHysteria,
    parseVless,
    parseVmess,
    parseTrojan,
    parseSs,
    parseSsr,
    parseTuic,
    parseAnytls,
    parseWireguard,
    parseSocks,
    parseHttp,
    parseSsh,
    parseMieru,
    parseSnell,
    parseLinks,
    summarizeNode,
    normalizeChainConfig,
    buildChainProxiesAndGroups,
    generateFlclashYaml,
    generateStandardSub,
    convertLinks,
  };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
  root.Sub2FlClash = api;
})(typeof globalThis !== "undefined" ? globalThis : window);
