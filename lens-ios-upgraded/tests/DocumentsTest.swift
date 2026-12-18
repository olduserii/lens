import Foundation
#if canImport(Darwin)
import Darwin
#endif

private func check(_ cond: @autoclosure () -> Bool, _ detail: String = "", line: UInt = #line) {
    if !cond() {
        print("::error file=tests/DocumentsTest.swift,line=\(line)::DocumentsTest failed at line \(line): \(detail)")
        fflush(stdout)
        exit(1)
    }
}

@main
struct DocumentsTest {
    static func main() throws {
        for s in ["", "http://example.test", "https://user:password@example.test", "file:///etc/hosts", "https://bad\\site"] {
            check((try? Documents.address(s)) == nil, "reject address \(s)")
        }
        let http = try Documents.address("http://127.0.0.1:8080/a?key=secret", allowHTTP: true)
        check(Documents.redacted(http) == "http://127.0.0.1:8080/a", "redacted http")
        for raw in ["file:///tmp/x", "javascript:alert(1)", "data:text/html,test", "http://u:p@lab.test",
                    "https://lab.test:65536/", "http://", "ftp://lab.test", "custom:address"] {
            check((try? Documents.address(raw, allowHTTP: true)) == nil, raw)
        }
        for raw in ["javascript:123", "data:text/plain,x", "file:///x", "about:blank", "ws://foo", "wss://foo",
                    "ftp://u:p@lab.test", "https://lab.test", "http://lab.test", "localhost:8080", "lab.test:8090/a"] {
            check((try? Documents.external(raw)) == nil, raw)
        }
        for raw in ["ssh://lab.test", "ftp://files.test", "mailto:test@lab.test", "tel:12345", "my-app:launch"] {
            check((try? Documents.external(raw))?.absoluteString == raw, raw)
        }
        let url = try Documents.address("example.test/a?token=sample#section")
        check(Documents.redacted(url) == "https://example.test/a", "redacted https")
        let path = try Documents.output(Data("hello".utf8), extension: "txt")
        defer { try? FileManager.default.removeItem(at: path.deletingLastPathComponent()) }
        let files = try Documents.localFiles([path])
        check(files[0].text == "hello", "localFiles txt")
        let dump = path.deletingLastPathComponent().appendingPathComponent("sample.pcapng")
        let bytes = Data([0, 0xff, 0x0d, 0x0a])
        try bytes.write(to: dump)
        let binary = try Documents.localFiles([dump])
        check(binary.first?.role == "packets" && binary.first?.text == bytes.base64EncodedString(), "localFiles pcapng")
        let report = try Inspection(files: files)
        check(report.json.contains("hello"), "Inspection json")
        check((try? Documents.output(Data(), extension: "html")) == nil, "reject empty html output")
        check((try? Documents.localFiles(Array(repeating: path, count: 31))) == nil, "reject >30 files")
        print("Swift URL, document and export tests passed")
    }
}
