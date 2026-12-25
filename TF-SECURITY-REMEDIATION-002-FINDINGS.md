# Результаты Trivy по компонентам

Список совпадает для amd64 и arm64. Terraform CLI входит в оба образа, local и random только в стандартный, kubernetes только в TF-014. Одна строка на находку в компоненте. Версии исправлений относятся к внутренним библиотекам. Названия из базы Trivy приведены в оригинале.

## CRITICAL

Компонент | ID | Пакет | Версия | Исправление | Описание
---|---|---|---|---|---
kubernetes | GHSA-r277-6w6q-xmqw | github.com/getkin/kin-openapi | v0.111.0 | 0.144.0 | kin-openapi: ValidationHandler.Load() Fail-Open Authentication Bypass via NoopAuthenticationFunc Default

## HIGH

Компонент | ID | Пакет | Версия | Исправление | Описание
---|---|---|---|---|---
kubernetes | CVE-2025-30153 | github.com/getkin/kin-openapi | v0.111.0 | 0.131.0 | github.com/getkin/kin-openapi/openapi3filter: Improper Handling of Highly Compressed Data (Data Amplification) in github.com/getkin/kin-openapi/openapi3filter
kubernetes | CVE-2026-100349 | github.com/getkin/kin-openapi | v0.111.0 | 0.146.0 | github.com/getkin/kin-openapi: kin-openapi: Denial of Service via nil pointer dereference in response validation
kubernetes | CVE-2026-100352 | github.com/getkin/kin-openapi | v0.111.0 | 0.148.0 | github.com/getkin/kin-openapi: kin-openapi: Denial of Service via improper handling of non-finite numeric values
kubernetes | CVE-2026-100354 | github.com/getkin/kin-openapi | v0.111.0 | 0.149.0 | github.com/getkin/kin-openapi: kin-openapi: Denial of Service via unbounded recursion during schema validation
kubernetes | CVE-2026-111943 | stdlib | v1.26.3 | 1.26.10, 1.27.3 | crypto/x509: golang: crypto/x509: Man-in-the-middle attacks via untrusted intermediate certificates
kubernetes | CVE-2026-27145 | stdlib | v1.26.3 | 1.25.11, 1.26.4 | crypto/x509: golang: golang crypto/x509: Denial of Service via excessive processing of DNS SAN entries
kubernetes | CVE-2026-33818 | stdlib | v1.26.3 | 1.25.13, 1.26.6, 1.27.0-rc.3 | encoding/asn1: golang: Go encoding/asn1: Denial of Service via excessive recursion in Unmarshal
kubernetes | CVE-2026-39821 | stdlib | v1.26.3 | 1.25.13, 1.26.6, 1.27.0-rc.3 | golang.org/x/net/idna: golang: net/http: golang.org/x/net/idna: Privilege escalation via incorrect Punycode label processing
kubernetes | CVE-2026-39822 | stdlib | v1.26.3 | 1.25.12, 1.26.5, 1.27.0-rc.2 | golang: Go os.Root: Symlink following vulnerability allows directory traversal
kubernetes | CVE-2026-42504 | stdlib | v1.26.3 | 1.25.11, 1.26.4 | mime: golang: Golang MIME: Denial of Service via maliciously-crafted MIME header
kubernetes | CVE-2026-46600 | stdlib | v1.26.3 | 1.26.6, 1.27.0-rc.3 | golang.org/x/net/dns/dnsmessage: golang.org/x/net/dns/dnsmessage: Denial of Service via invalid DNS record parsing
kubernetes | CVE-2026-56853 | stdlib | v1.26.3 | 1.25.13, 1.26.6, 1.27.0-rc.3 | net/http: golang: Go net/http: Unencrypted HTTP/2 connections vulnerable to Denial of Service
kubernetes | CVE-2026-56858 | stdlib | v1.26.3 | 1.25.13, 1.26.6, 1.27.0-rc.3 | html/template: golang: Go html/template: Cross-Site Scripting via pathological input
kubernetes | CVE-2026-56859 | stdlib | v1.26.3 | 1.25.13, 1.26.6, 1.27.0-rc.3 | encoding/xml: golang: Go: Denial of Service via XML decoding recursion depth issue
kubernetes | CVE-2026-56860 | stdlib | v1.26.3 | 1.25.13, 1.26.6, 1.27.0-rc.3 | net/url: golang: golang net/url: Denial of Service from quadratic complexity in path resolution
kubernetes | CVE-2026-56862 | stdlib | v1.26.3 | 1.25.13, 1.26.6, 1.27.0-rc.3 | crypto/tls: golang: Golang crypto/tls: Denial of Service via indefinite KeyUpdate messages
kubernetes | CVE-2026-56864 | golang.org/x/mod | v0.38.0 | 0.40.0 | golang.org/x/mod/sumdb: golang.org/x/mod/sumdb: Integrity bypass via malicious GOSUMDB
kubernetes | CVE-2026-56865 | golang.org/x/mod | v0.38.0 | 0.40.0 | golang.org/x/mod/sumdb/tlog: golang.org/x/mod/sumdb/tlog: Supply chain compromise via transparency log tile verification bypass
kubernetes | CVE-2026-76905 | github.com/getkin/kin-openapi | v0.111.0 | 0.141.0 | github.com/getkin/kin-openapi: kin-openapi: Denial of Service via malformed multipart/form-data body
kubernetes | CVE-2026-78661 | golang.org/x/net | v0.58.0 | 0.62.0 | golang.org/x/net/html: golang.org/x/net/html: Denial of Service via crafted HTML input
kubernetes | CVE-2026-78667 | stdlib | v1.26.3 | 1.26.9, 1.27.2 | net/http: golang: golang: Denial of Service via crafted HTTP Range headers
kubernetes | CVE-2026-78669 | golang.org/x/net | v0.58.0 | 0.60.0 | net/http: net/http/internal/http2: golang.org/x/net/http2: net/http: Denial of Service via excessive HTTP/2 SETTINGS frames
kubernetes | CVE-2026-78669 | stdlib | v1.26.3 | 1.26.9, 1.27.2 | net/http: net/http/internal/http2: golang.org/x/net/http2: net/http: Denial of Service via excessive HTTP/2 SETTINGS frames
kubernetes | CVE-2026-97031 | stdlib | v1.26.3 | 1.26.9, 1.27.2 | crypto/tls: golang: crypto/tls: Denial of Service via multiple ECH outer extension references
kubernetes | CVE-2026-97044 | golang.org/x/net | v0.58.0 | 0.64.0 | net/http: golang: golang: Denial of Service via unrestricted DNS label length in Unicode hostname conversion
kubernetes | CVE-2026-97044 | stdlib | v1.26.3 | 1.26.12, 1.27.5 | net/http: golang: golang: Denial of Service via unrestricted DNS label length in Unicode hostname conversion
kubernetes | CVE-2026-97048 | stdlib | v1.26.3 | 1.26.12, 1.27.5 | A maliciously-crafted Content-Type or Content-Disposition header could ...
kubernetes | CVE-2026-97049 | stdlib | v1.26.3 | 1.26.12, 1.27.5 | A Content-Disposition header containing a small field and/or file name ...
kubernetes | CVE-2026-97053 | stdlib | v1.26.3 | 1.26.12, 1.27.5 | Under certain circumstances, an HTTPS proxy could observe the content  ...
local | CVE-2026-111943 | stdlib | v1.26.8 | 1.26.10, 1.27.3 | crypto/x509: golang: crypto/x509: Man-in-the-middle attacks via untrusted intermediate certificates
local | CVE-2026-78661 | golang.org/x/net | v0.58.0 | 0.62.0 | golang.org/x/net/html: golang.org/x/net/html: Denial of Service via crafted HTML input
local | CVE-2026-78667 | stdlib | v1.26.8 | 1.26.9, 1.27.2 | net/http: golang: golang: Denial of Service via crafted HTTP Range headers
local | CVE-2026-78669 | golang.org/x/net | v0.58.0 | 0.60.0 | net/http: net/http/internal/http2: golang.org/x/net/http2: net/http: Denial of Service via excessive HTTP/2 SETTINGS frames
local | CVE-2026-78669 | stdlib | v1.26.8 | 1.26.9, 1.27.2 | net/http: net/http/internal/http2: golang.org/x/net/http2: net/http: Denial of Service via excessive HTTP/2 SETTINGS frames
local | CVE-2026-97031 | stdlib | v1.26.8 | 1.26.9, 1.27.2 | crypto/tls: golang: crypto/tls: Denial of Service via multiple ECH outer extension references
local | CVE-2026-97044 | golang.org/x/net | v0.58.0 | 0.64.0 | net/http: golang: golang: Denial of Service via unrestricted DNS label length in Unicode hostname conversion
local | CVE-2026-97044 | stdlib | v1.26.8 | 1.26.12, 1.27.5 | net/http: golang: golang: Denial of Service via unrestricted DNS label length in Unicode hostname conversion
local | CVE-2026-97048 | stdlib | v1.26.8 | 1.26.12, 1.27.5 | A maliciously-crafted Content-Type or Content-Disposition header could ...
local | CVE-2026-97049 | stdlib | v1.26.8 | 1.26.12, 1.27.5 | A Content-Disposition header containing a small field and/or file name ...
local | CVE-2026-97053 | stdlib | v1.26.8 | 1.26.12, 1.27.5 | Under certain circumstances, an HTTPS proxy could observe the content  ...
random | CVE-2026-111943 | stdlib | v1.26.8 | 1.26.10, 1.27.3 | crypto/x509: golang: crypto/x509: Man-in-the-middle attacks via untrusted intermediate certificates
random | CVE-2026-78661 | golang.org/x/net | v0.58.0 | 0.62.0 | golang.org/x/net/html: golang.org/x/net/html: Denial of Service via crafted HTML input
random | CVE-2026-78667 | stdlib | v1.26.8 | 1.26.9, 1.27.2 | net/http: golang: golang: Denial of Service via crafted HTTP Range headers
random | CVE-2026-78669 | golang.org/x/net | v0.58.0 | 0.60.0 | net/http: net/http/internal/http2: golang.org/x/net/http2: net/http: Denial of Service via excessive HTTP/2 SETTINGS frames
random | CVE-2026-78669 | stdlib | v1.26.8 | 1.26.9, 1.27.2 | net/http: net/http/internal/http2: golang.org/x/net/http2: net/http: Denial of Service via excessive HTTP/2 SETTINGS frames
random | CVE-2026-97031 | stdlib | v1.26.8 | 1.26.9, 1.27.2 | crypto/tls: golang: crypto/tls: Denial of Service via multiple ECH outer extension references
random | CVE-2026-97044 | golang.org/x/net | v0.58.0 | 0.64.0 | net/http: golang: golang: Denial of Service via unrestricted DNS label length in Unicode hostname conversion
random | CVE-2026-97044 | stdlib | v1.26.8 | 1.26.12, 1.27.5 | net/http: golang: golang: Denial of Service via unrestricted DNS label length in Unicode hostname conversion
random | CVE-2026-97048 | stdlib | v1.26.8 | 1.26.12, 1.27.5 | A maliciously-crafted Content-Type or Content-Disposition header could ...
random | CVE-2026-97049 | stdlib | v1.26.8 | 1.26.12, 1.27.5 | A Content-Disposition header containing a small field and/or file name ...
random | CVE-2026-97053 | stdlib | v1.26.8 | 1.26.12, 1.27.5 | Under certain circumstances, an HTTPS proxy could observe the content  ...
terraform | CVE-2026-97044 | golang.org/x/net | v0.62.0 | 0.64.0 | net/http: golang: golang: Denial of Service via unrestricted DNS label length in Unicode hostname conversion
terraform | CVE-2026-97044 | stdlib | v1.26.11 | 1.26.12, 1.27.5 | net/http: golang: golang: Denial of Service via unrestricted DNS label length in Unicode hostname conversion
terraform | CVE-2026-97048 | stdlib | v1.26.11 | 1.26.12, 1.27.5 | A maliciously-crafted Content-Type or Content-Disposition header could ...
terraform | CVE-2026-97049 | stdlib | v1.26.11 | 1.26.12, 1.27.5 | A Content-Disposition header containing a small field and/or file name ...
terraform | CVE-2026-97053 | stdlib | v1.26.11 | 1.26.12, 1.27.5 | Under certain circumstances, an HTTPS proxy could observe the content  ...

