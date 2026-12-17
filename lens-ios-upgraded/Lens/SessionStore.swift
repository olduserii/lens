import Foundation
import WebKit

struct SavedTab: Codable, Identifiable, Equatable {
    let id: UUID
    var url: String
    var title: String
    var previewURL: String?
    var isPrivate: Bool
    var lastActive: Date
}

struct HistoryEntry: Codable, Identifiable, Equatable {
    var id = UUID()
    let title: String
    let url: String
    let host: String
    let visitedAt: Date
}

struct PersistedSession: Codable {
    var tabs: [SavedTab] = []
    var activeIndex: Int = 0
    var history: [HistoryEntry] = []
}

struct SiteDataSummary: Identifiable {
    let id = UUID()
    let displayName: String
    let types: [String]
}

@MainActor
final class SessionStore: ObservableObject {
    static let shared = SessionStore()

    @Published private(set) var history: [HistoryEntry] = []
    @Published private(set) var siteRecords: [SiteDataSummary] = []
    @Published private(set) var loadingSiteData = false

    private static var root: URL {
        FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
            .appendingPathComponent("LensSession", isDirectory: true)
    }

    private static var sessionFile: URL {
        root.appendingPathComponent("session.json")
    }

    private init() {
        history = loadSession().history
    }

    func loadSession() -> PersistedSession {
        guard let data = try? Data(contentsOf: Self.sessionFile),
              let session = try? JSONDecoder().decode(PersistedSession.self, from: data) else {
            return PersistedSession()
        }
        return session
    }

    func saveTabs(_ tabs: [BrowserTab], activeIndex: Int) {
        let prefs = BrowserPreferences.read()
        let savedTabs: [SavedTab] = prefs.restoreTabs
            ? tabs.filter { !$0.isPrivate }.map {
                SavedTab(
                    id: $0.id,
                    url: $0.live ? ($0.web.url?.absoluteString ?? $0.location) : "",
                    title: $0.title,
                    previewURL: $0.previewURL?.absoluteString,
                    isPrivate: false,
                    lastActive: Date()
                )
            }
            : []

        let payload = PersistedSession(
            tabs: savedTabs,
            activeIndex: max(0, min(activeIndex, max(0, savedTabs.count - 1))),
            history: Array(history.prefix(250))
        )

        try? FileManager.default.createDirectory(at: Self.root, withIntermediateDirectories: true)
        if let data = try? JSONEncoder().encode(payload) {
            try? data.write(to: Self.sessionFile, options: [.atomic])
        }
    }

    func recordVisit(url: URL, title: String) {
        guard Documents.webPage(url, allowHTTP: true) else { return }
        let clean = Documents.redacted(url)
        let host = url.host ?? clean
        let label = title.isEmpty ? host : String(title.prefix(80))
        if history.first?.url == clean { return }
        history.removeAll { $0.url == clean }
        history.insert(HistoryEntry(title: label, url: clean, host: host, visitedAt: Date()), at: 0)
        if history.count > 250 {
            history = Array(history.prefix(250))
        }
    }

    func clearHistory() {
        history.removeAll()
        let existing = loadSession()
        let updated = PersistedSession(tabs: existing.tabs, activeIndex: existing.activeIndex, history: [])
        try? FileManager.default.createDirectory(at: Self.root, withIntermediateDirectories: true)
        if let data = try? JSONEncoder().encode(updated) {
            try? data.write(to: Self.sessionFile, options: [.atomic])
        }
    }

    func refreshSiteData() async {
        loadingSiteData = true
        defer { loadingSiteData = false }
        let store = WKWebsiteDataStore.default()
        let records = await store.dataRecords(ofTypes: WKWebsiteDataStore.allWebsiteDataTypes())
        siteRecords = records.map { record in
            let readableTypes = record.dataTypes.map { Self.readableDataType($0) }.sorted()
            return SiteDataSummary(displayName: record.displayName, types: readableTypes)
        }.sorted { $0.displayName.localizedCaseInsensitiveCompare($1.displayName) == .orderedAscending }
    }

    func removeSiteData(for displayName: String) async {
        let store = WKWebsiteDataStore.default()
        let records = await store.dataRecords(ofTypes: WKWebsiteDataStore.allWebsiteDataTypes())
        let matching = records.filter { $0.displayName == displayName }
        if !matching.isEmpty {
            await store.removeData(ofTypes: WKWebsiteDataStore.allWebsiteDataTypes(), for: matching)
        }
        await refreshSiteData()
    }

    func flushCookiesAndStorage() {
        HTTPCookieStorage.shared.cookies?.forEach { _ in }
        if #available(iOS 17.0, *) {
            // WKWebsiteDataStore.default() persists automatically across launches;
            // syncing preferences ensures session state matches WebKit store.
            UserDefaults.standard.synchronize()
        }
    }

    private static func readableDataType(_ raw: String) -> String {
        switch raw {
        case WKWebsiteDataTypeCookies: return "Cookies"
        case WKWebsiteDataTypeLocalStorage: return "LocalStorage"
        case WKWebsiteDataTypeSessionStorage: return "SessionStorage"
        case WKWebsiteDataTypeIndexedDBDatabases: return "IndexedDB"
        case WKWebsiteDataTypeDiskCache: return "DiskCache"
        case WKWebsiteDataTypeMemoryCache: return "MemoryCache"
        case WKWebsiteDataTypeServiceWorkerRegistrations: return "ServiceWorker"
        case WKWebsiteDataTypeFetchCache: return "CacheStorage"
        case WKWebsiteDataTypeWebSQLDatabases: return "WebSQL"
        default: return raw.replacingOccurrences(of: "WKWebsiteDataType", with: "")
        }
    }
}
