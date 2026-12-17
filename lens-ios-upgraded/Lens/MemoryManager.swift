import Foundation
import UIKit
import WebKit
import Darwin

struct MemorySnapshot: Sendable {
    let availableRAMBytes: UInt64
    let physicalRAMBytes: UInt64
    let residentRAMBytes: UInt64
    let usedDiskBytes: Int64
    let freeDiskBytes: Int64
    let quotaBytes: Int64

    var availableRAMMB: Int { Int(availableRAMBytes / 1_048_576) }
    var physicalRAMGB: Double { Double(physicalRAMBytes) / 1_073_741_824.0 }
    var residentRAMMB: Int { Int(residentRAMBytes / 1_048_576) }
    var usedDiskGB: Double { Double(usedDiskBytes) / 1_073_741_824.0 }
    var freeDiskGB: Double { Double(freeDiskBytes) / 1_073_741_824.0 }
    var quotaGB: Double { Double(quotaBytes) / 1_073_741_824.0 }
    var quotaUsageFraction: Double {
        guard quotaBytes > 0 else { return 0 }
        return min(1.0, Double(usedDiskBytes) / Double(quotaBytes))
    }
}

@MainActor
final class MemoryManager: ObservableObject {
    static let shared = MemoryManager()

    @Published private(set) var snapshot: MemorySnapshot
    @Published private(set) var lastEvictionNote: String?

    private var warningObserver: NSObjectProtocol?

    private init() {
        let prefs = BrowserPreferences.read()
        self.snapshot = Self.measure(quotaGB: prefs.storageQuotaGB)
        warningObserver = NotificationCenter.default.addObserver(
            forName: UIApplication.didReceiveMemoryWarningNotification,
            object: nil,
            queue: .main
        ) { [weak self] _ in
            Task { @MainActor in
                self?.handleMemoryPressure()
            }
        }
    }

    deinit {
        if let warningObserver {
            NotificationCenter.default.removeObserver(warningObserver)
        }
    }

    func refresh(quotaGB: Int? = nil) {
        let gb = quotaGB ?? BrowserPreferences.read().storageQuotaGB
        snapshot = Self.measure(quotaGB: gb)
    }

    func handleMemoryPressure() {
        URLCache.shared.removeAllCachedResponses()
        refresh()
        lastEvictionNote = "Освобождён кэш при нехватке памяти · доступно \(snapshot.availableRAMMB) МБ"
    }

    /// Enforces the user-configured gigabyte disk quota for LensGames by pruning oldest
    /// unpinned game resource logs/caches first when usage exceeds quotaBytes.
    func enforceDiskQuota(quotaGB: Int, activeGameID: UUID?) {
        let quotaBytes = Int64(max(1, quotaGB)) * 1_073_741_824
        var current = Self.directorySize(GameFiles.root)
        guard current > quotaBytes else {
            refresh(quotaGB: quotaGB)
            return
        }

        let games = GameFiles.read()
        // Sort oldest/largest non-active games first for safe LRU eviction.
        let candidates = games
            .filter { $0.id != activeGameID }
            .sorted { ($0.files.map(\.saved).max() ?? .distantPast) < ($1.files.map(\.saved).max() ?? .distantPast) }

        var removedCount = 0
        for candidate in candidates {
            guard current > quotaBytes else { break }
            let dir = GameFiles.directory(candidate).deletingLastPathComponent()
            let folderBytes = Self.directorySize(dir)
            if (try? FileManager.default.removeItem(at: dir)) != nil {
                current -= folderBytes
                removedCount += 1
            }
        }
        if removedCount > 0 {
            lastEvictionNote = "Квота \(quotaGB) ГБ: очищено папок — \(removedCount)"
        }
        refresh(quotaGB: quotaGB)
    }

    static func canStoreFile(bytes expectedBytes: Int64, quotaGB: Int) -> Bool {
        let snap = measure(quotaGB: quotaGB)
        let freeOk = snap.freeDiskBytes <= 0 || expectedBytes < (snap.freeDiskBytes - 256 * 1_048_576)
        let quotaOk = expectedBytes <= snap.quotaBytes
        return freeOk && quotaOk
    }

    static func measure(quotaGB: Int) -> MemorySnapshot {
        let physical = ProcessInfo.processInfo.physicalMemory
        #if os(iOS)
        let available = UInt64(os_proc_available_memory())
        #else
        let available = physical / 2
        #endif
        let resident = currentResidentBytes()
        let usedDisk = directorySize(GameFiles.root)
        let freeDisk = availableDiskBytes()
        let quotaBytes = Int64(max(1, quotaGB)) * 1_073_741_824
        return MemorySnapshot(
            availableRAMBytes: available,
            physicalRAMBytes: physical,
            residentRAMBytes: resident,
            usedDiskBytes: usedDisk,
            freeDiskBytes: freeDisk,
            quotaBytes: quotaBytes
        )
    }

    private static func currentResidentBytes() -> UInt64 {
        var info = task_vm_info_data_t()
        var count = mach_msg_type_number_t(MemoryLayout<task_vm_info_data_t>.size) / 4
        let kerr = withUnsafeMutablePointer(to: &info) {
            $0.withMemoryRebound(to: integer_t.self, capacity: Int(count)) {
                task_info(mach_task_self_, task_flavor_t(TASK_VM_INFO), $0, &count)
            }
        }
        return kerr == KERN_SUCCESS ? UInt64(info.phys_footprint) : 0
    }

    static func availableDiskBytes() -> Int64 {
        let home = URL(fileURLWithPath: NSHomeDirectory())
        let values = try? home.resourceValues(forKeys: [.volumeAvailableCapacityForImportantUsageKey, .volumeAvailableCapacityKey])
        if let important = values?.volumeAvailableCapacityForImportantUsage, important > 0 {
            return important
        }
        return Int64(values?.volumeAvailableCapacity ?? 0)
    }

    static func directorySize(_ url: URL) -> Int64 {
        guard let enumerator = FileManager.default.enumerator(
            at: url,
            includingPropertiesForKeys: [.isRegularFileKey, .fileSizeKey],
            options: [.skipsHiddenFiles]
        ) else { return 0 }

        var total: Int64 = 0
        for case let fileURL as URL in enumerator {
            guard let values = try? fileURL.resourceValues(forKeys: [.isRegularFileKey, .fileSizeKey]),
                  values.isRegularFile == true else { continue }
            total += Int64(values.fileSize ?? 0)
        }
        return total
    }
}
