import Foundation

enum UserAgentMode: String, Codable, CaseIterable {
    case mobileSafari, desktopSafari, telegramWebView

    var title: String {
        switch self {
        case .mobileSafari: return "iOS Safari"
        case .desktopSafari: return "macOS Desktop"
        case .telegramWebView: return "Telegram WebView"
        }
    }

    var userAgentString: String? {
        switch self {
        case .mobileSafari:
            return nil // Default WKWebView iOS Safari UA
        case .desktopSafari:
            return "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15"
        case .telegramWebView:
            return "Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Telegram/11.5"
        }
    }
}

struct BrowserPreferences: Codable, Equatable {
    var javaScript = true
    var blockThirdParty = false
    var includeCache = false
    var remoteInspector = false

    // Optional backing fields let 2.0 settings decode without resetting other keys.
    private var http: Bool?
    private var external: Bool?
    var allowHTTP: Bool {
        get { http ?? true }
        set { http = newValue }
    }
    var externalLinks: Bool {
        get { external ?? true }
        set { external = newValue }
    }

    private var enableTelegram: Bool?
    private var allowTelegramRedirects: Bool?
    private var allowTelegramWindow: Bool?
    private var navigationMode: PWANavigation?
    private var popupWindows: Bool?
    private var scriptWindows: Bool?
    private var sessionMode: PWASession?

    var telegram: Bool {
        get { enableTelegram ?? true }
        set { enableTelegram = newValue }
    }
    var telegramRedirects: Bool {
        get { allowTelegramRedirects ?? true }
        set { allowTelegramRedirects = newValue }
    }
    var telegramWindow: Bool {
        get { allowTelegramWindow ?? true }
        set { allowTelegramWindow = newValue }
    }
    var navigation: PWANavigation {
        get { navigationMode ?? .inside }
        set { navigationMode = newValue }
    }
    var popups: Bool {
        get { popupWindows ?? true }
        set { popupWindows = newValue }
    }
    var automaticWindows: Bool {
        get { scriptWindows ?? true }
        set { scriptWindows = newValue }
    }
    var pwaSession: PWASession {
        get { sessionMode ?? .saved }
        set { sessionMode = newValue }
    }

    private var diagnostics: Bool?
    private var fileManagerEnabled: Bool?
    var linkLog: Bool {
        get { diagnostics ?? false }
        set { diagnostics = newValue }
    }
    var downloads: Bool {
        get { fileManagerEnabled ?? true }
        set { fileManagerEnabled = newValue }
    }

    // Lens 2.3 upgrades: persistent site data, GB storage/RAM quotas, origin attribution, UA & tracker blocking.
    private var persistData: Bool?
    private var persistTabs: Bool?
    private var traceOrigins: Bool?
    private var trackerBlock: Bool?
    private var quotaGB: Int?
    private var ramBudgetMB: Int?
    private var uaMode: UserAgentMode?

    var persistentSiteData: Bool {
        get { persistData ?? true }
        set { persistData = newValue }
    }
    var restoreTabs: Bool {
        get { persistTabs ?? true }
        set { persistTabs = newValue }
    }
    var originTracing: Bool {
        get { traceOrigins ?? true }
        set { traceOrigins = newValue }
    }
    var blockTrackers: Bool {
        get { trackerBlock ?? false }
        set { trackerBlock = newValue }
    }
    var storageQuotaGB: Int {
        get { min(128, max(1, quotaGB ?? 8)) }
        set { quotaGB = min(128, max(1, newValue)) }
    }
    var memoryBudgetMB: Int {
        get { min(4096, max(256, ramBudgetMB ?? 1024)) }
        set { ramBudgetMB = min(4096, max(256, newValue)) }
    }
    var userAgentMode: UserAgentMode {
        get { uaMode ?? .mobileSafari }
        set { uaMode = newValue }
    }

    var zoom = 100
    var modules: Set<String> = []
    private static let key = "Lens.browser.v2"

