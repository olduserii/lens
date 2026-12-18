import Foundation
#if canImport(Darwin)
import Darwin
#endif

private func check(_ cond: @autoclosure () -> Bool, _ detail: String = "", line: UInt = #line) {
    if !cond() {
        print("::error file=tests/PreferencesTest.swift,line=\(line)::PreferencesTest failed at line \(line): \(detail)")
        fflush(stdout)
        exit(1)
    }
}

@main
struct PreferencesTest {
    static func main() throws {
        let suite = "LensTests." + UUID().uuidString
        guard let store = UserDefaults(suiteName: suite) else {
            print("::error file=tests/PreferencesTest.swift,line=15::Failed to create UserDefaults suite")
            exit(1)
        }
        defer { store.removePersistentDomain(forName: suite) }
        var settings = BrowserPreferences.read(from: store)
        check(settings.javaScript && !settings.includeCache && settings.modules.isEmpty, "initial defaults")
        let old = #"{"javaScript":false,"includeCache":true,"remoteInspector":false,"blockThirdParty":true,"zoom":120,"modules":["links"]}"#
        store.set(Data(old.utf8), forKey: "Lens.browser.v2")
        let migrated = BrowserPreferences.read(from: store)
        check(migrated.zoom == 120 && migrated.allowHTTP && migrated.externalLinks && migrated.modules.contains("links"), "migrated core flags")
        check(migrated.telegram && migrated.navigation == .inside && migrated.downloads && migrated.pwaSession == .saved, "migrated session/telegram")
        check(migrated.persistentSiteData && migrated.restoreTabs && migrated.originTracing && migrated.storageQuotaGB == 8 && migrated.memoryBudgetMB == 1024, "migrated quotas")
        var policy = migrated
        let bot = URL(string: "https://t.me/ExampleBot?start=launch_21%2Dabc")!
        check(TelegramLink.appFallback(bot)?.absoluteString == "tg://resolve?domain=ExampleBot&start=launch_21%2Dabc", "tg fallback")
        check(TelegramLink.username(bot) == "ExampleBot", "tg username")
        func route(_ raw: String, trusted: Bool = true, clicked: Bool = false, main: Bool = true) -> LinkAction {
            LinkAction.route(URL(string: raw)!, preferences: policy, pwa: true, trustedFrame: trusted, clicked: clicked, main: main)
        }
        for link in ["tg://resolve?domain=ExampleBot&start=login", "tg:resolve?domain=ExampleBot",
                     bot.absoluteString, "https://telegram.me/ExampleBot?start=x"] {
            check(route(link) == .telegram, link)
            check(route(link, clicked: true) == .telegram, "clicked \(link)")
            check(route(link, trusted: false) == .denied, "untrusted \(link)")
        }
        check(route("tg://resolve?domain=ExampleBot", main: false) == .telegram, "tg subframe")
        check(route("https://t.me/ExampleBot", main: false) == .normal, "t.me subframe")
        check(route("https://oauth.telegram.org/auth?bot_id=1") == .login, "oauth")
        for link in ["https://t.me.bad.test/path", "https://t.me:8080/a", "https://user@t.me/a",
                     "https://test.test/t.me", "https://oauth.telegram.org.evil.test/", "http://t.me/"] {
            check(TelegramLink.classify(URL(string: link)!) == nil, link)
        }
        for link in ["https://t.me/ExampleBot?domain=other&start=abc", "https://t.me/ExampleBot/path?start=abc"] {
            check(TelegramLink.appFallback(URL(string: link)!) == nil, link)
        }
        policy.telegramRedirects = false
        check(route(bot.absoluteString) == .denied, "redirects disabled")
        check(route(bot.absoluteString, clicked: true) == .telegram, "clicked with redirects disabled")
        policy.telegram = false
        check(route(bot.absoluteString, clicked: true) == .denied, "telegram disabled")
        policy.allowHTTP = false
        policy.externalLinks = false
        policy.automaticWindows = false
        policy.navigation = .browser
        check(route("https://other.test/") == .browser, "pwa browser navigation")
        policy.pwaSession = .saved
        policy.popups = false
        policy.linkLog = true
        policy.downloads = false
        policy.storageQuotaGB = 32
        policy.memoryBudgetMB = 2048
        policy.save(to: store)
        check(BrowserPreferences.read(from: store) == policy, "policy roundtrip")
        settings.allowHTTP = true
        settings.externalLinks = true
        settings.javaScript = false
        settings.zoom = 130
        settings.modules = ["links", "frames"]
        settings.blockThirdParty = true
        settings.includeCache = true
        settings.save(to: store)
        check(BrowserPreferences.read(from: UserDefaults(suiteName: suite)!) == settings, "settings roundtrip")
        settings.zoom = 400
        settings.storageQuotaGB = 999
        settings.memoryBudgetMB = 99999
        settings.save(to: store)
        let clamped = BrowserPreferences.read(from: store)
        check(clamped.zoom == 200 && clamped.storageQuotaGB == 128 && clamped.memoryBudgetMB == 4096, "clamped ranges")
        let page = try Documents.address("lab.test/demo?query=private#hash")
        let m = try Documents.address("lab.test/app/demo.webmanifest")
        let pin = LaunchPin(name: "Тест", url: page, standalone: true)
        LaunchPin.save([pin], to: store)
        guard let loaded = LaunchPin.read(from: store).first else {
            print("::error file=tests/PreferencesTest.swift,line=85::LaunchPin.read returned empty")
            exit(1)
        }
        check(loaded.address == "https://lab.test/demo" && loaded.standalone, "loaded pin")
        let app = WebManifest(start_url: "launch")
        check(app.launchAddress(relativeTo: m, page: page)?.absoluteString == "https://lab.test/app/launch", "manifest launchAddress")
        for other in ["https://other.test/", "http://lab.test/", "//lab.test:444/app", "https://u@lab.test/"] {
            check(WebManifest(start_url: other).launchAddress(relativeTo: m, page: page) == nil, "manifest reject \(other)")
        }
        let insecure = try Documents.address("http://lab.test/app?secret=value", allowHTTP: true)
        LaunchPin.save([LaunchPin(name: "HTTP", url: insecure, standalone: true)], to: store)
        check(LaunchPin.read(from: store).first?.address == "http://lab.test/app", "insecure pin")
        check(Documents.sameOrigin(insecure, URL(string: "http://lab.test:80/path")!), "sameOrigin port 80")
        check(!Documents.sameOrigin(insecure, URL(string: "http://lab.test:443/path")!), "sameOrigin port 443")
        check(!Documents.sameOrigin(insecure, page), "sameOrigin https vs http")
        check(WebManifest(start_url: "/launch").launchAddress(relativeTo: insecure, page: insecure)?.scheme == "http", "manifest http")
        let doc = try Inspection(files: [Source(name:"До.html",text:"A"),Source(name:"После.html",text:"B")], section:"compare")
        check(doc.section == "compare" && doc.json.contains("После.html"), "compare inspection")
        let defaults = BrowserPreferences()
        defaults.save(to: store)
        check(BrowserPreferences.read(from: store) == defaults, "clean defaults roundtrip")
        print("Preferences, quotas, pins, comparison and PWA URL checks OK")
    }
}
