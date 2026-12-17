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

  function _extractWsEarlyData(rawPath) {
    const pathStr = String(rawPath || "/").trim() || "/";
    const qIdx = pathStr.indexOf("?");
    if (qIdx === -1) return { path: pathStr, maxEarlyData: null };

    const basePath = pathStr.slice(0, qIdx) || "/";
    const query = pathStr.slice(qIdx + 1);
    const keptParts = [];
    let maxEarlyData = null;

    for (const part of query.split("&")) {
      if (!part) continue;
      const eqIdx = part.indexOf("=");
      const k = eqIdx >= 0 ? part.slice(0, eqIdx) : part;
      const v = eqIdx >= 0 ? part.slice(eqIdx + 1) : "";
      if (k.toLowerCase() === "ed" && /^\d+$/.test(v)) {
        maxEarlyData = Number(v);
      } else {
        keptParts.push(part);
      }
    }

    const cleanPath = keptParts.length ? `${basePath}?${keptParts.join("&")}` : basePath;
    return { path: cleanPath, maxEarlyData };
  }

  function _buildWsOpts(rawPath, wsHost, isHttpUpgrade) {
    const { path, maxEarlyData } = _extractWsEarlyData(rawPath);
    const wsOpts = { path };
    if (wsHost) wsOpts.headers = { Host: wsHost };
    if (isHttpUpgrade) wsOpts["v2ray-http-upgrade"] = true;
    if (maxEarlyData !== null) {
      wsOpts["max-early-data"] = maxEarlyData;
      wsOpts["early-data-header-name"] = "Sec-WebSocket-Protocol";
    }
    return wsOpts;
  }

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

    const hopInterval = firstParam(params, "hop-interval", "hop_interval");
    if (/^\d+$/.test(hopInterval)) node["hop-interval"] = Number(hopInterval);

    const cwnd = firstParam(params, "cwnd");
    if (/^\d+$/.test(cwnd)) node.cwnd = Number(cwnd);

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
          ["scMinPostsIntervalMs", "sc-min-posts-interval-ms"],
          ["sc-min-posts-interval-ms", "sc-min-posts-interval-ms"],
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
    const headerType = firstParam(params, "headerType", "headertype").toLowerCase();
    const wsHost = firstParam(params, "host");
    const wsPath = firstParam(params, "path") || "/";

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
    } else if (rawType === "tcp" && headerType === "http") {
      node.network = "http";
    } else if (rawType === "xhttp" || rawType === "splithttp") {
      node.network = "xhttp";
    } else {
      node.network = rawType;
    }

    if (security === "tls" || security === "reality") {
      node.tls = true;
    }

    const sni = firstParam(params, "sni");
    if (sni) {
      node.servername = sni;
    } else if (security === "tls" && wsHost) {
      node.servername = wsHost;
    }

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

    if (rawType === "ws" || rawType === "httpupgrade") {
      node["ws-opts"] = _buildWsOpts(wsPath, wsHost, rawType === "httpupgrade");
    } else if (rawType === "grpc") {
      const serviceName = firstParam(params, "serviceName", "servicename");
      if (serviceName) node["grpc-opts"] = { "grpc-service-name": serviceName };
    } else if (rawType === "h2" || rawType === "http") {
      const h2Opts = { path: wsPath };
      if (wsHost) {
        h2Opts.host = wsHost.split(",").map((h) => h.trim()).filter(Boolean);
      }
      node["h2-opts"] = h2Opts;
    } else if (rawType === "tcp" && headerType === "http") {
      const httpOpts = { path: [wsPath] };
      if (wsHost) {
        httpOpts.headers = { Host: wsHost.split(",").map((h) => h.trim()).filter(Boolean) };
      }
      node["http-opts"] = httpOpts;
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
        node["ws-opts"] = _buildWsOpts(wsPath, wsHost, true);
      } else if (net === "ws") {
        node.network = "ws";
        node["ws-opts"] = _buildWsOpts(wsPath, wsHost, false);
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
    const headerType = firstParam(params, "headerType", "headertype").toLowerCase();
    const wsHost = firstParam(params, "host");
    const wsPath = firstParam(params, "path") || "/";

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
    };

    if (net === "httpupgrade") {
      node.network = "ws";
      node["ws-opts"] = _buildWsOpts(wsPath, wsHost, true);
    } else if (net === "ws") {
      node.network = "ws";
      node["ws-opts"] = _buildWsOpts(wsPath, wsHost, false);
    } else if (net === "grpc") {
      node.network = "grpc";
      const serviceName = firstParam(params, "serviceName", "servicename") || firstParam(params, "path");
      if (serviceName) node["grpc-opts"] = { "grpc-service-name": serviceName };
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
      node.network = net;
    }

    const security = firstParam(params, "security").toLowerCase();
    if (security === "tls" || isTruthy(firstParam(params, "tls"))) {
      node.tls = true;
    }
    const sni = firstParam(params, "sni");
    if (sni) node.servername = sni;
    else if (node.tls && wsHost) node.servername = wsHost;

    const fp = firstParam(params, "fp");
    if (fp) node["client-fingerprint"] = fp;

    const alpn = firstParam(params, "alpn");
    if (alpn) {
      const alpnList = parseAlpn(alpn);
      if (alpnList.length) node.alpn = alpnList;
    }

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

    const security = firstParam(params, "security").toLowerCase();
    const fp = firstParam(params, "fp");
    if (fp) {
      node["client-fingerprint"] = fp;
    } else if (security === "reality") {
      node["client-fingerprint"] = "chrome";
    }

    const alpn = firstParam(params, "alpn");
    if (alpn) {
      const alpnList = parseAlpn(alpn);
      if (alpnList.length) node.alpn = alpnList;
    }

    node["skip-cert-verify"] = isTruthy(firstParam(params, "allowInsecure", "insecure"));

    if (security === "reality") {
      const pbk = firstParam(params, "pbk");
      const sid = firstParam(params, "sid");
      if (!pbk) throw new Error("Trojan Reality node is missing pbk (public-key)");
      const realityOpts = { "public-key": pbk };
      if (sid) realityOpts["short-id"] = sid;
      node["reality-opts"] = realityOpts;
    }

    const rawType = (firstParam(params, "type") || "tcp").toLowerCase();
    const wsHost = firstParam(params, "host");
    const wsPath = firstParam(params, "path") || "/";
    if (rawType === "ws" || rawType === "httpupgrade") {
      node.network = "ws";
      node["ws-opts"] = _buildWsOpts(wsPath, wsHost, rawType === "httpupgrade");
    } else if (rawType === "grpc") {
      node.network = "grpc";
      const serviceName = firstParam(params, "serviceName", "servicename");
      if (serviceName) node["grpc-opts"] = { "grpc-service-name": serviceName };
    } else if (rawType === "h2" || rawType === "http") {
      node.network = "h2";
      const h2Opts = { path: wsPath };
      if (wsHost) h2Opts.host = wsHost.split(",").map((h) => h.trim()).filter(Boolean);
      node["h2-opts"] = h2Opts;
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
      if ("skip-cert-verify" in optsRaw) pluginOpts["skip-cert-verify"] = isTruthy(optsRaw["skip-cert-verify"]);
      else if ("allowInsecure" in optsRaw) pluginOpts["skip-cert-verify"] = isTruthy(optsRaw.allowInsecure);
      else if ("insecure" in optsRaw) pluginOpts["skip-cert-verify"] = isTruthy(optsRaw.insecure);
      if ("mux" in optsRaw) pluginOpts.mux = isTruthy(optsRaw.mux);
      return ["v2ray-plugin", pluginOpts];
    }

    if (pluginName === "shadow-tls") {
      const pluginOpts = {};
      if ("host" in optsRaw) pluginOpts.host = optsRaw.host;
      else if ("sni" in optsRaw) pluginOpts.host = optsRaw.sni;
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

    if (isTruthy(firstParam(params, "tfo", "fastopen"))) {
      node.tfo = true;
    }
    if (isTruthy(firstParam(params, "uot", "udp-over-tcp"))) {
      node["udp-over-tcp"] = true;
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

    for (const [paramKey, altKey, dstKey] of [
      ["heartbeat-interval", "heartbeat_interval", "heartbeat-interval"],
      ["request-timeout", "request_timeout", "request-timeout"],
      ["max-udp-relay-packet-size", "max_udp_relay_packet_size", "max-udp-relay-packet-size"],
    ]) {
      const val = firstParam(params, paramKey, altKey);
      if (/^\d+$/.test(val)) node[dstKey] = Number(val);
    }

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

  function parseJuicity(uri) {
    const parsed = parseUri(uri);
    if (parsed.scheme.toLowerCase() !== "juicity") {
      throw new Error(`Unsupported scheme: ${parsed.scheme}`);
    }

    const [userinfo, host, portPart] = splitAuthority(parsed.netloc);
    if (!userinfo || !userinfo.includes(":")) {
      throw new Error("Juicity URI requires uuid:password");
    }
    const idx = userinfo.indexOf(":");
    const uuid = userinfo.slice(0, idx);
    const password = userinfo.slice(idx + 1);
    if (!uuid || !password) throw new Error("Missing Juicity uuid or password");

    const port = parsePortInt(portPart, 443);
    const params = parseQs(parsed.query);
    const name = parsed.fragment ? safeUnquote(parsed.fragment).trim() : "";

    const node = {
      name: name || `Juicity-${host}:${port}`,
      type: "juicity",
      server: host,
      port,
      uuid,
      password,
    };

    const sni = firstParam(params, "sni");
    if (sni) node.sni = sni;

    const cc = firstParam(params, "congestion_control", "congestion-controller");
    if (cc) node["congestion-control"] = cc;

    const fp = firstParam(params, "pinned_certchain_sha256", "pinned-certchain-sha256", "fingerprint");
    if (fp) node.fingerprint = fp;

    if (isTruthy(firstParam(params, "allow_insecure", "allowInsecure", "insecure"))) {
      node["skip-cert-verify"] = true;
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
    juicity: parseJuicity,
  };

  // --- Clash / Mihomo YAML proxies parser ---

  function _stripYamlComment(line) {
    let inSingle = false;
    let inDouble = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === "'" && !inDouble) {
        if (inSingle && line[i + 1] === "'") {
          i++;
          continue;
        }
        inSingle = !inSingle;
      } else if (ch === '"' && !inSingle) {
        if (inDouble && line[i - 1] === "\\") continue;
        inDouble = !inDouble;
      } else if (ch === "#" && !inSingle && !inDouble) {
        if (i === 0 || /\s/.test(line[i - 1])) {
          return line.slice(0, i);
        }
      }
    }
    return line;
  }

  function _parseYamlScalar(raw) {
    const s = String(raw).trim();
    if (!s) return "";
    if (s.startsWith('"') && s.endsWith('"') && s.length >= 2) {
      try {
        return JSON.parse(s);
      } catch (_err) {
        return s.slice(1, -1);
      }
    }
    if (s.startsWith("'") && s.endsWith("'") && s.length >= 2) {
      return s.slice(1, -1).replace(/''/g, "'");
    }
    const lower = s.toLowerCase();
    if (lower === "true") return true;
    if (lower === "false") return false;
    if (lower === "null" || s === "~") return null;
    if (/^-?\d+$/.test(s)) {
      const num = Number(s);
      if (Number.isSafeInteger(num)) return num;
    }
    if (/^-?\d+\.\d+$/.test(s)) {
      return Number(s);
    }
    return s;
  }

  function _skipWs(str, pos) {
    while (pos < str.length && /\s/.test(str[pos])) pos++;
    return pos;
  }

  function _readFlowQuoted(str, pos) {
    const quote = str[pos];
    let i = pos + 1;
    while (i < str.length) {
      if (quote === "'" && str[i] === "'") {
        if (str[i + 1] === "'") {
          i += 2;
          continue;
        }
        return [str.slice(pos, i + 1), i + 1];
      }
      if (quote === '"' && str[i] === '"') {
        let backslashes = 0;
        let k = i - 1;
        while (k > pos && str[k] === "\\") {
          backslashes++;
          k--;
        }
        if (backslashes % 2 === 0) {
          return [str.slice(pos, i + 1), i + 1];
        }
      }
      i++;
    }
    throw new Error("Unterminated quoted string in YAML flow value");
  }

  function _parseFlowValue(str, pos = 0) {
    pos = _skipWs(str, pos);
    if (pos >= str.length) return [null, pos];
    const ch = str[pos];

    if (ch === "{") {
      const obj = {};
      pos = _skipWs(str, pos + 1);
      if (pos < str.length && str[pos] === "}") return [obj, pos + 1];
      while (pos < str.length) {
        pos = _skipWs(str, pos);
        if (str[pos] === "}") return [obj, pos + 1];
        let rawKey;
        if (str[pos] === '"' || str[pos] === "'") {
          [rawKey, pos] = _readFlowQuoted(str, pos);
        } else {
          const start = pos;
          while (pos < str.length && str[pos] !== ":" && str[pos] !== "}" && str[pos] !== ",") pos++;
          rawKey = str.slice(start, pos);
        }
        const key = String(_parseYamlScalar(rawKey));
        pos = _skipWs(str, pos);
        if (str[pos] !== ":") throw new Error(`Expected ':' after key '${key}' in flow mapping`);
        pos++;
        let val;
        [val, pos] = _parseFlowValue(str, pos);
        obj[key] = val;
        pos = _skipWs(str, pos);
        if (str[pos] === ",") {
          pos++;
          pos = _skipWs(str, pos);
          if (str[pos] === "}") return [obj, pos + 1];
        } else if (str[pos] === "}") {
          return [obj, pos + 1];
        } else {
          throw new Error("Expected ',' or '}' in flow mapping");
        }
      }
      throw new Error("Unterminated flow mapping");
    }

    if (ch === "[") {
      const arr = [];
      pos = _skipWs(str, pos + 1);
      if (pos < str.length && str[pos] === "]") return [arr, pos + 1];
      while (pos < str.length) {
        pos = _skipWs(str, pos);
        if (str[pos] === "]") return [arr, pos + 1];
        let val;
        [val, pos] = _parseFlowValue(str, pos);
        arr.push(val);
        pos = _skipWs(str, pos);
        if (str[pos] === ",") {
          pos++;
          pos = _skipWs(str, pos);
          if (str[pos] === "]") return [arr, pos + 1];
        } else if (str[pos] === "]") {
          return [arr, pos + 1];
        } else {
          throw new Error("Expected ',' or ']' in flow sequence");
        }
      }
      throw new Error("Unterminated flow sequence");
    }

    if (ch === '"' || ch === "'") {
      const [rawQuoted, nextPos] = _readFlowQuoted(str, pos);
      return [_parseYamlScalar(rawQuoted), nextPos];
    }

    const start = pos;
    while (pos < str.length && str[pos] !== "," && str[pos] !== "}" && str[pos] !== "]") {
      pos++;
    }
    return [_parseYamlScalar(str.slice(start, pos)), pos];
  }

  function _splitYamlKeyValue(text) {
    let inSingle = false;
    let inDouble = false;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (ch === "'" && !inDouble) {
        if (inSingle && text[i + 1] === "'") {
          i++;
          continue;
        }
        inSingle = !inSingle;
      } else if (ch === '"' && !inSingle) {
        if (inDouble && text[i - 1] === "\\") continue;
        inDouble = !inDouble;
      } else if (ch === ":" && !inSingle && !inDouble) {
        if (i + 1 === text.length || /\s/.test(text[i + 1])) {
          const rawKey = text.slice(0, i).trim();
          const rawVal = text.slice(i + 1).trim();
          return [String(_parseYamlScalar(rawKey)), rawVal];
        }
      }
    }
    return null;
  }

  function _parseYamlValueOrFlow(rawVal) {
    const trimmed = rawVal.trim();
    if (!trimmed) return "";
    if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
      const [val] = _parseFlowValue(trimmed, 0);
      return val;
    }
    return _parseYamlScalar(trimmed);
  }

  function _parseBlockLines(entries, startIdx, baseIndent) {
    if (startIdx >= entries.length) return [{}, startIdx];
    const first = entries[startIdx];
    if (first.text === "-" || first.text.startsWith("- ")) {
      return _parseBlockSequence(entries, startIdx, baseIndent);
    }
    return _parseBlockMapping(entries, startIdx, baseIndent);
  }

  function _parseBlockSequence(entries, startIdx, baseIndent) {
    const arr = [];
    let i = startIdx;
    while (i < entries.length) {
      const entry = entries[i];
      if (entry.indent < baseIndent) break;
      if (entry.indent > baseIndent) break;
      if (entry.text !== "-" && !entry.text.startsWith("- ")) break;

      const rest = entry.text.slice(1).trim();
      if (!rest) {
        i++;
        if (i < entries.length && entries[i].indent > baseIndent) {
          const [child, nextIdx] = _parseBlockLines(entries, i, entries[i].indent);
          arr.push(child);
          i = nextIdx;
        } else {
          arr.push(null);
        }
      } else if (rest.startsWith("{") || rest.startsWith("[")) {
        const [val] = _parseFlowValue(rest, 0);
        arr.push(val);
        i++;
      } else {
        const kv = _splitYamlKeyValue(rest);
        if (kv) {
          const itemIndent = entry.indent + 2;
          const synthetic = [{ indent: itemIndent, text: rest }];
          let j = i + 1;
          while (j < entries.length && entries[j].indent >= itemIndent) {
            synthetic.push(entries[j]);
            j++;
          }
          const [obj] = _parseBlockMapping(synthetic, 0, itemIndent);
          arr.push(obj);
          i = j;
        } else {
          arr.push(_parseYamlScalar(rest));
          i++;
        }
      }
    }
    return [arr, i];
  }

  function _parseBlockMapping(entries, startIdx, baseIndent) {
    const obj = {};
    let i = startIdx;
    while (i < entries.length) {
      const entry = entries[i];
      if (entry.indent < baseIndent) break;
      if (entry.indent > baseIndent) break;
      if (entry.text === "-" || entry.text.startsWith("- ")) break;

      const kv = _splitYamlKeyValue(entry.text);
      if (!kv) {
        i++;
        continue;
      }
      const [key, rawVal] = kv;
      if (rawVal) {
        obj[key] = _parseYamlValueOrFlow(rawVal);
        i++;
      } else {
        i++;
        if (i < entries.length && (entries[i].indent > baseIndent || (entries[i].indent === baseIndent && (entries[i].text === "-" || entries[i].text.startsWith("- "))))) {
          const [child, nextIdx] = _parseBlockLines(entries, i, entries[i].indent);
          obj[key] = child;
          i = nextIdx;
        } else {
          obj[key] = null;
        }
      }
    }
    return [obj, i];
  }

  function _looksLikeClashYaml(text) {
    const lines = String(text || "").split(/\r?\n/);
    let sawFirstNonEmpty = false;
    for (const rawLine of lines) {
      const cleaned = _stripYamlComment(rawLine);
      if (!cleaned.trim()) continue;
      if (/^proxies\s*:\s*(?:\[\])?\s*$/i.test(cleaned)) return true;
      if (!sawFirstNonEmpty) {
        sawFirstNonEmpty = true;
        const trimmed = cleaned.trim();
        if (/^-\s*\{.*\}\s*$/.test(trimmed)) return true;
        if (/^-\s+name\s*:/i.test(trimmed)) return true;
        if (/^-\s+type\s*:/i.test(trimmed)) return true;
      }
    }
    return false;
  }

  function parseClashProxiesYaml(text) {
    const rawLines = String(text || "").split(/\r?\n/);
    const entries = [];
    let hasProxiesHeader = false;
    let inProxiesSection = false;

    for (let i = 0; i < rawLines.length; i++) {
      const cleaned = _stripYamlComment(rawLines[i]).replace(/\t/g, "  ");
      if (!cleaned.trim()) continue;
      const indent = cleaned.length - cleaned.trimStart().length;
      const trimmed = cleaned.trim();

      if (!hasProxiesHeader && indent === 0 && /^proxies\s*:\s*(.*)$/i.test(trimmed)) {
        hasProxiesHeader = true;
        inProxiesSection = true;
        entries.length = 0;
        const rest = trimmed.replace(/^proxies\s*:\s*/i, "").trim();
        if (rest === "[]") {
          return { nodes: [], errors: [] };
        }
        continue;
      }

      if (hasProxiesHeader) {
        if (indent === 0 && !trimmed.startsWith("-")) {
          if (inProxiesSection) break;
        }
        if (inProxiesSection) {
          entries.push({ indent, text: trimmed, lineNo: i + 1 });
        }
      } else {
        entries.push({ indent, text: trimmed, lineNo: i + 1 });
      }
    }

    if (!entries.length) {
      return { nodes: [], errors: ["未在 YAML 中找到 proxies 节点列表"] };
    }

    const baseIndent = entries[0].indent;
    const [parsedList] = _parseBlockSequence(entries, 0, baseIndent);
    const nodes = [];
    const errors = [];

    for (let idx = 0; idx < parsedList.length; idx++) {
      const item = parsedList[idx];
      if (!_isPlainObject(item)) {
        errors.push(`第 ${idx + 1} 个 YAML 节点格式无效`);
        continue;
      }
      const type = String(item.type || "").trim().toLowerCase();
      const server = String(item.server || "").trim();
      const port = Number(item.port);
      if (!type || !server || !Number.isInteger(port) || port <= 0 || port > 65535) {
        errors.push(`第 ${idx + 1} 个 YAML 节点缺少有效的 type / server / port`);
        continue;
      }
      const node = Object.assign({}, item, {
        name: String(item.name || `${type.toUpperCase()}-${server}:${port}`).trim(),
        type,
        server,
        port,
      });
      nodes.push(node);
    }

    return { nodes, errors };
  }

  function parseLinks(rawText) {
    let text = String(rawText || "").trim();
    if (!text) {
      return { nodes: [], raw_uris: [], errors: ["输入内容为空"], input_format: "links" };
    }

    if (!text.includes("://") && !_looksLikeClashYaml(text)) {
      const decoded = tryDecodeBase64(text);
      if (decoded !== null) text = decoded.trim();
    }

    if (_looksLikeClashYaml(text)) {
      const yamlRes = parseClashProxiesYaml(text);
      const usedNames = Object.create(null);
      const dedupedNodes = [];
      for (const node of yamlRes.nodes) {
        const baseName = node.name;
        const count = (usedNames[baseName] || 0) + 1;
        usedNames[baseName] = count;
        if (count > 1) {
          node.name = `${baseName} ${count}`;
        }
        dedupedNodes.push(node);
      }
      return {
        nodes: dedupedNodes,
        raw_uris: [],
        errors: yamlRes.errors,
        input_format: "clash_yaml",
      };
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

    return { nodes, raw_uris: rawUris, errors, input_format: "links" };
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
    } else if (proto === "juicity") {
      detail = "Juicity";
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

  const _REGION_DEFS = [
    { code: "HK", label: "香港", flag: "🇭🇰", groupName: "🇭🇰 香港节点", re: /(?:^|[^A-Za-z])(?:HK|Hong\s*Kong|HKG)(?:$|[^A-Za-z])|香港|🇭🇰/i },
    { code: "TW", label: "台湾", flag: "🇹🇼", groupName: "🇹🇼 台湾节点", re: /(?:^|[^A-Za-z])(?:TW|Taiwan|TPE)(?:$|[^A-Za-z])|台湾|台灣|🇹🇼/i },
    { code: "JP", label: "日本", flag: "🇯🇵", groupName: "🇯🇵 日本节点", re: /(?:^|[^A-Za-z])(?:JP|Japan|TYO|NRT|KIX|OSA)(?:$|[^A-Za-z])|日本|东京|大阪|🇯🇵/i },
    { code: "SG", label: "新加坡", flag: "🇸🇬", groupName: "🇸🇬 新加坡节点", re: /(?:^|[^A-Za-z])(?:SG|Singapore|SIN)(?:$|[^A-Za-z])|新加坡|狮城|🇸🇬/i },
    { code: "US", label: "美国", flag: "🇺🇸", groupName: "🇺🇸 美国节点", re: /(?:^|[^A-Za-z])(?:US|USA|United\s*States|America|LAX|SJC|NYC|SEA)(?:$|[^A-Za-z])|美国|美國|🇺🇸/i },
    { code: "KR", label: "韩国", flag: "🇰🇷", groupName: "🇰🇷 韩国节点", re: /(?:^|[^A-Za-z])(?:KR|Korea|ICN|SEL)(?:$|[^A-Za-z])|韩国|韓國|首尔|🇰🇷/i },
    { code: "UK", label: "英国", flag: "🇬🇧", groupName: "🇬🇧 英国节点", re: /(?:^|[^A-Za-z])(?:UK|GB|United\s*Kingdom|Britain|London|LHR)(?:$|[^A-Za-z])|英国|英國|伦敦|🇬🇧/i },
    { code: "DE", label: "德国", flag: "🇩🇪", groupName: "🇩🇪 德国节点", re: /(?:^|[^A-Za-z])(?:DE|Germany|Frankfurt|FRA)(?:$|[^A-Za-z])|德国|德國|法兰克福|🇩🇪/i },
    { code: "FR", label: "法国", flag: "🇫🇷", groupName: "🇫🇷 法国节点", re: /(?:^|[^A-Za-z])(?:FR|France|Paris|CDG)(?:$|[^A-Za-z])|法国|法國|巴黎|🇫🇷/i },
    { code: "CA", label: "加拿大", flag: "🇨🇦", groupName: "🇨🇦 加拿大节点", re: /(?:^|[^A-Za-z])(?:CA|Canada|Toronto|Vancouver|YVR|YYZ)(?:$|[^A-Za-z])|加拿大|🇨🇦/i },
    { code: "AU", label: "澳大利亚", flag: "🇦🇺", groupName: "🇦🇺 澳大利亚节点", re: /(?:^|[^A-Za-z])(?:AU|Australia|Sydney|Melbourne|SYD)(?:$|[^A-Za-z])|澳大利亚|澳洲|悉尼|🇦🇺/i },
    { code: "NL", label: "荷兰", flag: "🇳🇱", groupName: "🇳🇱 荷兰节点", re: /(?:^|[^A-Za-z])(?:NL|Netherlands|Amsterdam|AMS)(?:$|[^A-Za-z])|荷兰|荷蘭|🇳🇱/i },
    { code: "IN", label: "印度", flag: "🇮🇳", groupName: "🇮🇳 印度节点", re: /(?:^|[^A-Za-z])(?:IN|India|Mumbai|BOM)(?:$|[^A-Za-z])|印度|🇮🇳/i },
    { code: "RU", label: "俄罗斯", flag: "🇷🇺", groupName: "🇷🇺 俄罗斯节点", re: /(?:^|[^A-Za-z])(?:RU|Russia|Moscow|MOW)(?:$|[^A-Za-z])|俄罗斯|俄羅斯|🇷🇺/i },
    { code: "TR", label: "土耳其", flag: "🇹🇷", groupName: "🇹🇷 土耳其节点", re: /(?:^|[^A-Za-z])(?:TR|Turkey|Istanbul|IST)(?:$|[^A-Za-z])|土耳其|🇹🇷/i },
  ];

  const _INFO_NODE_RE = /剩余流量|套餐到期|过期时间|官网|到期|重置|流量|订阅|失联|公告|群组|频道|距离下次|有效日期|expire|traffic|remaining/i;

  function detectNodeRegion(name) {
    const text = String(name || "");
    for (let i = 0; i < _REGION_DEFS.length; i++) {
      const def = _REGION_DEFS[i];
      if (def.re.test(text)) {
        return {
          code: def.code,
          label: def.label,
          flag: def.flag,
          groupName: def.groupName,
          order: i,
        };
      }
    }
    return null;
  }

  function _compileFilterMatcher(pattern, label, warnings) {
    const raw = String(pattern || "").trim();
    if (!raw) return null;
    try {
      const re = new RegExp(raw, "i");
      return (name) => re.test(name);
    } catch (_err) {
      warnings.push(`${label}正则表达式无效，已降级为关键词匹配`);
      const lower = raw.toLowerCase();
      return (name) => String(name || "").toLowerCase().includes(lower);
    }
  }

  function processNodes(nodes, rawUris = [], options = null) {
    const opts = _isPlainObject(options) ? options : {};
    const hasAlignedUris = Array.isArray(rawUris) && rawUris.length === nodes.length;
    const warnings = [];

    let items = nodes.map((node, idx) => ({
      node: JSON.parse(JSON.stringify(node)),
      uri: hasAlignedUris ? rawUris[idx] : null,
    }));

    if (opts.filter_info_nodes) {
      items = items.filter((item) => !_INFO_NODE_RE.test(item.node.name));
    }

    const includeMatcher = _compileFilterMatcher(opts.include_regex, "包含过滤", warnings);
    if (includeMatcher) {
      items = items.filter((item) => includeMatcher(item.node.name));
    }

    const excludeMatcher = _compileFilterMatcher(opts.exclude_regex, "排除过滤", warnings);
    if (excludeMatcher) {
      items = items.filter((item) => !excludeMatcher(item.node.name));
    }

    if (opts.deduplicate) {
      const seen = new Set();
      items = items.filter((item) => {
        const n = item.node;
        const cred = n.password || n.uuid || n.psk || n.token || "";
        const key = `${n.type}|${n.server}|${n.port}|${cred}`;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });
    }

    if (opts.add_flag_emoji) {
      for (const item of items) {
        const region = detectNodeRegion(item.node.name);
        if (region && !item.node.name.startsWith(region.flag)) {
          item.node.name = `${region.flag} ${item.node.name}`;
        }
      }
    }

    const sortMode = String(opts.sort_mode || "none").toLowerCase();
    if (sortMode === "name") {
      items.sort((a, b) => a.node.name.localeCompare(b.node.name));
    } else if (sortMode === "region") {
      items.sort((a, b) => {
        const ra = detectNodeRegion(a.node.name);
        const rb = detectNodeRegion(b.node.name);
        const oa = ra ? ra.order : 999;
        const ob = rb ? rb.order : 999;
        if (oa !== ob) return oa - ob;
        return a.node.name.localeCompare(b.node.name);
      });
    } else if (sortMode === "protocol") {
      items.sort((a, b) => {
        const ta = String(a.node.type || "");
        const tb = String(b.node.type || "");
        if (ta !== tb) return ta.localeCompare(tb);
        return a.node.name.localeCompare(b.node.name);
      });
    }

    const resultNodes = items.map((item) => item.node);
    const resultUris = hasAlignedUris ? items.map((item) => item.uri) : [];
    return {
      nodes: resultNodes,
      raw_uris: resultUris,
      filtered_count: nodes.length - resultNodes.length,
      warnings,
    };
  }

  // --- Chain proxy & output generators ---

  const CHAIN_GROUP_FRONT = "__GROUP_FRONT__";
  const CHAIN_GROUP_AUTO = "__GROUP_AUTO__";
  const _CHAIN_GROUP_DISPLAY = {
    [CHAIN_GROUP_FRONT]: "前置代理",
    [CHAIN_GROUP_AUTO]: "自动选择",
  };
  const _RESERVED_GROUP_NAMES = new Set([
    "节点选择",
    "自动选择",
    "链式代理",
    "前置代理",
    "广告拦截",
    "AI 服务",
    "流媒体",
    "Telegram",
    "故障转移",
    "DIRECT",
    "REJECT",
  ]);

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

  const _FAKE_IP_FILTER_LIST = [
    "*.lan",
    "*.local",
    "localhost.ptlogin2.qq.com",
    "localhost.sec.qq.com",
    "*.msftconnecttest.com",
    "*.msftncsi.com",
    "captive.apple.com",
    "connectivitycheck.gstatic.com",
    "*.connectivitycheck.gstatic.com",
    "time.*.com",
    "time.*.gov",
    "time.*.edu.cn",
    "time.*.apple.com",
    "ntp.*.com",
    "+.pool.ntp.org",
    "*.srv.nintendo.net",
    "*.stun.playstation.net",
    "xbox.*.microsoft.com",
    "*.xboxlive.com",
    "+.stun.*.*",
    "+.stun.*.*.*",
    "lens.l.google.com",
  ];
  const _STUN_FAKE_IP_ENTRIES = new Set(["+.stun.*.*", "+.stun.*.*.*"]);

  function _getMirrorBaseUrl(mirror) {
    if (mirror === "github") {
      return "https://raw.githubusercontent.com/MetaCubeX/meta-rules-dat/meta/geo";
    }
    if (mirror === "fastly") {
      return "https://fastly.jsdelivr.net/gh/MetaCubeX/meta-rules-dat@meta/geo";
    }
    return "https://cdn.jsdelivr.net/gh/MetaCubeX/meta-rules-dat@meta/geo";
  }

  function _parseCustomRules(rawRules) {
    const lines = Array.isArray(rawRules)
      ? rawRules
      : String(rawRules || "").split(/\r?\n/);
    return lines
      .map((line) => String(line || "").trim())
      .filter((line) => line && !line.startsWith("#"));
  }

  function generateProxiesYaml(nodes, chainConfig = null) {
    if (!nodes || !nodes.length) {
      throw new Error("No valid nodes to generate proxies YAML");
    }
    const chainInfo = buildChainProxiesAndGroups(nodes, chainConfig);
    return dumpYaml({ proxies: [...nodes, ...chainInfo.proxies] });
  }

  function buildDnsConfig(rulePreset, options = null) {
    const opts = _isPlainObject(options) ? options : {};
    const enableIpv6 = Boolean(opts.enable_ipv6);
    const dnsMode = opts.dns_mode === "redir-host" ? "redir-host" : "fake-ip";
    const enableFakeIpFilter = Boolean(opts.enable_fake_ip_filter);
    const blockWebrtc = Boolean(opts.block_webrtc);
    const strictIpDns = Boolean(opts.strict_ip_dns);

    const domesticDoh = strictIpDns
      ? ["https://223.5.5.5/dns-query#DIRECT", "https://1.12.12.12/dns-query#DIRECT"]
      : ["https://dns.alidns.com/dns-query#DIRECT", "https://doh.pub/dns-query#DIRECT"];
    const proxyServerDoh = strictIpDns
      ? ["https://223.5.5.5/dns-query", "https://1.12.12.12/dns-query"]
      : ["https://223.5.5.5/dns-query", "https://doh.pub/dns-query"];

    const dnsConfig = {
      enable: true,
      "cache-algorithm": "arc",
      "prefer-h3": false,
      ipv6: enableIpv6,
      "enhanced-mode": dnsMode,
      "respect-rules": true,
      "default-nameserver": ["223.5.5.5", "119.29.29.29"],
      "proxy-server-nameserver": proxyServerDoh,
      "direct-nameserver": [...domesticDoh],
      nameserver: [
        "https://1.1.1.1/dns-query",
        "https://8.8.8.8/dns-query",
      ],
      "nameserver-policy":
        rulePreset === "global"
          ? {
              "rule-set:private-domain": [...domesticDoh],
            }
          : {
              "rule-set:cn-domain,private-domain": [...domesticDoh],
            },
    };

    if (dnsMode === "fake-ip") {
      dnsConfig["fake-ip-range"] = "198.18.0.1/16";
      if (enableFakeIpFilter) {
        dnsConfig["fake-ip-filter"] = blockWebrtc
          ? _FAKE_IP_FILTER_LIST.filter((entry) => !_STUN_FAKE_IP_ENTRIES.has(entry))
          : [..._FAKE_IP_FILTER_LIST];
      }
    } else {
      dnsConfig.fallback = [
        "https://1.1.1.1/dns-query",
        "https://8.8.8.8/dns-query",
      ];
      dnsConfig["fallback-filter"] = {
        geoip: true,
        "geoip-code": "CN",
        ipcidr: ["240.0.0.0/4"],
      };
    }

    return dnsConfig;
  }

  function buildDnsSummary(dnsConfig, options = null, rulePreset = "minimal") {
    const opts = _isPlainObject(options) ? options : {};
    const dnsMode = dnsConfig["enhanced-mode"] || "fake-ip";
    const enableIpv6 = Boolean(dnsConfig.ipv6);
    const strictIpDns = Boolean(opts.strict_ip_dns);
    const blockWebrtc = Boolean(opts.block_webrtc);
    const blockQuic = Boolean(opts.block_quic);
    const enableTun = Boolean(opts.enable_tun);
    const fakeIpFilterList = Array.isArray(dnsConfig["fake-ip-filter"]) ? dnsConfig["fake-ip-filter"] : [];

    const checks = [
      {
        id: "dns-split",
        label: "DNS 分流与防卡死",
        status: "ok",
        detail: "已开启 respect-rules、#DIRECT 直连防回环、cn-ip,no-resolve、prefer-h3: false 及 TCP keep-alive",
      },
      {
        id: "strict-ip-dns",
        label: "纯 IP 加密 DNS",
        status: strictIpDns ? "ok" : "warn",
        detail: strictIpDns
          ? "已使用纯 IP DoH (223.5.5.5 / 1.12.12.12)，消除域名明文引导泄露"
          : "当前使用域名 DoH，建议开启纯 IP 加密 DNS 以避免引导期明文解析",
      },
      {
        id: "ipv6",
        label: "IPv6 防泄露与防卡顿",
        status: !enableIpv6 ? "ok" : "warn",
        detail: !enableIpv6
          ? "已关闭 IPv6，避免双栈 AAAA 卡顿及无 IPv6 节点时的真实 IPv6 泄露"
          : "已开启 IPv6；若机场节点不支持 IPv6，可能导致网页卡死或真实 IPv6 泄露",
      },
      {
        id: "webrtc",
        label: "WebRTC STUN 防泄露",
        status: blockWebrtc ? "ok" : "warn",
        detail: blockWebrtc
          ? "已拦截 UDP/TCP 3478/5349/19302 及 STUN 域名探测"
          : "未开启 WebRTC 拦截，浏览器可能通过 STUN 探测暴露本机真实 IP",
      },
      {
        id: "quic",
        label: "QUIC (UDP 443) 拦截",
        status: blockQuic ? "ok" : "info",
        detail: blockQuic
          ? "已拦截 UDP 443，强制回退 TCP/TLS 以减少运营商 UDP 限速导致的卡死"
          : "未禁用 QUIC；若浏览器加载缓慢或频繁卡死，建议开启禁用 QUIC",
      },
      {
        id: "tun",
        label: "TUN 全局接管",
        status: enableTun ? "ok" : "info",
        detail: enableTun
          ? "已开启 TUN + strict-route，防止流量绕过代理从物理网卡直出泄露"
          : "未开启 TUN 模式（当前依赖系统代理），部分不走系统代理的应用可能直连泄露",
      },
      {
        id: "fake-ip-filter",
        label: "Fake-IP 过滤",
        status: dnsMode === "redir-host" ? "info" : fakeIpFilterList.length > 0 ? "ok" : "warn",
        detail:
          dnsMode === "redir-host"
            ? "当前为 Redir-Host 模式，未使用 Fake-IP（适合网络连通性排查）"
            : fakeIpFilterList.length > 0
              ? `已启用 ${fakeIpFilterList.length} 条 Fake-IP 过滤规则（含系统连通性检测域名）`
              : "未开启 Fake-IP 过滤，部分系统连通性检测或本地服务可能异常",
      },
    ];

    return {
      rule_preset: rulePreset,
      enhanced_mode: dnsMode,
      ipv6: enableIpv6,
      respect_rules: Boolean(dnsConfig["respect-rules"]),
      prefer_h3: Boolean(dnsConfig["prefer-h3"]),
      cache_algorithm: dnsConfig["cache-algorithm"] || "arc",
      fake_ip_range: dnsConfig["fake-ip-range"] || null,
      fake_ip_filter_count: fakeIpFilterList.length,
      default_nameserver: [...(dnsConfig["default-nameserver"] || [])],
      proxy_server_nameserver: [...(dnsConfig["proxy-server-nameserver"] || [])],
      direct_nameserver: [...(dnsConfig["direct-nameserver"] || [])],
      nameserver: [...(dnsConfig.nameserver || [])],
      nameserver_policy: dnsConfig["nameserver-policy"] || {},
      checks,
      dns_yaml: dumpYaml({ dns: dnsConfig }),
    };
  }

  function generateFlclashYaml(nodes, mirror = "jsdelivr", chainConfig = null, options = null) {
    if (!nodes || !nodes.length) {
      throw new Error("No valid nodes to generate FlClash YAML");
    }

    const opts = _isPlainObject(options) ? options : {};
    const rulePreset = ["minimal", "standard", "global"].includes(opts.rule_preset)
      ? opts.rule_preset
      : "minimal";
    const enableRegionGroups = Boolean(opts.enable_region_groups);
    const enableFallback = Boolean(opts.enable_fallback);
    const enableSniffer = Boolean(opts.enable_sniffer);
    const enableTun = Boolean(opts.enable_tun);
    const enableIpv6 = Boolean(opts.enable_ipv6);
    const enableRealityMlkem768 = Boolean(opts.enable_reality_mlkem768);
    const blockQuic = Boolean(opts.block_quic);
    const blockWebrtc = Boolean(opts.block_webrtc);
    const customRules = _parseCustomRules(opts.custom_rules);

    const baseUrl = _getMirrorBaseUrl(mirror);
    const nodeNames = nodes.map((n) => n.name);
    const chainInfo = buildChainProxiesAndGroups(nodes, chainConfig);
    const rawProxies = [...nodes, ...chainInfo.proxies];
    const allProxies = enableRealityMlkem768
      ? rawProxies.map((p) => {
          if (_isPlainObject(p["reality-opts"])) {
            return {
              ...p,
              "reality-opts": {
                ...p["reality-opts"],
                "support-x25519mlkem768": true,
              },
            };
          }
          return p;
        })
      : rawProxies;

    const regionGroups = [];
    if (enableRegionGroups) {
      const regionBuckets = new Map();
      for (const node of nodes) {
        const region = detectNodeRegion(node.name);
        if (!region) continue;
        if (!regionBuckets.has(region.groupName)) {
          regionBuckets.set(region.groupName, { order: region.order, proxies: [] });
        }
        regionBuckets.get(region.groupName).proxies.push(node.name);
      }
      const sortedEntries = Array.from(regionBuckets.entries()).sort((a, b) => a[1].order - b[1].order);
      for (const [groupName, bucket] of sortedEntries) {
        regionGroups.push({
          name: groupName,
          type: "url-test",
          proxies: bucket.proxies,
          url: "https://www.gstatic.com/generate_204",
          interval: 300,
          tolerance: 50,
          lazy: true,
        });
      }
    }
    const regionGroupNames = regionGroups.map((g) => g.name);
    const fallbackGroupNames = enableFallback ? ["故障转移"] : [];
    const chainLandingNodes = new Set(chainInfo.summaries.map((s) => s.exit_node));
    const selectableNodeNames = chainLandingNodes.size
      ? nodeNames.filter((n) => !chainLandingNodes.has(n))
      : nodeNames;

    let proxyGroups;
    if (chainInfo.chain_exit_names.length) {
      const selectProxies = chainInfo.default_route
        ? ["链式代理", ...regionGroupNames, ...fallbackGroupNames, ...selectableNodeNames, "DIRECT"]
        : [...regionGroupNames, ...fallbackGroupNames, ...selectableNodeNames, "链式代理", "DIRECT"];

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
    } else {
      proxyGroups = [
        {
          name: "节点选择",
          type: "select",
          proxies: [...regionGroupNames, ...fallbackGroupNames, ...nodeNames, "DIRECT"],
        },
      ];
    }

    if (enableFallback) {
      proxyGroups.push({
        name: "故障转移",
        type: "fallback",
        proxies: nodeNames,
        url: "https://www.gstatic.com/generate_204",
        interval: 300,
        lazy: true,
      });
    }

    if (rulePreset === "standard") {
      const serviceSelectProxies = ["节点选择", ...regionGroupNames, ...selectableNodeNames, "DIRECT"];
      proxyGroups.push(
        {
          name: "AI 服务",
          type: "select",
          proxies: serviceSelectProxies,
        },
        {
          name: "流媒体",
          type: "select",
          proxies: serviceSelectProxies,
        },
        {
          name: "Telegram",
          type: "select",
          proxies: serviceSelectProxies,
        },
        {
          name: "广告拦截",
          type: "select",
          proxies: ["REJECT", "DIRECT"],
        }
      );
    }

    if (regionGroups.length) {
      proxyGroups.push(...regionGroups);
    }

    const dnsConfig = buildDnsConfig(rulePreset, opts);

    const ruleProviders = {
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
    };

    if (rulePreset !== "global") {
      ruleProviders["cn-domain"] = {
        type: "http",
        behavior: "domain",
        format: "mrs",
        url: `${baseUrl}/geosite/cn.mrs`,
        path: "./ruleset/cn-domain.mrs",
        interval: 86400,
      };
      ruleProviders["cn-ip"] = {
        type: "http",
        behavior: "ipcidr",
        format: "mrs",
        url: `${baseUrl}/geoip/cn.mrs`,
        path: "./ruleset/cn-ip.mrs",
        interval: 86400,
      };
    }

    if (rulePreset === "standard") {
      ruleProviders.ads = {
        type: "http",
        behavior: "domain",
        format: "mrs",
        url: `${baseUrl}/geosite/category-ads-all.mrs`,
        path: "./ruleset/ads.mrs",
        interval: 86400,
      };
      ruleProviders.ai = {
        type: "http",
        behavior: "domain",
        format: "mrs",
        url: `${baseUrl}/geosite/category-ai-!cn.mrs`,
        path: "./ruleset/ai.mrs",
        interval: 86400,
      };
      ruleProviders.youtube = {
        type: "http",
        behavior: "domain",
        format: "mrs",
        url: `${baseUrl}/geosite/youtube.mrs`,
        path: "./ruleset/youtube.mrs",
        interval: 86400,
      };
      ruleProviders.netflix = {
        type: "http",
        behavior: "domain",
        format: "mrs",
        url: `${baseUrl}/geosite/netflix.mrs`,
        path: "./ruleset/netflix.mrs",
        interval: 86400,
      };
      ruleProviders.disney = {
        type: "http",
        behavior: "domain",
        format: "mrs",
        url: `${baseUrl}/geosite/disney.mrs`,
        path: "./ruleset/disney.mrs",
        interval: 86400,
      };
      ruleProviders["telegram-domain"] = {
        type: "http",
        behavior: "domain",
        format: "mrs",
        url: `${baseUrl}/geosite/telegram.mrs`,
        path: "./ruleset/telegram-domain.mrs",
        interval: 86400,
      };
      ruleProviders["telegram-ip"] = {
        type: "http",
        behavior: "ipcidr",
        format: "mrs",
        url: `${baseUrl}/geoip/telegram.mrs`,
        path: "./ruleset/telegram-ip.mrs",
        interval: 86400,
      };
      ruleProviders.google = {
        type: "http",
        behavior: "domain",
        format: "mrs",
        url: `${baseUrl}/geosite/google.mrs`,
        path: "./ruleset/google.mrs",
        interval: 86400,
      };
      ruleProviders.github = {
        type: "http",
        behavior: "domain",
        format: "mrs",
        url: `${baseUrl}/geosite/github.mrs`,
        path: "./ruleset/github.mrs",
        interval: 86400,
      };
    }

    const rules = [
      "RULE-SET,private-domain,DIRECT",
      "RULE-SET,private-ip,DIRECT,no-resolve",
      ...customRules,
    ];
    if (blockQuic) {
      rules.push("AND,((NETWORK,UDP),(DST-PORT,443)),REJECT");
    }
    if (blockWebrtc) {
      rules.push(
        "AND,((NETWORK,UDP),(DST-PORT,3478)),REJECT",
        "AND,((NETWORK,UDP),(DST-PORT,5349)),REJECT",
        "AND,((NETWORK,UDP),(DST-PORT,19302)),REJECT",
        "AND,((NETWORK,TCP),(DST-PORT,3478)),REJECT",
        "AND,((NETWORK,TCP),(DST-PORT,5349)),REJECT",
        "DOMAIN-KEYWORD,stun,REJECT"
      );
    }
    if (rulePreset === "standard") {
      rules.push(
        "RULE-SET,ads,广告拦截",
        "RULE-SET,ai,AI 服务",
        "RULE-SET,youtube,流媒体",
        "RULE-SET,netflix,流媒体",
        "RULE-SET,disney,流媒体",
        "RULE-SET,telegram-domain,Telegram",
        "RULE-SET,telegram-ip,Telegram,no-resolve",
        "RULE-SET,google,节点选择",
        "RULE-SET,github,节点选择",
        "RULE-SET,cn-domain,DIRECT",
        "RULE-SET,cn-ip,DIRECT,no-resolve"
      );
    } else if (rulePreset === "minimal") {
      rules.push(
        "RULE-SET,cn-domain,DIRECT",
        "RULE-SET,cn-ip,DIRECT,no-resolve"
      );
    }
    rules.push("MATCH,节点选择");

    const config = {
      "mixed-port": 7890,
      "allow-lan": false,
      mode: "rule",
      "log-level": "info",
      ipv6: enableIpv6,
      "unified-delay": true,
      "tcp-concurrent": true,
      "keep-alive-idle": 15,
      "keep-alive-interval": 15,
      "find-process-mode": "strict",
    };

    if (enableSniffer) {
      config.profile = {
        "store-selected": true,
        "store-fake-ip": true,
      };
      config.sniffer = {
        enable: true,
        "force-dns-mapping": true,
        "parse-pure-ip": true,
        "override-destination": true,
        sniff: {
          HTTP: { ports: [80, "8080-8880"], "override-destination": true },
          TLS: { ports: [443, 8443] },
          QUIC: { ports: [443, 8443] },
        },
        "skip-domain": ["localhost", "*.local", "*.lan"],
      };
    }

    if (enableTun) {
      config.tun = {
        enable: true,
        stack: "mixed",
        "auto-route": true,
        "strict-route": true,
        "auto-detect-interface": true,
        "dns-hijack": ["any:53", "tcp://any:53"],
      };
    }

    config.dns = dnsConfig;
    config.proxies = allProxies;
    config["proxy-groups"] = proxyGroups;
    config["rule-providers"] = ruleProviders;
    config.rules = rules;

    return dumpYaml(config);
  }

  function generateStandardSub(rawUris) {
    return b64EncodeStr(rawUris.join("\n"));
  }

  function convertLinks(linksText, mirror = "jsdelivr", chainConfig = null, options = null) {
    const safeMirror = mirror === "github" ? "github" : mirror === "fastly" ? "fastly" : "jsdelivr";
    const parsed = parseLinks(linksText);
    const errors = parsed.errors;

    if (!parsed.nodes.length) {
      return {
        ok: false,
        error: "未能解析出任何有效节点",
        errors,
      };
    }

    let nodes = parsed.nodes;
    let rawUris = parsed.raw_uris;
    let filteredCount = 0;
    let processWarnings = [];

    if (_isPlainObject(options)) {
      const processed = processNodes(nodes, rawUris, options);
      nodes = processed.nodes;
      rawUris = processed.raw_uris;
      filteredCount = processed.filtered_count;
      processWarnings = processed.warnings;
    }

    if (!nodes.length) {
      return {
        ok: false,
        error: "过滤后无剩余有效节点",
        errors,
      };
    }

    const protocolStats = {};
    for (const node of nodes) {
      const t = node.type || "unknown";
      protocolStats[t] = (protocolStats[t] || 0) + 1;
    }

    const opts = _isPlainObject(options) ? options : {};
    const rulePreset = ["minimal", "standard", "global"].includes(opts.rule_preset)
      ? opts.rule_preset
      : "minimal";
    const chainInfo = buildChainProxiesAndGroups(nodes, chainConfig);
    const normalizedChain = chainInfo.normalized_config;
    const flclashYaml = generateFlclashYaml(nodes, safeMirror, normalizedChain, opts);
    const proxiesYaml = generateProxiesYaml(nodes, normalizedChain);
    const dnsConfig = buildDnsConfig(rulePreset, opts);
    const dnsSummary = buildDnsSummary(dnsConfig, opts, rulePreset);
    const base64Sub = rawUris.length ? generateStandardSub(rawUris) : "";
    const rawSub = rawUris.length ? rawUris.join("\n") : "";

    return {
      ok: true,
      input_format: parsed.input_format || "links",
      nodes: nodes.map(summarizeNode),
      raw_nodes: nodes,
      filtered_count: filteredCount,
      protocol_stats: protocolStats,
      process_warnings: processWarnings,
      chains: chainInfo.summaries,
      chain_warnings: chainInfo.warnings,
      dns_summary: dnsSummary,
      dns_yaml: dnsSummary.dns_yaml,
      flclash_yaml: flclashYaml,
      proxies_yaml: proxiesYaml,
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
    parseJuicity,
    parseClashProxiesYaml,
    parseLinks,
    summarizeNode,
    detectNodeRegion,
    processNodes,
    normalizeChainConfig,
    buildChainProxiesAndGroups,
    generateProxiesYaml,
    generateFlclashYaml,
    buildDnsSummary,
    generateStandardSub,
    convertLinks,
  };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
  root.Sub2FlClash = api;
})(typeof globalThis !== "undefined" ? globalThis : window);