## MEDIUM

Компонент | ID | Пакет | Версия | Исправление | Описание
---|---|---|---|---|---
kubernetes | CVE-2026-100347 | github.com/getkin/kin-openapi | v0.111.0 | 0.145.0 | github.com/getkin/kin-openapi: kin-openapi: Denial of Service via unsupported HTTP methods on static paths
kubernetes | CVE-2026-100348 | github.com/getkin/kin-openapi | v0.111.0 | 0.145.0 | github.com/getkin/kin-openapi: kin-openapi: Denial of Service via self-referential schema definitions
kubernetes | CVE-2026-42505 | stdlib | v1.26.3 | 1.25.12, 1.26.5, 1.27.0-rc.2 | crypto/tls: golang: Go crypto/tls: Information disclosure in Encrypted Client Hello
kubernetes | CVE-2026-42507 | stdlib | v1.26.3 | 1.25.11, 1.26.4 | net/textproto: golang: Golang net/textproto: Misleading error messages via input injection
kubernetes | CVE-2026-56866 | stdlib | v1.26.3 | 1.26.9, 1.27.2 | net/http: golang: golang: Cross-user response poisoning via desynchronized HTTP CONNECT connections
kubernetes | CVE-2026-73502 | github.com/getkin/kin-openapi | v0.111.0 | 0.144.0 | github.com/getkin/kin-openapi: kin-openapi: Denial of Service via unauthenticated nil-pointer dereference
kubernetes | CVE-2026-78659 | golang.org/x/net | v0.58.0 | 0.60.0 | net/http: golang.org/x/net/http2: golang: net/http: Denial of Service via HTTP/2 trailer header memory exhaustion
kubernetes | CVE-2026-78659 | stdlib | v1.26.3 | 1.26.9, 1.27.2 | net/http: golang.org/x/net/http2: golang: net/http: Denial of Service via HTTP/2 trailer header memory exhaustion
kubernetes | CVE-2026-78660 | golang.org/x/net | v0.58.0 | 0.60.0 | net/http: golang: golang.org/x/net/http2: net/http: HTTP response smuggling via malformed HTTP/2 framing headers
kubernetes | CVE-2026-78660 | stdlib | v1.26.3 | 1.26.9, 1.27.2 | net/http: golang: golang.org/x/net/http2: net/http: HTTP response smuggling via malformed HTTP/2 framing headers
kubernetes | CVE-2026-78663 | golang.org/x/net | v0.58.0 | 0.60.0 | net/http: net/http/internal/http2: golang: golang.org/x/net/http2: golang: flow control limit bypass via double refund in HTTP/2 server
kubernetes | CVE-2026-78663 | stdlib | v1.26.3 | 1.26.9, 1.27.2 | net/http: net/http/internal/http2: golang: golang.org/x/net/http2: golang: flow control limit bypass via double refund in HTTP/2 server
kubernetes | CVE-2026-94439 | stdlib | v1.26.3 | 1.26.9, 1.27.2 | net/http: golang: net/http: HTTP request smuggling via improper handling of HTTP/1 CONNECT responses
kubernetes | CVE-2026-94440 | stdlib | v1.26.3 | 1.26.9, 1.27.2 | net/textproto: mime/multipart: golang: golang: Denial of Service via memory limit bypass in multipart form parsing
kubernetes | CVE-2026-94448 | stdlib | v1.26.3 | 1.26.9, 1.27.2 | html/template: golang: golang: cross-site scripting via consecutive expressions in JavaScript template literals
kubernetes | CVE-2026-97030 | stdlib | v1.26.3 | 1.26.9, 1.27.2 | html/template: golang: html/template: Cross-site scripting via improper escaping of yield keyword
kubernetes | CVE-2026-97032 | golang.org/x/net | v0.58.0 | 0.60.0 | net/http: net/http/internal/http2: golang: golang.org/x/net/http2: net/http: Denial of Service via concurrent HPACK encoder modification
kubernetes | CVE-2026-97032 | stdlib | v1.26.3 | 1.26.9, 1.27.2 | net/http: net/http/internal/http2: golang: golang.org/x/net/http2: net/http: Denial of Service via concurrent HPACK encoder modification
kubernetes | CVE-2026-97045 | golang.org/x/net | v0.58.0 | 0.62.0 | golang.org/x/net/html: golang.org/x/net/html: Cross-Site Scripting via improper namespace handling during HTML rendering
kubernetes | CVE-2026-97047 | golang.org/x/net | v0.58.0 | 0.64.0 | A malicious backend returning a very large number of trailers could ca ...
kubernetes | CVE-2026-97047 | stdlib | v1.26.3 | 1.26.12, 1.27.5 | A malicious backend returning a very large number of trailers could ca ...
kubernetes | CVE-2026-97054 | stdlib | v1.26.3 | 1.26.11, 1.27.4 | net/http: golang: net/http: Denial of Service via race condition when handling oversized HTTP/1 requests
local | CVE-2026-56866 | stdlib | v1.26.8 | 1.26.9, 1.27.2 | net/http: golang: golang: Cross-user response poisoning via desynchronized HTTP CONNECT connections
local | CVE-2026-78659 | golang.org/x/net | v0.58.0 | 0.60.0 | net/http: golang.org/x/net/http2: golang: net/http: Denial of Service via HTTP/2 trailer header memory exhaustion
local | CVE-2026-78659 | stdlib | v1.26.8 | 1.26.9, 1.27.2 | net/http: golang.org/x/net/http2: golang: net/http: Denial of Service via HTTP/2 trailer header memory exhaustion
local | CVE-2026-78660 | golang.org/x/net | v0.58.0 | 0.60.0 | net/http: golang: golang.org/x/net/http2: net/http: HTTP response smuggling via malformed HTTP/2 framing headers
local | CVE-2026-78660 | stdlib | v1.26.8 | 1.26.9, 1.27.2 | net/http: golang: golang.org/x/net/http2: net/http: HTTP response smuggling via malformed HTTP/2 framing headers
local | CVE-2026-78663 | golang.org/x/net | v0.58.0 | 0.60.0 | net/http: net/http/internal/http2: golang: golang.org/x/net/http2: golang: flow control limit bypass via double refund in HTTP/2 server
local | CVE-2026-78663 | stdlib | v1.26.8 | 1.26.9, 1.27.2 | net/http: net/http/internal/http2: golang: golang.org/x/net/http2: golang: flow control limit bypass via double refund in HTTP/2 server
local | CVE-2026-94439 | stdlib | v1.26.8 | 1.26.9, 1.27.2 | net/http: golang: net/http: HTTP request smuggling via improper handling of HTTP/1 CONNECT responses
local | CVE-2026-94440 | stdlib | v1.26.8 | 1.26.9, 1.27.2 | net/textproto: mime/multipart: golang: golang: Denial of Service via memory limit bypass in multipart form parsing
local | CVE-2026-94448 | stdlib | v1.26.8 | 1.26.9, 1.27.2 | html/template: golang: golang: cross-site scripting via consecutive expressions in JavaScript template literals
local | CVE-2026-97030 | stdlib | v1.26.8 | 1.26.9, 1.27.2 | html/template: golang: html/template: Cross-site scripting via improper escaping of yield keyword
local | CVE-2026-97032 | golang.org/x/net | v0.58.0 | 0.60.0 | net/http: net/http/internal/http2: golang: golang.org/x/net/http2: net/http: Denial of Service via concurrent HPACK encoder modification
local | CVE-2026-97032 | stdlib | v1.26.8 | 1.26.9, 1.27.2 | net/http: net/http/internal/http2: golang: golang.org/x/net/http2: net/http: Denial of Service via concurrent HPACK encoder modification
local | CVE-2026-97045 | golang.org/x/net | v0.58.0 | 0.62.0 | golang.org/x/net/html: golang.org/x/net/html: Cross-Site Scripting via improper namespace handling during HTML rendering
local | CVE-2026-97047 | golang.org/x/net | v0.58.0 | 0.64.0 | A malicious backend returning a very large number of trailers could ca ...
local | CVE-2026-97047 | stdlib | v1.26.8 | 1.26.12, 1.27.5 | A malicious backend returning a very large number of trailers could ca ...
local | CVE-2026-97054 | stdlib | v1.26.8 | 1.26.11, 1.27.4 | net/http: golang: net/http: Denial of Service via race condition when handling oversized HTTP/1 requests
random | CVE-2026-56866 | stdlib | v1.26.8 | 1.26.9, 1.27.2 | net/http: golang: golang: Cross-user response poisoning via desynchronized HTTP CONNECT connections
random | CVE-2026-78659 | golang.org/x/net | v0.58.0 | 0.60.0 | net/http: golang.org/x/net/http2: golang: net/http: Denial of Service via HTTP/2 trailer header memory exhaustion
random | CVE-2026-78659 | stdlib | v1.26.8 | 1.26.9, 1.27.2 | net/http: golang.org/x/net/http2: golang: net/http: Denial of Service via HTTP/2 trailer header memory exhaustion
random | CVE-2026-78660 | golang.org/x/net | v0.58.0 | 0.60.0 | net/http: golang: golang.org/x/net/http2: net/http: HTTP response smuggling via malformed HTTP/2 framing headers
random | CVE-2026-78660 | stdlib | v1.26.8 | 1.26.9, 1.27.2 | net/http: golang: golang.org/x/net/http2: net/http: HTTP response smuggling via malformed HTTP/2 framing headers
random | CVE-2026-78663 | golang.org/x/net | v0.58.0 | 0.60.0 | net/http: net/http/internal/http2: golang: golang.org/x/net/http2: golang: flow control limit bypass via double refund in HTTP/2 server
random | CVE-2026-78663 | stdlib | v1.26.8 | 1.26.9, 1.27.2 | net/http: net/http/internal/http2: golang: golang.org/x/net/http2: golang: flow control limit bypass via double refund in HTTP/2 server
random | CVE-2026-94439 | stdlib | v1.26.8 | 1.26.9, 1.27.2 | net/http: golang: net/http: HTTP request smuggling via improper handling of HTTP/1 CONNECT responses
random | CVE-2026-94440 | stdlib | v1.26.8 | 1.26.9, 1.27.2 | net/textproto: mime/multipart: golang: golang: Denial of Service via memory limit bypass in multipart form parsing
random | CVE-2026-94448 | stdlib | v1.26.8 | 1.26.9, 1.27.2 | html/template: golang: golang: cross-site scripting via consecutive expressions in JavaScript template literals
random | CVE-2026-97030 | stdlib | v1.26.8 | 1.26.9, 1.27.2 | html/template: golang: html/template: Cross-site scripting via improper escaping of yield keyword
random | CVE-2026-97032 | golang.org/x/net | v0.58.0 | 0.60.0 | net/http: net/http/internal/http2: golang: golang.org/x/net/http2: net/http: Denial of Service via concurrent HPACK encoder modification
random | CVE-2026-97032 | stdlib | v1.26.8 | 1.26.9, 1.27.2 | net/http: net/http/internal/http2: golang: golang.org/x/net/http2: net/http: Denial of Service via concurrent HPACK encoder modification
random | CVE-2026-97045 | golang.org/x/net | v0.58.0 | 0.62.0 | golang.org/x/net/html: golang.org/x/net/html: Cross-Site Scripting via improper namespace handling during HTML rendering
random | CVE-2026-97047 | golang.org/x/net | v0.58.0 | 0.64.0 | A malicious backend returning a very large number of trailers could ca ...
random | CVE-2026-97047 | stdlib | v1.26.8 | 1.26.12, 1.27.5 | A malicious backend returning a very large number of trailers could ca ...
random | CVE-2026-97054 | stdlib | v1.26.8 | 1.26.11, 1.27.4 | net/http: golang: net/http: Denial of Service via race condition when handling oversized HTTP/1 requests
terraform | CVE-2026-97047 | golang.org/x/net | v0.62.0 | 0.64.0 | A malicious backend returning a very large number of trailers could ca ...
terraform | CVE-2026-97047 | stdlib | v1.26.11 | 1.26.12, 1.27.5 | A malicious backend returning a very large number of trailers could ca ...

## LOW

Компонент | ID | Пакет | Версия | Исправление | Описание
---|---|---|---|---|---
kubernetes | CVE-2026-56857 | stdlib | v1.26.3 | 1.26.9, 1.27.2 | os: golang: golang: Directory traversal via Windows junction handling
local | CVE-2026-56857 | stdlib | v1.26.8 | 1.26.9, 1.27.2 | os: golang: golang: Directory traversal via Windows junction handling
random | CVE-2026-56857 | stdlib | v1.26.8 | 1.26.9, 1.27.2 | os: golang: golang: Directory traversal via Windows junction handling

## UNKNOWN

Компонент | ID | Пакет | Версия | Исправление | Описание
---|---|---|---|---|---
random | GO-2026-5932 | golang.org/x/crypto | v0.56.0 | 0.58.1-0.20261009181718-2f1f834330b2 | The golang.org/x/crypto/openpgp package is unmaintained, unsafe by design, and has known security issues
terraform | GO-2026-5932 | golang.org/x/crypto | v0.58.0 | 0.58.1-0.20261009181718-2f1f834330b2 | The golang.org/x/crypto/openpgp package is unmaintained, unsafe by design, and has known security issues