    static func read(from store: UserDefaults = .standard) -> Self {
        guard let data = store.data(forKey: key),
              var value = try? JSONDecoder().decode(Self.self, from: data) else { return Self() }
        value.zoom = min(200, max(50, value.zoom))
        if let q = value.quotaGB { value.quotaGB = min(128, max(1, q)) }
        if let m = value.ramBudgetMB { value.ramBudgetMB = min(4096, max(256, m)) }
        return value
    }

    func save(to store: UserDefaults = .standard) {
        if let data = try? JSONEncoder().encode(self) { store.set(data, forKey: Self.key) }
    }

    static func == (lhs: Self, rhs: Self) -> Bool {
        lhs.javaScript == rhs.javaScript &&
        lhs.blockThirdParty == rhs.blockThirdParty &&
        lhs.includeCache == rhs.includeCache &&
        lhs.remoteInspector == rhs.remoteInspector &&
        lhs.allowHTTP == rhs.allowHTTP &&
        lhs.externalLinks == rhs.externalLinks &&
        lhs.telegram == rhs.telegram &&
        lhs.telegramRedirects == rhs.telegramRedirects &&
        lhs.telegramWindow == rhs.telegramWindow &&
        lhs.navigation == rhs.navigation &&
        lhs.popups == rhs.popups &&
        lhs.automaticWindows == rhs.automaticWindows &&
        lhs.pwaSession == rhs.pwaSession &&
        lhs.linkLog == rhs.linkLog &&
        lhs.downloads == rhs.downloads &&
        lhs.persistentSiteData == rhs.persistentSiteData &&
        lhs.restoreTabs == rhs.restoreTabs &&
        lhs.originTracing == rhs.originTracing &&
        lhs.blockTrackers == rhs.blockTrackers &&
        lhs.storageQuotaGB == rhs.storageQuotaGB &&
        lhs.memoryBudgetMB == rhs.memoryBudgetMB &&
        lhs.userAgentMode == rhs.userAgentMode &&
        lhs.zoom == rhs.zoom &&
        lhs.modules == rhs.modules
    }
}

struct LaunchPin: Codable, Identifiable {
    var id = UUID()
    let name: String
    let address: String
    let standalone: Bool

    init(name: String, url: URL, standalone: Bool) {
        self.name = String((name.isEmpty ? (url.host ?? "Сайт") : name).prefix(70))
        address = Documents.redacted(url)
        self.standalone = standalone
    }

    private static let key = "Lens.pins.v2"
    static func read(from store: UserDefaults = .standard) -> [Self] {
        guard let data = store.data(forKey: key),
              let items = try? JSONDecoder().decode([Self].self, from: data) else { return [] }
        return items.filter { (try? Documents.address($0.address, allowHTTP: true)) != nil }
    }
    static func save(_ items: [Self], to store: UserDefaults = .standard) {
        if let data = try? JSONEncoder().encode(items) { store.set(data, forKey: key) }
    }
}

struct DisplayStatus: Decodable {
    let standalone: Bool
    let media: Bool
    let manifest: String
    let apple: String
    let icon: String
    let title: String
}

struct WebManifest: Decodable {
    var name: String?
    var short_name: String?
    var start_url: String?
    var display: String?
    var scope: String?

    func launchAddress(relativeTo manifest: URL, page: URL) -> URL? {
        guard let path = start_url, !path.isEmpty,
              let resolved = URL(string: path, relativeTo: manifest)?.absoluteURL,
              let url = try? Documents.address(resolved.absoluteString, allowHTTP: true),
              Documents.sameOrigin(page, url) else { return nil }
        return url
    }
}

extension Documents {
    static func sameOrigin(_ a: URL, _ b: URL) -> Bool {
        guard webPage(a, allowHTTP: true), webPage(b, allowHTTP: true),
              let scheme = a.scheme?.lowercased(), scheme == b.scheme?.lowercased() else { return false }
        let port = scheme == "http" ? 80 : 443
        return a.host?.lowercased() == b.host?.lowercased() && (a.port ?? port) == (b.port ?? port)
    }
}

