import Foundation
#if canImport(Darwin)
import Darwin
#endif

private func check(_ cond: @autoclosure () -> Bool, _ detail: String = "", line: UInt = #line) {
    if !cond() {
        print("::error file=tests/GameFilesTest.swift,line=\(line)::GameFilesTest failed at line \(line): \(detail)")
        fflush(stdout)
        exit(1)
    }
}

@main
struct GameFilesTest {
    static func main() throws {
        let root = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        defer { try? FileManager.default.removeItem(at: root) }
        let site = URL(string:"https://lab.test/play?token=hidden#hidden")!
        let asset = URL(string:"https://cdn.test/game.bin?sig=hidden")!
        var game = Game(name: "../Игра/1", page: site)
        let other = Game(name: "Игра 2", page: site)
        try GameFiles.write(game,root:root)
        try GameFiles.write(other,root:root)
        let dir = GameFiles.directory(game,root:root)
        check(dir != GameFiles.directory(other,root:root), "unique game dirs")
        check(GameFiles.canDownload(asset,allowHTTP:false), "canDownload https")
        check(!GameFiles.canDownload(URL(string:"file:///etc/hosts")!,allowHTTP:true), "reject file://")
        let file = GameFiles.destination("game.bin",in:dir,reserved:[])
        for name in ["..", "/", "manifest.json", "MANIFEST.json", "../../a", String(repeating:"я",count:250)] {
            let path = GameFiles.destination(name,in:dir,reserved:[])
            check(path.deletingLastPathComponent().standardizedFileURL == dir.standardizedFileURL, "safe dir for \(name)")
            check(path.lastPathComponent.lowercased() != "manifest.json", "not manifest.json for \(name)")
        }
        try Data([1,2,3]).write(to:file)
        let copy = GameFiles.destination("game.bin",in:dir,reserved:["game (2).bin"])
        check(copy.lastPathComponent == "game (3).bin", "collision suffix")
        game.files.append(GameFile(filename:"game.bin",page:game.page,original:GameFiles.source(asset),
            final:GameFiles.source(asset),redirects:[],method:"GET",mime:"application/octet-stream",bytes:3))
        let resource = GameResource(id:"one", page:game.page,url:GameFiles.source(asset),source:"fetch",
            transport:"h2",delivery:"",worker:false,bytes:3,transferred:20,status:200,duration:12,timestamp:1000)
        let batch = GameBatch(resources:[resource,resource],limited:false)
        GameFiles.merge(batch,into:&game)
        GameFiles.merge(batch,into:&game)
        try GameFiles.write(game,root:root)
        let saved = GameFiles.read(root:root)
        check(saved.count == 2, "saved count == 2 (got \(saved.count))")
        check(saved.first(where: { $0.id == game.id })?.resources.count == 1, "deduped resources")
        check(saved.first(where: { $0.id == other.id })?.files.isEmpty == true, "other files empty")
        let manifest = try String(contentsOf:dir.appendingPathComponent("manifest.json"), encoding:.utf8)
        check(!manifest.contains("hidden") && manifest.contains("https://cdn.test/game.bin"), "redacted manifest")
        print("Game folders, collisions, source redaction and persistent manifest OK")
    }
}
