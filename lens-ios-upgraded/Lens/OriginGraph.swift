import Foundation

/// Represents the full origin-attribution chain for a downloaded file or live network request,
/// solving blind `blob:` downloads and untraceable bundle-initiated requests.
struct OriginTraceRecord: Codable, Identifiable, Equatable {
    var id: String
    var kind: String                 // fetch | XHR | blob | download | wasm | media | script | websocket
    var targetURL: String            // Final or requested resource URL (or blob:...)
    var resolvedSourceURL: String    // Upstream network URL if target was a blob: or redirect
    var initiatorScript: String      // Script URL from stack trace that triggered the request
    var initiatorFunction: String    // Function name from JS stack
    var initiatorLine: Int?          // Line number in initiator script
    var initiatorColumn: Int?        // Column number in initiator script
    var pageURL: String              // Page where request originated
    var method: String
    var contentType: String
    var cdnProvider: String          // Detected CDN / Edge or Origin Host
    var serverHeader: String
    var redirectChain: [String]
    var bytes: Int64?
    var status: Int?
    var timestamp: Double
}

struct OriginHostGroup: Identifiable {
    var id: String { host }
    let host: String
    let cdn: String
    let count: Int
    let totalBytes: Int64
    let items: [OriginTraceRecord]
}

enum OriginGraph {
    static func detectCDN(headers: [AnyHashable: Any], url: URL?) -> String {
        var normalized: [String: String] = [:]
        for (k, v) in headers {
            if let key = k as? String, let val = v as? String {
                normalized[key.lowercased()] = val
            }
        }
        if normalized["cf-ray"] != nil || normalized["server"]?.lowercased().contains("cloudflare") == true {
            return "Cloudflare"
        }
        if normalized["x-amz-cf-id"] != nil || normalized["x-amz-cf-pop"] != nil ||
            normalized["via"]?.lowercased().contains("cloudfront") == true {
            return "AWS CloudFront"
        }
        if normalized["x-served-by"]?.lowercased().contains("cache") == true ||
            normalized["fastly-debug-digest"] != nil ||
            normalized["x-fastly-request-id"] != nil {
            return "Fastly"
        }
        if normalized["x-akamai-transformed"] != nil || normalized["server"]?.lowercased().contains("akamai") == true {
            return "Akamai"
        }
        if normalized["x-goog-generation"] != nil || normalized["via"]?.lowercased().contains("google") == true {
            return "Google Cloud CDN"
        }
        if normalized["server"]?.lowercased().contains("bunnycdn") == true {
            return "BunnyCDN"
        }
        if let host = url?.host?.lowercased() {
            if host.contains("telesco.pe") || host.contains("telegram.org") || host.contains("cdn-telegram") {
                return "Telegram CDN"
            }
            if host.contains("cloudfront.net") { return "AWS CloudFront" }
            if host.contains("akamaized.net") { return "Akamai" }
            if host.contains("fastly.net") { return "Fastly" }
            if host.contains("jsdelivr.net") { return "jsDelivr" }
            if host.contains("unpkg.com") { return "unpkg" }
        }
        if let server = normalized["server"], !server.isEmpty {
            return "Origin (\(server.prefix(24)))"
        }
        return "Origin Server"
    }

    static func parseTracePayload(_ json: String) -> [OriginTraceRecord] {
        guard let data = json.data(using: .utf8),
              let raw = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
              let rows = raw["origins"] as? [[String: Any]] else {
            return []
        }
        return rows.compactMap { row in
            guard let id = row["id"] as? String else { return nil }
            let target = (row["targetURL"] as? String) ?? ""
            let resolved = (row["resolvedSourceURL"] as? String) ?? ""
            let parsedURL = URL(string: resolved.isEmpty ? target : resolved)
            let cdn = (row["cdnProvider"] as? String).flatMap { $0.isEmpty ? nil : $0 }
                ?? detectCDN(headers: [:], url: parsedURL)
            return OriginTraceRecord(
                id: id,
                kind: (row["kind"] as? String) ?? "fetch",
                targetURL: target,
                resolvedSourceURL: resolved,
                initiatorScript: (row["initiatorScript"] as? String) ?? "",
                initiatorFunction: (row["initiatorFunction"] as? String) ?? "",
                initiatorLine: row["initiatorLine"] as? Int,
                initiatorColumn: row["initiatorColumn"] as? Int,
                pageURL: (row["pageURL"] as? String) ?? "",
                method: (row["method"] as? String) ?? "GET",
                contentType: (row["contentType"] as? String) ?? "",
                cdnProvider: cdn,
                serverHeader: (row["serverHeader"] as? String) ?? "",
                redirectChain: (row["redirectChain"] as? [String]) ?? [],
                bytes: (row["bytes"] as? NSNumber)?.int64Value,
                status: row["status"] as? Int,
                timestamp: (row["timestamp"] as? Double) ?? 0
            )
        }
    }

    static func groupBySourceHost(_ records: [OriginTraceRecord]) -> [OriginHostGroup] {
        let grouped = Dictionary(grouping: records) { record -> String in
            let primary = record.resolvedSourceURL.isEmpty ? record.targetURL : record.resolvedSourceURL
            if let host = URL(string: primary)?.host, !host.isEmpty { return host }
            if let scriptHost = URL(string: record.initiatorScript)?.host, !scriptHost.isEmpty { return scriptHost }
            return "blob / inline"
        }
        return grouped.map { host, items in
            let total = items.reduce(Int64(0)) { $0 + ($1.bytes ?? 0) }
            let cdn = items.first(where: { !$0.cdnProvider.isEmpty })?.cdnProvider ?? "Origin Server"
            return OriginHostGroup(
                host: host,
                cdn: cdn,
                count: items.count,
                totalBytes: total,
                items: items.sorted { $0.timestamp > $1.timestamp }
            )
        }.sorted { $0.count > $1.count }
    }
}