enum PWANavigation: String, Codable {
    case inside, browser, restricted
}

enum PWASession: String, Codable, CaseIterable {
    case temporary, fromTab, saved

    var title: String {
        switch self {
        case .temporary: return "Отдельный"
        case .fromTab: return "Из вкладки"
        case .saved: return "На устройстве"
        }
    }

    var description: String {
        switch self {
        case .temporary: return "Для каждого запуска создаётся отдельное временное хранилище."
        case .fromTab: return "При запуске с открытого сайта PWA разделяет его хранилище. При запуске с главной страницы создаётся новое."
        case .saved: return "Вкладки и PWA сохраняют cookies, LocalStorage, IndexedDB и сеансы на устройстве."
        }
    }
}

// Compare parsed hosts, never URL prefixes. A bot's start payload stays in the URL passed
// to iOS. Never put that payload in the confirmation text, settings or launch pins.
enum TelegramLink: Equatable {
    case app, universal, oauth

    static func classify(_ url: URL) -> Self? {
        guard url.user == nil, url.password == nil, let scheme = url.scheme?.lowercased() else { return nil }
        let parts = URLComponents(url: url, resolvingAgainstBaseURL: false)
        let host = [parts?.host, url.host].compactMap { $0?.lowercased() }.first { !$0.isEmpty }
        if scheme == "tg", (parts?.port ?? url.port) == nil {
            let path = [parts?.path, Optional(url.path)].compactMap { $0?.lowercased() }.first { !$0.isEmpty } ?? ""
            if host == "resolve" || (host == nil && path == "resolve") { return .app }
            return nil
        }
        guard scheme == "https", (url.port ?? 443) == 443 else { return nil }
        switch host {
        case "t.me", "telegram.me", "www.t.me", "www.telegram.me": return .universal
        case "oauth.telegram.org": return .oauth
        default: return nil
        }
    }

    static func username(_ url: URL) -> String? {
        let name: String?
        switch classify(url) {
        case .app:
            name = URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems?
                .first(where: { $0.name == "domain" })?.value
        case .universal:
            let path = url.path.split(separator: "/")
            name = path.count == 1 ? String(path[0]) : nil
        default: return nil
        }
        guard let name, name.range(of: #"^[a-zA-Z][a-zA-Z0-9_]{2,31}$"#, options: .regularExpression) != nil
        else { return nil }
        return name
    }

    static func appFallback(_ url: URL) -> URL? {
        guard classify(url) == .universal, let name = username(url),
              let parts = URLComponents(url: url, resolvingAgainstBaseURL: false),
              parts.fragment == nil, let query = parts.percentEncodedQuery,
              let items = parts.queryItems, !items.isEmpty,
              items.allSatisfy({ ["start", "startapp", "startgroup", "startchannel", "mode"].contains($0.name) }),
              items.contains(where: { $0.name.hasPrefix("start") }) else { return nil }
        return URL(string: "tg://resolve?domain=" + name + "&" + query)
    }

    static func permitsWindow(_ url: URL, site: URL) -> Bool {
        guard Documents.webPage(site, allowHTTP: false) else { return false }
        return classify(url) == .oauth || Documents.sameOrigin(site, url)
    }
}

enum LinkAction: Equatable {
    case normal, telegram, login, browser, denied

    static func route(_ url: URL, preferences p: BrowserPreferences, pwa: Bool,
                      trustedFrame: Bool, clicked: Bool, main: Bool) -> Self {
        let kind = TelegramLink.classify(url)
        if let kind, p.telegram {
            if !main && kind != .app { return .normal }
            guard trustedFrame, clicked || p.telegramRedirects else { return .denied }
            if kind == .oauth { return p.telegramWindow ? .login : .denied }
            return .telegram
        }
        if kind != nil && (pwa || kind == .app) && main { return .denied }
        if pwa && p.navigation == .browser && main && trustedFrame &&
            Documents.webPage(url, allowHTTP: false) { return .browser }
        return .normal
    }
}
